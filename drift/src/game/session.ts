import * as THREE from "three";
import type { MatchCtx } from "../core/competitive";
import { CARS, carById, type CarSpec } from "../data/cars";
import { STOCK_BUILD, STOCK_TUNE } from "../data/parts";
import type { Weather } from "../data/world";
import type { OwnedCar } from "../core/game";
import { deriveParams, performanceIndex, type VehicleParams } from "../core/tuning";
import { applyImpact, createState, step, PHYS_DT, type CarState, type DriveInput } from "../core/physics";
import { PROX_RANGE, bank, clipBonus, createScore, updateScore, type ScoreState } from "../core/scoring";
import { applyHit, coolantStep, damagedParams, NO_DAMAGE, type Damage } from "../core/damage";
import { Traffic, type DrivingCulture } from "../core/traffic";
import type { GameEvent } from "../core/events";
import type { Settings } from "../core/settings";
import { World } from "../engine/world";
import { buildCarVisual, buildTrafficVisual, fogCullDistance, updateCarVisual, type CarVisual } from "../engine/carMesh";
import { Flames, Particles, Precipitation, Skidmarks } from "../engine/effects";
import type { GameAudio } from "../engine/audio";
import type { Input } from "../engine/input";

export type SessionMode = "free" | "run" | "event";

export interface SessionOpts {
  owned: OwnedCar & { damage?: Damage };
  weather: Weather;
  mode: SessionMode;
  event?: GameEvent;
  duration: number;
  culture: DrivingCulture;
  traffic: number;
  /** Соревновательный контекст (матч, турнир, таблица трассы). */
  match?: MatchCtx;
}

export interface SessionResult {
  score: number;
  time: number;
  bestCombo: number;
  maxAngle: number;
  driftDistance: number;
  /** самая длинная непрерывная связка, м */
  longestChain: number;
  /** секунд у стены в заносе за заезд */
  wallTime: number;
  clips: number;
  crashes: number;
  duration: number;
  finishedRoute: boolean;
}

const PAINTS = ["#d8d8d8", "#1a1a1a", "#8a1b1b", "#1e3a6b", "#5a5f66", "#e9e4d8", "#2d4a2d", "#b8860b", "#6b2d5c", "#0f5e6e", "#c0c0c0", "#3a3a40"];

export class Session {
  readonly state: CarState;
  readonly spec: CarSpec;
  private base: VehicleParams;
  params: VehicleParams & { steerPull: number; vibration: number };
  readonly score: ScoreState = createScore();
  private car: CarVisual;
  private smoke: Particles;
  private skids = new Skidmarks();
  private precip: Precipitation;
  private flames = new Flames();
  private traffic: Traffic | null = null;
  private trafficVis: CarVisual[] = [];
  readonly damage: Damage;
  coolant = 85;
  time = 0;
  camMode = 0;
  private camPos = new THREE.Vector3();
  private camLook = new THREE.Vector3();
  private lastSafe = { x: 0, z: 0, yaw: 0 };
  private safeTimer = 0;
  driftDistance = 0;
  wallTime = 0;
  clips = 0;
  crashes = 0;
  finished = false;
  result: SessionResult | null = null;
  messages: { text: string; t: number; kind: string }[] = [];
  spotPrompt: { name: string; locId?: string } | null = null;
  zoneName: string | null = null;
  surfaceName = "Асфальт";
  route: THREE.Vector3[] = [];
  routeIdx = 0;
  private routeMarker: THREE.Mesh | null = null;
  private physAcc = 0;
  /** Поза на прошлом шаге физики — для интерполяции картинки между шагами. */
  private prevPose: { x: number; z: number; yaw: number } | null = null;
  readonly pi: { pi: number; cls: "D" | "C" | "B" | "A" | "S" };
  private impactThisFrame = 0;
  private shake = 0;
  private lastInput: DriveInput = { steer: 0, throttle: 0, brake: 0, handbrake: 0, clutch: 0 };

  constructor(
    readonly world: World,
    private cam: THREE.PerspectiveCamera,
    private audio: GameAudio,
    private input: Input,
    private settings: () => Settings,
    readonly opts: SessionOpts,
  ) {
    const o = opts.owned;
    this.spec = carById(o.carId);
    this.base = deriveParams(this.spec, o.build, o.tune, opts.weather);
    this.pi = performanceIndex(this.spec, o.build, o.tune, opts.weather);
    this.damage = o.damage ? { ...NO_DAMAGE, ...o.damage } : { ...NO_DAMAGE };
    this.params = damagedParams(this.base, this.damage, this.coolant);
    const sp = world.map.spawn;
    this.state = createState(sp.x, sp.z, sp.yaw, this.params);
    this.lastSafe = { x: sp.x, z: sp.z, yaw: sp.yaw };
    this.car = buildCarVisual(this.spec, o.build, o.tune, o.color, o.condition.body);
    // фары светят по дороге и поворачиваются вместе с кузовом
    world.attachHeadlights(this.car.root, this.car.headPos);
    world.scene.add(this.car.root);
    const q = settings().particles;
    this.smoke = new Particles(Math.round(1400 * q), "#e9e9ea");
    world.scene.add(this.smoke.points, this.skids.mesh, this.flames.group);
    this.precip = new Precipitation(Math.round(4000 * q));
    this.precip.setMode(opts.weather.rain ? "rain" : opts.weather.snow ? "snow" : "none");
    world.scene.add(this.precip.group);
    if (opts.weather.snow) this.skids.setColor("#7d858c", 0.5);
    else if (opts.weather.surface === "wet") this.skids.setColor("#0a0a0a", 0.25);
    world.applyWeather(opts.weather);
    audio.setCar(this.spec.cylinders, !!this.spec.rotary, o.build.exhaust, { engine: this.spec.engine, redline: this.params.redline, idle: this.params.idle, turbo: this.spec.turbo || o.build.turbo > 0 });

    if (opts.traffic > 0 && opts.mode !== "event") {
      this.traffic = new Traffic(world.map, opts.culture, opts.traffic);
      const pool = CARS.filter((c) => c.availability !== "premium");
      // дешёвый путь (BUG-14): одна сшитая геометрия на модель, 1–2 draw calls на машину, скрыта дальше тумана/160 м
      const cullDistance = fogCullDistance(opts.weather.fog);
      for (const tc of this.traffic.cars) {
        const spec = pool[tc.modelIdx % pool.length];
        const v = buildTrafficVisual(spec, STOCK_BUILD, STOCK_TUNE, PAINTS[tc.colorIdx % PAINTS.length], { cullDistance });
        v.headMat.emissiveIntensity = opts.weather.night ? 2 : 0.3;
        world.scene.add(v.root);
        this.trafficVis.push(v);
      }
    }
    if (opts.event?.checkpoints) this.buildRoute(opts.event.checkpoints);
    this.camPos.set(sp.x - Math.sin(sp.yaw) * 8, 3, sp.z - Math.cos(sp.yaw) * 8);
  }

  private buildRoute(id: string): void {
    const roads = this.world.map.roads;
    let pts: [number, number][] = [];
    const preset = this.world.map.routes?.find((r) => r.id === id) ?? (id !== "serpentine" ? this.world.map.routes?.find((r) => r.id === "loop") : undefined);
    const named = roads.find((r) => (id === "serpentine" ? /серпантин|serpentine|drive|road/i : /портовая|port/i).test(r.name ?? ""));
    if (preset) pts = densify(preset.pts, 60);
    else if (id === "serpentine" && named) pts = named.pts;
    else {
      // длинный круг по самой длинной дороге карты
      const longest = [...roads].sort((a, b) => b.pts.length - a.pts.length)[0];
      pts = named?.pts ?? longest.pts;
    }
    const step = Math.max(1, Math.floor(pts.length / 12));
    for (let i = 0; i < pts.length; i += step) this.route.push(new THREE.Vector3(pts[i][0], 0, pts[i][1]));
    const last = pts[pts.length - 1];
    this.route.push(new THREE.Vector3(last[0], 0, last[1]));
    const first = this.route[0];
    const second = this.route[1] ?? first;
    this.state.x = first.x;
    this.state.z = first.z;
    this.state.yaw = Math.atan2(second.x - first.x, second.z - first.z);
    this.routeIdx = 1;
    this.routeMarker = new THREE.Mesh(new THREE.TorusGeometry(6, 0.35, 8, 40), new THREE.MeshBasicMaterial({ color: "#3dff9a", transparent: true, opacity: 0.8 }));
    this.world.scene.add(this.routeMarker);
  }

  private msg(text: string, kind = "info"): void {
    this.messages.push({ text, t: this.time, kind });
    if (this.messages.length > 6) this.messages.shift();
  }

  update(dt: number): void {
    if (this.finished) return;
    dt = Math.min(dt, 1 / 20);
    this.time += dt;
    const st = this.settings();
    const inp = this.input.poll(dt);
    this.lastInput = inp;
    if (this.input.pressed("shiftUp") && !st.autoGearbox) this.state.gear = Math.min(this.params.gears.length, this.state.gear + 1 || 1);
    if (this.input.pressed("shiftDown") && !st.autoGearbox) this.state.gear = Math.max(-1, this.state.gear - 1);
    if (this.input.pressed("camera")) this.camMode = (this.camMode + 1) % 3;
    if (this.input.pressed("reset")) this.resetCar();

    // покрытие под осями
    const s = this.state;
    const fx = Math.sin(s.yaw);
    const fz = Math.cos(s.yaw);
    const gripF = this.world.gripAt(s.x + fx * this.params.a, s.z + fz * this.params.a);
    const gripR = this.world.gripAt(s.x - fx * this.params.b, s.z - fz * this.params.b);
    this.surfaceName = this.world.surfaceAt(s.x, s.z) === "asphalt" ? "Асфальт" : { concrete: "Бетон", dirt: "Грунт", grass: "Трава" }[this.world.surfaceAt(s.x, s.z) as "concrete"] ?? "";

    this.impactThisFrame = 0;
    this.physAcc += dt;
    while (this.physAcc >= PHYS_DT) {
      this.prevPose = { x: s.x, z: s.z, yaw: s.yaw };
      step(this.params, s, inp, PHYS_DT, { countersteer: st.countersteer, stability: st.stability, autoGearbox: st.autoGearbox }, { gripF, gripR });
      this.collide();
      this.physAcc -= PHYS_DT;
    }

    // температура и повреждения
    this.coolant = coolantStep(this.coolant, this.damage, s.throttle, s.rpm / this.params.redline, s.speed, dt);
    if (Math.floor(this.time * 2) !== Math.floor((this.time - dt) * 2)) this.params = damagedParams(this.base, this.damage, this.coolant);
    if (this.coolant > 112 && Math.floor(this.time) % 6 === 0 && Math.floor(this.time - dt) % 6 !== 0) this.msg("ПЕРЕГРЕВ! Мотор теряет мощность", "bad");
    if (this.coolant > 125) this.damage.engine = Math.min(1, this.damage.engine + dt * 0.01);

    // очки
    const zone = this.world.zoneMul(s.x, s.z);
    this.zoneName = zone.name;
    const gym = this.opts.event?.mode === "gymkhana";
    const lat = s.vx * Math.cos(s.yaw) - s.vz * Math.sin(s.yaw);
    const kmh = s.speed * 3.6;
    const before = this.score.events.length;
    // задний бампер ↔ ближайшая стена (для бонуса «у стены»)
    const bw = this.spec.body.width / 2;
    const rear = this.spec.body.length / 2;
    const hit = this.world.collide(s.x - fx * rear, s.z - fz * rear, bw + PROX_RANGE);
    const proximity = hit ? Math.max(0, PROX_RANGE - hit.depth) : Infinity;
    const multBefore = this.score.multStep;
    if (this.opts.event?.mode !== "timeAttack")
      updateScore(this.score, { dt, angle: s.slipDeg, signedLat: lat, speedKmh: kmh, zoneMul: gym ? (zone.name ? zone.mul : 0) : zone.mul, weatherMul: this.opts.weather.scoreMul, impact: this.impactThisFrame, proximity });
    if (this.score.multStep > multBefore) this.audio.scoreChime(this.score.multStep);
    if (this.score.drifting) this.driftDistance += s.speed * dt;
    if (this.score.proxHot) this.wallTime += dt;
    for (const [i, c] of this.world.map.clips.entries()) {
      // клиппинг: задняя ось близко к точке
      const rx = s.x - fx * this.params.b;
      const rz = s.z - fz * this.params.b;
      if ((rx - c.x) ** 2 + (rz - c.z) ** 2 < 3.2 * 3.2 && this.score.drifting) {
        const n = this.score.events.length;
        clipBonus(this.score, i, this.time, this.opts.weather.scoreMul);
        if (this.score.events.length > n) this.clips++;
      }
    }
    for (const e of this.score.events.slice(before)) {
      this.msg(e.text, e.kind);
      if (e.kind === "good") this.audio.bankChime(e.points);
    }
    this.score.events.length = 0;

    // маршрут тайм-аттака
    if (this.route.length && this.routeMarker) {
      const cp = this.route[this.routeIdx];
      this.routeMarker.position.set(cp.x, 3, cp.z);
      this.routeMarker.rotation.y += dt;
      if ((s.x - cp.x) ** 2 + (s.z - cp.z) ** 2 < 10 * 10) {
        this.routeIdx++;
        this.audio.click();
        if (this.routeIdx >= this.route.length) this.finish(true);
        else this.msg(`Чекпоинт ${this.routeIdx}/${this.route.length - 1}`);
      }
    }

    // точки поиска машин
    const spot = this.world.nearestSpot(s.x, s.z, 16);
    this.spotPrompt = spot && s.speed < 4 && !this.opts.match ? { name: spot.name, locId: spot.locId } : null;

    // безопасная точка для ресета
    this.safeTimer += dt;
    if (this.safeTimer > 1.5 && s.speed > 3 && gripF > 0.9 && this.impactThisFrame === 0) {
      this.safeTimer = 0;
      this.lastSafe = { x: s.x, z: s.z, yaw: Math.atan2(s.vx, s.vz) };
    }

    // трафик
    if (this.traffic) {
      this.traffic.update(dt, s, () => { if (Math.random() < 0.5) this.msg("БИИИП! 🚗", "info"); });
      this.traffic.cars.forEach((c, i) => {
        const v = this.trafficVis[i];
        v.root.position.set(c.x, 0, c.z);
        v.root.rotation.y = c.yaw;
        for (const w of v.wheels) w.spin.rotation.x += (c.speed / 0.31) * dt;
        v.tailMat.emissiveIntensity = c.stunned > 0 ? 3 : 0.6;
      });
    }

    if (this.opts.mode !== "free" && this.opts.event?.mode !== "timeAttack" && this.time >= this.opts.duration) this.finish(false);
    this.updateFx(dt, inp);
    this.updateCamera(dt);
  }

  private collide(): void {
    const s = this.state;
    const fx = Math.sin(s.yaw);
    const fz = Math.cos(s.yaw);
    const half = this.spec.body.length / 2 - 0.4;
    const r = this.spec.body.width / 2 + 0.05;
    for (const k of [half, 0, -half]) {
      const px = s.x + fx * k;
      const pz = s.z + fz * k;
      const hit = this.world.collide(px, pz, r);
      if (hit) {
        const ox = px - s.x - hit.nx * r;
        const oz = pz - s.z - hit.nz * r;
        const vn = applyImpact(s, hit.nx, hit.nz, hit.depth, ox, oz, this.params);
        this.onImpact(vn, ox, oz);
      }
    }
    if (this.traffic) {
      for (const c of this.traffic.cars) {
        for (const k of [half, 0, -half]) {
          const px = s.x + fx * k;
          const pz = s.z + fz * k;
          const dx = px - c.x;
          const dz = pz - c.z;
          const d = Math.hypot(dx, dz);
          const R = r + 1.05;
          if (d < R && d > 1e-3) {
            const nx = dx / d;
            const nz = dz / d;
            const tvx = Math.sin(c.yaw) * c.speed;
            const tvz = Math.cos(c.yaw) * c.speed;
            s.vx -= tvx;
            s.vz -= tvz;
            const ox = px - s.x - nx * r;
            const oz = pz - s.z - nz * r;
            const vn = applyImpact(s, nx, nz, (R - d) * 0.6, ox, oz, this.params);
            s.vx += tvx;
            s.vz += tvz;
            if (vn > 1) {
              this.traffic.hit(c, -nx * vn * 2, -nz * vn * 2);
              this.onImpact(vn, ox, oz);
              if (vn > 3) this.msg("ДТП! Штраф и повреждения", "bad");
            }
          }
        }
      }
    }
  }

  private onImpact(vn: number, ox: number, oz: number): void {
    if (vn <= 0.5) return;
    this.impactThisFrame = Math.max(this.impactThisFrame, vn);
    const s = this.state;
    // локальные координаты точки удара
    const lx = ox * Math.cos(s.yaw) - oz * Math.sin(s.yaw);
    const lz = ox * Math.sin(s.yaw) + oz * Math.cos(s.yaw);
    if (vn > 2.5) {
      this.crashes++;
      const msgs = applyHit(this.damage, lx, lz, vn, this.params.mass, this.spec.body.length / 2);
      msgs.forEach((m) => this.msg(m, "bad"));
      this.params = damagedParams(this.base, this.damage, this.coolant);
      this.audio.impact(vn);
      this.input.rumble(Math.min(1, vn / 8), 0.6, 220);
      this.shake = Math.min(1, vn / 10);
    }
  }

  resetCar(): void {
    this.prevPose = null;
    const s = this.state;
    s.x = this.lastSafe.x;
    s.z = this.lastSafe.z;
    s.yaw = this.lastSafe.yaw;
    s.vx = s.vz = s.r = 0;
    s.wL = s.wR = 0;
    if (this.score.combo > 0) this.msg("Ресет — связка сгорела", "bad");
    this.score.combo = 0;
    this.score.comboMaxAngle = 0;
    this.score.mult = 1;
    this.skids.clear();
  }

  private updateFx(dt: number, inp: DriveInput): void {
    const s = this.state;
    // интерполяция между двумя последними шагами физики: плавно на 144+ Гц
    const a = Math.min(1, this.physAcc / PHYS_DT);
    const pp = this.prevPose;
    const dyaw = pp ? Math.atan2(Math.sin(s.yaw - pp.yaw), Math.cos(s.yaw - pp.yaw)) : 0;
    const vis = pp ? { ...s, x: pp.x + (s.x - pp.x) * a, z: pp.z + (s.z - pp.z) * a, yaw: pp.yaw + dyaw * a } : s;
    updateCarVisual(this.car, vis, dt, this.params.rollStiffness, inp.brake > 0.1 || inp.handbrake > 0.1);
    const w = this.opts.weather;
    const surf = this.world.surfaceAt(s.x, s.z);
    const color = w.snow ? "#f4f8ff" : surf === "dirt" || surf === "grass" ? "#a08a6a" : w.surface === "wet" ? "#c8ccd0" : "#ececee";
    this.smoke.setColor(color);
    this.smoke.setScale(window.innerHeight * 0.9);
    this.smoke.setLight(w.night ? 0.16 : w.rain || w.id === "fog" ? 0.6 : w.id === "overcast" ? 0.75 : 0.9);
    const amount = w.surface === "wet" ? 0.5 : 1;
    const tmp = new THREE.Vector3();
    const vel = new THREE.Vector3();
    this.car.rearWheelLocal.forEach((lp, i) => {
      const k = i === 0 ? s.smokeL : s.smokeR;
      tmp.copy(lp).applyMatrix4(this.car.root.matrixWorld);
      this.skids.add(i, tmp, k > 0.35 && surf !== "grass", 0.24);
      const n = Math.floor(k * 3 * amount * this.settings().particles + Math.random());
      for (let j = 0; j < n; j++) {
        vel.set((Math.random() - 0.5) * 2 - s.vx * 0.15, 0.4 + Math.random() * 0.8, (Math.random() - 0.5) * 2 - s.vz * 0.15);
        tmp.y = 0.3;
        this.smoke.emit(tmp, vel, 2.0 + Math.random() * 1.4, 0.9 + k * 0.8, 1.4 + Math.random() * 1.0);
      }
    });
    this.smoke.update(dt, w.surface === "wet" ? 0.18 : 0.3, new THREE.Vector2(0.6, 0.2));
    if (s.popQueue > 0) {
      s.popQueue = 0;
      const pts = this.car.exhaustLocal.map((p) => p.clone().applyMatrix4(this.car.root.matrixWorld));
      this.flames.fire(pts);
      this.audio.pop();
    }
    this.flames.update(dt);
    this.precip.update(dt, this.cam.position, this.time);
    const headWorld = this.car.headPos.clone().applyMatrix4(this.car.root.matrixWorld);
    this.world.follow(this.car.root.position, s.yaw, headWorld);
    const slipAudio = Math.max(s.smokeL, s.smokeR, Math.max(0, s.frontSlip - 0.15));
    this.audio.setPerspective(this.camMode === 2 ? "cockpit" : "chase");
    this.audio.update({
      rpm: s.rpm, throttle: s.throttle, slip: w.surface === "snow" ? slipAudio * 0.3 : slipAudio, boost: s.boost, speed: s.speed, rain: !!w.rain, active: true,
      gear: s.gear, limiter: s.limiter,
      surface: w.surface === "snow" ? "snow" : surf === "dirt" || surf === "grass" ? surf : w.surface === "wet" ? "wet" : surf,
      slipAngle: s.speed > 2 ? Math.min(1, Math.max(0, (s.slipDeg - 7) / 30, s.frontSlip - 0.15)) : 0,
      wheelspin: Math.max(s.smokeL, s.smokeR),
    });
    if (this.params.vibration > 0.2 && s.speed > 8) this.input.rumble(0, this.params.vibration * 0.4, 60);
    else if (Math.max(s.smokeL, s.smokeR) > 0.5) this.input.rumble(0.05, 0.18, 50);
  }

  /** Витрина (меню тюнинга открыто): камера облетает машину. angle — от носа машины, рад (0 — спереди,
   *  π/2 — сбоку, π — сзади); shift — доля ширины экрана, на которую сдвинуть машину влево (под панель справа). */
  preview: { angle: number; shift: number } | null = null;

  /** Кадр витрины — вызывается и при «замороженной» симуляции, со своим dt. */
  updatePreview(dt: number): void {
    const pv = this.preview;
    if (!pv) return;
    const s = this.state;
    const len = this.spec.body.length;
    const a = s.yaw + pv.angle;
    const r = (len * 1.2 + 2.4) * (1 + 0.22 * Math.abs(Math.sin(pv.angle)));
    const car = new THREE.Vector3(s.x, 0, s.z);
    const want = car.clone().add(new THREE.Vector3(Math.sin(a) * r, 0, Math.cos(a) * r)).setY(1.25);
    const k = 1 - Math.exp(-dt * 5);
    this.camPos.lerp(want, k);
    // держим дистанцию по дуге, а не по хорде (иначе при развороте камера «ныряет» в машину)
    const off = this.camPos.clone().sub(car).setY(0);
    if (off.lengthSq() > 1e-6) this.camPos.copy(car.clone().add(off.setLength(r)).setY(this.camPos.y));
    this.camLook.lerp(car.clone().setY(0.62), k);
    this.cam.position.copy(this.camPos);
    this.cam.fov = 38;
    const w = 1000;
    const h = w / this.cam.aspect;
    this.cam.setViewOffset(w, h, pv.shift * w, 0, w, h);
    this.cam.updateProjectionMatrix();
    this.cam.lookAt(this.camLook);
  }

  private updateCamera(dt: number): void {
    if (this.preview) return;
    if (this.cam.view?.enabled) this.cam.clearViewOffset();
    const s = this.state;
    const fwd = new THREE.Vector3(Math.sin(s.yaw), 0, Math.cos(s.yaw));
    const velDir = s.speed > 3 ? new THREE.Vector3(s.vx, 0, s.vz).normalize() : fwd.clone();
    const dir = fwd.clone().lerp(velDir, 0.55).normalize();
    const car = new THREE.Vector3(s.x, 0, s.z);
    const [dist, h] = this.camMode === 0 ? [6.8, 2.3] : this.camMode === 1 ? [10, 3.6] : [0, 0];
    let want: THREE.Vector3;
    let look: THREE.Vector3;
    if (this.camMode === 2) {
      want = car.clone().add(fwd.clone().multiplyScalar(0.2)).setY(1.15 + this.car.body.position.y);
      look = car.clone().add(fwd.clone().multiplyScalar(20)).setY(1);
      this.camPos.copy(want);
    } else {
      want = car.clone().sub(dir.clone().multiplyScalar(dist)).setY(h);
      look = car.clone().add(dir.clone().multiplyScalar(2.5)).setY(0.9);
      this.camPos.lerp(want, 1 - Math.exp(-dt * 6));
    }
    this.camLook.lerp(look, 1 - Math.exp(-dt * 10));
    if (this.camLook.lengthSq() === 0) this.camLook.copy(look);
    this.shake = Math.max(0, this.shake - dt * 2.5);
    const vib = this.params.vibration > 0.2 && s.speed > 8 ? this.params.vibration * 0.02 : 0;
    const sh = this.shake * 0.25 + vib;
    this.cam.position.copy(this.camPos).add(new THREE.Vector3((Math.random() - 0.5) * sh, (Math.random() - 0.5) * sh, (Math.random() - 0.5) * sh));
    const st = this.settings();
    this.cam.fov = st.fov + Math.min(14, s.speed * 0.18);
    this.cam.updateProjectionMatrix();
    this.cam.lookAt(this.camLook);
  }

  finish(finishedRoute: boolean): void {
    if (this.finished) return;
    bank(this.score);
    this.finished = true;
    this.result = {
      score: this.score.total, time: Math.round(this.time * 100) / 100, bestCombo: this.score.bestCombo, maxAngle: Math.round(this.score.maxAngle),
      driftDistance: Math.round(this.driftDistance), longestChain: Math.round(this.score.bestDist), wallTime: Math.round(this.wallTime * 10) / 10, clips: this.clips, crashes: this.crashes, duration: this.time, finishedRoute,
    };
    this.audio.silence();
  }

  input0(): DriveInput {
    return this.lastInput;
  }

  dispose(): void {
    const sc = this.world.scene;
    sc.remove(this.car.root, this.smoke.points, this.skids.mesh, this.flames.group, this.precip.group);
    this.world.detachHeadlights();
    this.car.dispose();
    for (const v of this.trafficVis) {
      sc.remove(v.root);
      v.dispose();
    }
    if (this.routeMarker) {
      sc.remove(this.routeMarker);
      this.routeMarker.geometry.dispose();
      (this.routeMarker.material as THREE.Material).dispose();
    }
    for (const o of [this.smoke.points, this.skids.mesh, this.flames.group, this.precip.group])
      o.traverse((x) => {
        const m = x as THREE.Mesh;
        m.geometry?.dispose();
        const mm = m.material as THREE.Material | THREE.Material[] | undefined;
        for (const mat of Array.isArray(mm) ? mm : mm ? [mm] : []) {
          for (const v of Object.values(mat)) if (v instanceof THREE.Texture) v.dispose();
          if (mat instanceof THREE.ShaderMaterial) for (const u of Object.values(mat.uniforms)) if (u.value instanceof THREE.Texture) u.value.dispose();
          mat.dispose();
        }
      });
  }
}

/** Разбивает маршрут на точки не реже чем через step метров (для чекпоинтов). */
function densify(pts: [number, number][], step: number): [number, number][] {
  const out: [number, number][] = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1];
    const [bx, bz] = pts[i];
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / step));
    for (let k = 1; k <= n; k++) out.push([ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n]);
  }
  return out;
}
