import "./style.css";
import * as THREE from "three";
import { carById } from "./data/cars";
import { weatherById, type WeatherId } from "./data/world";
import type { MapData } from "./data/mapTypes";
import { fallbackMap } from "./data/fallbackMap";
import { generateMap } from "./data/mapGen";
import { playlistById, setupMatch, startCup, boardKey, type MatchCtx, type PlaylistId, type Track } from "./core/competitive";
import { performanceIndex } from "./core/tuning";
import { loadSave, storeSave, selectedCar, tick, isDrivable, gameDay, type SaveData } from "./core/game";
import { CULTURES } from "./core/traffic";
import type { Settings } from "./core/settings";
import type { GameEvent } from "./core/events";
import { Renderer } from "./engine/renderer";
import { Input } from "./engine/input";
import { GameAudio } from "./engine/audio";
import { GarageScene } from "./engine/garage";
import { World } from "./engine/world";
import { buildCarVisual, type CarVisual } from "./engine/carMesh";
import { Session, type SessionMode } from "./game/session";
import { Hud } from "./ui/hud";
import { PadNav, h, toast } from "./ui/dom";
import { Screens } from "./ui/screens";
import { QUALITY_PRESETS } from "./core/settings";

export class App {
  save: SaveData;
  readonly renderer: Renderer;
  readonly input: Input;
  readonly audio = new GameAudio();
  readonly garage = new GarageScene();
  readonly nav = new PadNav();
  readonly ui = document.getElementById("ui")!;
  world: World | null = null;
  map: MapData = fallbackMap();
  realMap: MapData | null = null;
  session: Session | null = null;
  hud: Hud;
  screens: Screens;
  mode: "menu" | "drive" | "paused" = "menu";
  private garageCar: CarVisual | null = null;
  private garageKey = "";
  garageFocus: "full" | "front" | "rear" | "wheel" = "full";
  private last = performance.now();
  private saveTimer = 0;
  private fpsAcc = 0;
  private fpsN = 0;
  fps = 0;

  constructor() {
    this.save = loadSave(window.localStorage);
    this.input = new Input(() => this.settings);
    this.renderer = new Renderer(document.getElementById("game")!, () => this.settings);
    this.hud = new Hud(() => this.settings);
    this.screens = new Screens(this);
    this.applySettings();
    this.renderer.setScene(this.garage.scene);
    this.garage.scene.environment = this.renderer.studioEnv();
    const unlock = () => this.audio.init();
    window.addEventListener("pointerdown", unlock);
    window.addEventListener("keydown", unlock);
    window.addEventListener("gamepadconnected", (e) => toast(`Геймпад подключен: ${(e as GamepadEvent).gamepad.id.slice(0, 40)}`, "good"));
    window.addEventListener("beforeunload", () => this.persist());
    this.loadRealMap();
    this.refreshGarageCar();
    const params = new URLSearchParams(location.search);
    if (params.get("drive")) {
      this.startDrive((params.get("mode") as SessionMode) ?? "free", (params.get("weather") as WeatherId) ?? "clear");
    } else this.screens.show("home");
    requestAnimationFrame(() => document.getElementById("boot")?.classList.add("gone"));
    requestAnimationFrame((t) => this.loop(t));
  }

  get settings(): Settings {
    return this.save.settings;
  }

  /** Если рядом лежит запечённая карта реального города (public/maps/city.json) — используем её. */
  private async loadRealMap(): Promise<void> {
    try {
      const res = await fetch("./maps/city.json");
      if (!res.ok) return;
      const m = (await res.json()) as MapData;
      if (m.roads?.length) {
        this.realMap = m;
        toast(`Доступна карта реального города: ${m.name}`, "good");
        this.screens.refresh();
      }
    } catch {
      /* нет файла — процедурная карта */
    }
  }

  applySettings(): void {
    document.documentElement.style.setProperty("--ui", String(this.settings.uiScale));
    document.body.classList.toggle("cb", this.settings.colorblind);
    this.renderer.resize();
    this.audio.setVolumes(this.settings.masterVol, this.settings.engineVol);
  }

  persist(): void {
    storeSave(window.localStorage, this.save);
  }

  refreshGarageCar(): void {
    const c = selectedCar(this.save);
    const key = JSON.stringify([c.uid, c.build, c.tune, c.color, c.condition.body]);
    if (key === this.garageKey) return;
    this.garageKey = key;
    this.garageCar?.dispose();
    const spec = carById(c.carId);
    this.garageCar = buildCarVisual(spec, c.build, c.tune, c.color, c.condition.body);
    this.garageCar.root.position.set(0, 0.06, 0);
    this.garage.setCar(this.garageCar.root);
  }

  /** Карта для свободной езды по выбору игрока. */
  mapForChoice(): MapData {
    const ch = this.save.mapChoice;
    if (ch.kind === "random") return generateMap(ch.seed, ch.theme);
    if (ch.kind === "real" && this.realMap) return this.realMap;
    return fallbackMap();
  }

  /** Сменить карту: старый мир выгружается из видеопамяти. */
  useMap(m: MapData): void {
    if (this.world && this.map.id === m.id) return;
    this.world?.dispose();
    this.world = null;
    this.map = m;
  }

  ensureWorld(): World {
    if (!this.world) this.world = new World(this.map, QUALITY_PRESETS[this.settings.quality].shadowMap);
    return this.world;
  }

  startDrive(mode: SessionMode, weatherId: WeatherId, event?: GameEvent, extra: { match?: MatchCtx; map?: MapData; duration?: number } = {}): void {
    const c = selectedCar(this.save);
    this.session?.dispose();
    this.session = null;
    this.useMap(extra.map ?? this.mapForChoice());
    const world = this.ensureWorld();
    const weather = weatherById(event?.weather ?? weatherId);
    this.save.lastWeather = weather.id;
    world.scene.environment = this.renderer.envFor(weather.id, weather.sky, weather.night);
    const country = this.save.culture ?? "us";
    this.session = new Session(world, this.renderer.camera, this.audio, this.input, () => this.settings, {
      owned: c, weather, mode, event, duration: extra.duration ?? event?.duration ?? (mode === "run" ? 120 : 0),
      culture: CULTURES.find((x) => x.id === country) ?? CULTURES[0], traffic: mode === "free" && !extra.match ? 22 : 0, match: extra.match,
    });
    this.renderer.setScene(world.scene);
    this.mode = "drive";
    this.nav.enabled = false;
    this.screens.clear();
    this.ui.append(this.hud.el, h("div", { class: "attrib" }, this.map.attribution));
  }

  // ---------- соревновательные режимы ----------
  /** Машина на ходу? Иначе — подсказка и отказ (для всех кнопок Арены). */
  private canDrive(): boolean {
    if (isDrivable(selectedCar(this.save))) return true;
    toast("Машина не на ходу — сначала Мастерская", "bad");
    return false;
  }

  startMatch(id: PlaylistId): void {
    if (!this.canDrive()) return;
    const pl = playlistById(id);
    if (id === "cup") return this.playCup();
    const setup = setupMatch(this.save.comp, id, new Date());
    this.startDrive("run", setup.weather, undefined, { match: { kind: "match", setup }, map: generateMap(setup.seed), duration: pl.duration });
  }

  playCup(): void {
    const comp = this.save.comp;
    if (!comp.cup || comp.cup.done) startCup(comp, new Date(), gameDay(this.save));
    const cup = comp.cup!;
    const pool = playlistById("cup").weatherPool;
    this.startDrive("run", pool[cup.round % pool.length], undefined, { match: { kind: "cup" }, map: generateMap(cup.seed), duration: playlistById("cup").duration });
  }

  async startBoard(track: Track, weatherId: WeatherId): Promise<void> {
    if (!this.canDrive()) return;
    let map: MapData;
    if (track.seed !== undefined) map = generateMap(track.seed);
    else if (track.kind === "irl") {
      try {
        const res = await fetch(`./${track.file}`);
        if (!res.ok) throw new Error(String(res.status));
        map = (await res.json()) as MapData;
      } catch {
        toast("Геометрия этой трассы ещё не запечена из OpenStreetMap (scripts/bake-osm.mjs).", "bad");
        return;
      }
    } else map = fallbackMap();
    const c = selectedCar(this.save);
    const cls = performanceIndex(carById(c.carId), c.build, c.tune, weatherById(weatherId)).cls;
    const ctx: MatchCtx = { kind: "board", track, key: boardKey(track.id, cls, weatherId) };
    if (track.mode === "timeAttack") {
      const ev: GameEvent = { id: `board-${track.id}`, name: track.name, mode: "timeAttack", desc: "", maxClass: "S", weather: weatherId, duration: 0, entry: 0, repRequired: 0, prizes: [0, 0, 0], repPrize: 0, rivals: [], par: 80, checkpoints: "loop" };
      this.startDrive("event", weatherId, ev, { match: ctx, map });
    } else this.startDrive("run", weatherId, undefined, { match: ctx, map, duration: 90 });
  }

  pause(): void {
    if (this.mode !== "drive") return;
    this.mode = "paused";
    this.audio.silence();
    this.nav.enabled = true;
    this.screens.pauseMenu();
  }

  resume(): void {
    this.mode = "drive";
    this.nav.enabled = false;
    this.ui.querySelector(".center-modal")?.remove();
  }

  endDrive(): void {
    const s = this.session;
    if (!s) return;
    if (!s.finished) s.finish(false);
    const c = selectedCar(this.save);
    c.damage = { ...s.damage };
    this.screens.results(s);
  }

  exitToMenu(): void {
    this.session?.dispose();
    this.session = null;
    this.mode = "menu";
    this.nav.enabled = true;
    this.audio.silence();
    this.renderer.setScene(this.garage.scene);
    this.refreshGarageCar();
    this.persist();
    this.screens.show("garage");
  }

  private loop(t: number): void {
    const dt = Math.min(0.1, (t - this.last) / 1000);
    this.last = t;
    this.fpsAcc += dt;
    this.fpsN++;
    if (this.fpsAcc > 1) {
      this.fps = Math.round(this.fpsN / this.fpsAcc);
      this.fpsAcc = 0;
      this.fpsN = 0;
    }
    const pad = this.input.pad();
    this.nav.poll(dt, pad);
    if (this.mode === "drive" && this.session) {
      this.session.update(dt);
      this.hud.update(this.session);
      if (this.input.pressed("pause")) this.pause();
      if (this.session.spotPrompt && this.input.pressed("interact")) {
        const loc = this.session.spotPrompt.locId;
        if (loc) {
          this.pause();
          this.screens.scoutFromDrive(loc);
        }
      }
      if (this.session.finished) {
        this.mode = "paused";
        this.nav.enabled = true;
        this.endDrive();
      }
    } else if (this.mode === "paused") {
      this.input.poll(dt);
      if (this.input.pressed("pause") && !this.session?.finished) this.resume();
    } else {
      this.input.poll(dt);
      this.garage.update(dt, this.renderer.camera, this.garageFocus);
      if (this.garageCar) for (const w of this.garageCar.wheels) if (w.front) w.pivot.rotation.y = Math.sin(t / 900) * 0.25;
    }
    this.saveTimer += dt;
    if (this.saveTimer > 1) {
      this.saveTimer = 0;
      const done = tick(this.save, Date.now());
      if (done.length) {
        done.forEach((d) => toast(d, "good"));
        this.refreshGarageCar();
        this.screens.refresh();
        this.persist();
      } else this.screens.tickTimers();
    }
    this.renderer.render();
    requestAnimationFrame((tt) => this.loop(tt));
  }
}

function boot(): void {
  try {
    const c = document.createElement("canvas");
    if (!c.getContext("webgl2")) throw new Error("WebGL2 недоступен");
    const app = new App();
    (window as unknown as { app: App; THREE: typeof THREE }).app = app;
  } catch (e) {
    document.getElementById("boot")!.innerHTML = `<div class="boot-logo">SIDEWAYS<span>SYNDICATE</span></div><div class="boot-sub">Не удалось запустить графику: ${(e as Error).message}. Обнови драйвер видеокарты или включи аппаратное ускорение в браузере.</div>`;
  }
}

boot();
