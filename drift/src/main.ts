import "./style.css";
import * as THREE from "three";
import { carById } from "./data/cars";
import { weatherById, type WeatherId } from "./data/world";
import type { MapData } from "./data/mapTypes";
import { fallbackMap } from "./data/fallbackMap";
import { loadSave, storeSave, selectedCar, tick, type SaveData } from "./core/game";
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
        this.map = m;
        this.world = null;
        toast(`Карта: ${m.name}`, "good");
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

  ensureWorld(): World {
    if (!this.world) this.world = new World(this.map, QUALITY_PRESETS[this.settings.quality].shadowMap);
    return this.world;
  }

  startDrive(mode: SessionMode, weatherId: WeatherId, event?: GameEvent): void {
    const c = selectedCar(this.save);
    const world = this.ensureWorld();
    const weather = weatherById(event?.weather ?? weatherId);
    this.save.lastWeather = weather.id;
    world.scene.environment = this.renderer.envFor(weather.id, weather.sky, weather.night);
    this.session?.dispose();
    const country = (this.save as SaveData & { culture?: string }).culture ?? "us";
    this.session = new Session(world, this.renderer.camera, this.audio, this.input, () => this.settings, {
      owned: c, weather, mode, event, duration: event?.duration ?? (mode === "run" ? 120 : 0),
      culture: CULTURES.find((x) => x.id === country) ?? CULTURES[0], traffic: mode === "free" ? 22 : 0,
    });
    this.renderer.setScene(world.scene);
    this.mode = "drive";
    this.nav.enabled = false;
    this.screens.clear();
    this.ui.append(this.hud.el, h("div", { class: "attrib" }, this.map.attribution));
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
