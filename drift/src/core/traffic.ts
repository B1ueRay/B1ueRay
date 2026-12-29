import type { MapData } from "../data/mapTypes";

/** Стиль вождения по странам: влияет на скорость, дистанцию, реакцию на игрока и сторону движения. */
export interface DrivingCulture {
  id: string;
  name: string;
  side: "right" | "left";
  speedFactor: number; // относительно лимита
  speedJitter: number;
  gap: number; // секунды до впереди идущего
  aggression: number; // 0..1: как сильно не уступает
  honk: number; // склонность сигналить
  laneDiscipline: number; // 0..1: держится ли своей полосы
  density: number; // машин на км
  note: string;
}

export const CULTURES: DrivingCulture[] = [
  { id: "jp", name: "Япония", side: "left", speedFactor: 0.95, speedJitter: 0.06, gap: 2.2, aggression: 0.1, honk: 0.05, laneDiscipline: 0.98, density: 11, note: "Левостороннее движение, вежливо, ровно, по правилам. Мигнут аварийкой в знак «спасибо»." },
  { id: "de", name: "Германия", side: "right", speedFactor: 1.05, speedJitter: 0.08, gap: 1.8, aggression: 0.35, honk: 0.15, laneDiscipline: 0.95, density: 10, note: "Правый ряд для езды, левый для обгона. Нарушишь — проморгают дальним." },
  { id: "it", name: "Италия", side: "right", speedFactor: 1.12, speedJitter: 0.3, gap: 0.8, aggression: 0.65, honk: 0.8, laneDiscipline: 0.5, density: 12, note: "Полосы — это творческая интерпретация. Клаксон — часть речи." },
  { id: "us", name: "США", side: "right", speedFactor: 1.08, speedJitter: 0.15, gap: 1.6, aggression: 0.4, honk: 0.25, laneDiscipline: 0.8, density: 8, note: "Большие пикапы, круиз-контроль, обгон с любой стороны." },
  { id: "east", name: "Восточная Европа / СНГ", side: "right", speedFactor: 1.15, speedJitter: 0.25, gap: 1.0, aggression: 0.75, honk: 0.6, laneDiscipline: 0.6, density: 9, note: "Ограничение — это рекомендация. Поворотник — признак слабости." },
  { id: "uk", name: "Великобритания", side: "left", speedFactor: 1.0, speedJitter: 0.1, gap: 1.7, aggression: 0.3, honk: 0.1, laneDiscipline: 0.9, density: 10, note: "Левостороннее, кольца на каждом углу, очень вежливо, пока ты не влез без очереди." },
];

export interface TrafficCar {
  id: number;
  road: number;
  dir: 1 | -1;
  seg: number;
  t: number; // 0..1 на сегменте
  speed: number;
  target: number;
  x: number;
  z: number;
  yaw: number;
  colorIdx: number;
  modelIdx: number;
  stunned: number; // после ДТП стоит
  honkCd: number;
  pushX: number;
  pushZ: number;
}

const LIMITS: Record<string, number> = { motorway: 27, primary: 16.7, secondary: 13.9, residential: 11, service: 6, track: 6, raceway: 6 };
/** Замедление при торможении, м/с² (то же, что в update: `accel = 7`). */
const BRAKE = 7;
/** Стартовый трафик не ставим ближе этого к точке спавна игрока, м. */
export const SPAWN_CLEAR = 25;
/** Перенос дальней машины к игроку — не ближе этого, м. */
const RESPAWN_MIN = 90;

export class Traffic {
  cars: TrafficCar[] = [];
  private roads: MapData["roads"];
  private segLen: number[][];
  constructor(map: MapData, public culture: DrivingCulture, count: number, private rnd = Math.random) {
    this.roads = map.roads.filter((r) => r.kind !== "track" && r.kind !== "raceway" && r.pts.length >= 2);
    this.segLen = this.roads.map((r) => r.pts.slice(1).map((p, i) => Math.hypot(p[0] - r.pts[i][0], p[1] - r.pts[i][1])));
    // нет дорог для трафика (например, только трековые) — нет и трафика (BUG-10)
    if (!this.roads.length) return;
    // стартовые машины обходят точку спавна игрока (BUG-09); если не вышло за 20 попыток — самая дальняя из них
    for (let i = 0; i < count; i++) this.cars.push(this.spawn(i, map.spawn, SPAWN_CLEAR, true)!);
  }

  /**
   * Случайная машина на случайной дороге не ближе `minDist` к `avoid`. Если за 20 попыток не вышло:
   * `bestEffort` — самая дальняя из попыток, иначе null (машину не переносим).
   */
  private spawn(id: number, avoid: { x: number; z: number } | undefined, minDist: number, bestEffort: boolean): TrafficCar | null {
    let best: TrafficCar | null = null;
    let bestD = -1;
    for (let tries = 0; tries < 20; tries++) {
      const road = Math.floor(this.rnd() * this.roads.length);
      const r = this.roads[road];
      const seg = Math.floor(this.rnd() * (r.pts.length - 1));
      const c: TrafficCar = {
        id, road, dir: this.rnd() < 0.5 ? 1 : -1, seg, t: this.rnd(), speed: 0, target: 10, x: 0, z: 0, yaw: 0,
        colorIdx: Math.floor(this.rnd() * 12), modelIdx: Math.floor(this.rnd() * 100), stunned: 0, honkCd: 0, pushX: 0, pushZ: 0,
      };
      this.place(c);
      c.speed = c.target;
      if (!avoid) return c;
      const d2 = (c.x - avoid.x) ** 2 + (c.z - avoid.z) ** 2;
      if (d2 > minDist * minDist) return c;
      if (d2 > bestD) { bestD = d2; best = c; }
    }
    return bestEffort ? best : null;
  }

  private laneOffset(width: number): number {
    const lane = Math.min(3.6, width / 4);
    return this.culture.side === "right" ? lane : -lane;
  }

  private place(c: TrafficCar): void {
    const r = this.roads[c.road];
    const a = r.pts[c.seg];
    const b = r.pts[c.seg + 1];
    let dx = b[0] - a[0];
    let dz = b[1] - a[1];
    const l = Math.hypot(dx, dz) || 1;
    dx /= l;
    dz /= l;
    const fx = dx * c.dir;
    const fz = dz * c.dir;
    // правая сторона относительно направления движения = (−fz, fx)
    const off = this.laneOffset(r.width);
    const rx = -fz;
    const rz = fx;
    c.x = a[0] + (b[0] - a[0]) * c.t + rx * off + c.pushX;
    c.z = a[1] + (b[1] - a[1]) * c.t + rz * off + c.pushZ;
    c.yaw = Math.atan2(fx, fz);
    const lim = LIMITS[r.kind] ?? 12;
    c.target = c.target || lim;
  }

  /** player: позиция и скорость игрока — ИИ тормозит/сигналит, если ты рядом. */
  update(dt: number, player: { x: number; z: number; vx: number; vz: number }, onHonk: (c: TrafficCar) => void): void {
    const cu = this.culture;
    for (const c of this.cars) {
      const r = this.roads[c.road];
      const lim = (LIMITS[r.kind] ?? 12) * cu.speedFactor;
      if (!c.target || Math.abs(c.target - lim) > lim * 0.5) c.target = lim * (1 + (this.rnd() - 0.5) * cu.speedJitter * 2);
      c.honkCd -= dt;
      c.pushX *= 1 - Math.min(1, dt * 0.5);
      c.pushZ *= 1 - Math.min(1, dt * 0.5);
      if (c.stunned > 0) {
        c.stunned -= dt;
        c.speed = Math.max(0, c.speed - 12 * dt);
      } else {
        // кто впереди: игрок или другая машина
        const fx = Math.sin(c.yaw);
        const fz = Math.cos(c.yaw);
        let want = c.target;
        const check = (ox: number, oz: number, ospeed: number, isPlayer: boolean) => {
          const dx = ox - c.x;
          const dz = oz - c.z;
          const ahead = dx * fx + dz * fz;
          const lat = Math.abs(dx * fz - dz * fx);
          if (ahead > 0 && ahead < 40 && lat < 3.2) {
            // Не меньше тормозного пути до скорости того, кто впереди (v²/2a) + 5 м: агрессия — про дистанцию
            // в потоке, а не про таран (BUG-06: «Италия»/«Восток» въезжали в стоящего игрока).
            const brakeDist = Math.max(0, c.speed * c.speed - ospeed * ospeed) / (2 * BRAKE) + 5;
            const safe = Math.max(5, brakeDist, c.speed * cu.gap * (isPlayer ? 1 + (1 - cu.aggression) : 1));
            if (ahead < safe) want = Math.min(want, Math.max(0, ospeed - (safe - ahead) * 0.8));
            if (isPlayer && ahead < 12 && c.honkCd <= 0 && this.rnd() < cu.honk) {
              c.honkCd = 4;
              onHonk(c);
            }
          }
        };
        const ps = Math.hypot(player.vx, player.vz);
        check(player.x, player.z, ps * 0.5, true);
        for (const o of this.cars) if (o !== c) check(o.x, o.z, o.speed, false);
        const accel = want > c.speed ? 2.2 + cu.aggression * 1.5 : BRAKE;
        c.speed += Math.sign(want - c.speed) * Math.min(Math.abs(want - c.speed), accel * dt);
      }
      // продвижение по полилинии
      let dist = c.speed * dt;
      while (dist > 0) {
        const L = this.segLen[c.road][c.seg] || 1;
        const remain = c.dir > 0 ? (1 - c.t) * L : c.t * L;
        if (dist < remain) {
          c.t += (c.dir * dist) / L;
          dist = 0;
        } else {
          dist -= remain;
          const next = c.seg + c.dir;
          if (next < 0 || next >= r.pts.length - 1) {
            // конец дороги: разворот или пересадка на соседнюю дорогу у конца
            const end = c.dir > 0 ? r.pts[r.pts.length - 1] : r.pts[0];
            const jump = this.findConnection(end[0], end[1], c.road);
            if (jump) {
              c.road = jump.road;
              c.seg = jump.seg;
              c.dir = jump.dir;
              c.t = jump.dir > 0 ? 0 : 1;
            } else {
              c.dir = (c.dir * -1) as 1 | -1;
              c.t = c.dir > 0 ? 0 : 1;
            }
            break;
          }
          c.seg = next;
          c.t = c.dir > 0 ? 0 : 1;
        }
      }
      this.place(c);
      // слишком далеко от игрока — переносим ближе (поток вокруг игрока)
      if ((c.x - player.x) ** 2 + (c.z - player.z) ** 2 > 400 * 400) {
        const n = this.spawn(c.id, player, RESPAWN_MIN, false);
        if (n) Object.assign(c, n);
      }
    }
  }

  private findConnection(x: number, z: number, exclude: number): { road: number; seg: number; dir: 1 | -1 } | null {
    const opts: { road: number; seg: number; dir: 1 | -1 }[] = [];
    this.roads.forEach((r, i) => {
      if (i === exclude) return;
      const first = r.pts[0];
      const last = r.pts[r.pts.length - 1];
      if ((first[0] - x) ** 2 + (first[1] - z) ** 2 < 100) opts.push({ road: i, seg: 0, dir: 1 });
      if ((last[0] - x) ** 2 + (last[1] - z) ** 2 < 100) opts.push({ road: i, seg: r.pts.length - 2, dir: -1 });
    });
    return opts.length ? opts[Math.floor(this.rnd() * opts.length)] : null;
  }

  /** Удар игрока по машине трафика: возвращает силу удара. */
  hit(c: TrafficCar, impulseX: number, impulseZ: number): void {
    c.stunned = 6;
    c.pushX += impulseX * 0.15;
    c.pushZ += impulseZ * 0.15;
  }
}
