import "./mobile.css";
import { carById } from "../data/cars";
import { ATELIERS, STOCK_BUILD, STOCK_TUNE, type Atelier, type Build, type Tune } from "../data/parts";
import { WEATHERS, weatherById, type WeatherId } from "../data/world";
import type { MapData } from "../data/mapTypes";
import { fallbackMap } from "../data/fallbackMap";
import { generateMap, randomSeed, seedCode } from "../data/mapGen";
import { newOwnedCar, type OwnedCar } from "../core/game";
import { CULTURES } from "../core/traffic";
import { DEFAULT_SETTINGS, QUALITY_PRESETS, autoQuality, type Settings } from "../core/settings";
import { Renderer } from "../engine/renderer";
import { GameAudio } from "../engine/audio";
import { World } from "../engine/world";
import { Session } from "../game/session";
import { setDefaultCarLod } from "../engine/carMesh";
import { GENRES } from "../engine/music";
import { TouchInput, type SteerMode } from "./touch";

/**
 * Тест-драйв для браузера и телефона: та же физика, тюнинг, мир и рендер, что в PC-версии,
 * но без меню, гаража и экономики. Задача — пощупать езду.
 */

// ---------- сетапы машин: от стока до про-корча ----------
const DRIFT: Partial<Build> = { diff: "welded", handbrake: "hydro", angleKit: "street", suspension: "coilover", tireF: "sport", tireR: "drift", clutch: "sport" };
const DRIFT_TUNE: Partial<Tune> = { heightF: -35, heightR: -30, springF: 0.55, springR: 0.5, damper: 0.55, arbF: 0.6, arbR: 0.45, camberF: -4.5, camberR: -0.75, toeF: -0.1, toeR: 0.15, caster: 7.5, ackermann: 0.3, pressureF: 2.0, pressureR: 2.6 };

interface Preset {
  id: string;
  name: string;
  car: string;
  build: Partial<Build>;
  tune: Partial<Tune>;
  color?: string;
}

const PRESETS: Preset[] = [
  { id: "z86stock", name: "Z86 сток", car: "toraZ86", build: {}, tune: {} },
  { id: "z86", name: "Z86 «Перевал»", car: "toraZ86", build: { ...DRIFT, engine: 1, exhaust: "sport" }, tune: DRIFT_TUNE, color: "#f4f4f4" },
  { id: "vostok", name: "Восток 07 дворовый", car: "vostok07", build: { ...DRIFT, engine: 1, exhaust: "straight" }, tune: DRIFT_TUNE, color: "#e23b3b" },
  { id: "s5", name: "S5 стрит-дрифт", car: "hoshiS5", build: { ...DRIFT, engine: 1, turbo: 1, intercooler: 1, ecu: 1, exhaust: "popcorn", wheels: "wide" }, tune: DRIFT_TUNE, color: "#ff3d8b" },
  { id: "e3", name: "E-Drei 325 стрит", car: "vogelE3", build: { ...DRIFT, engine: 1, exhaust: "sport" }, tune: DRIFT_TUNE },
  { id: "jz", name: "Kurogane JZ про", car: "kurogane", build: { ...DRIFT, diff: "twoWay", angleKit: "pro", suspension: "pro", engine: 2, turbo: 1, intercooler: 1, ecu: 1, intake: 1, exhaust: "popcorn", widebody: 1, wing: "duck", wheels: "xwide", weight: 1 }, tune: DRIFT_TUNE, color: "#101010" },
  { id: "fd", name: "RX-Seven FD", car: "kanzenRX7", build: { ...DRIFT, engine: 1, turbo: 1, ecu: 1, exhaust: "popcorn" }, tune: DRIFT_TUNE },
  { id: "gt", name: "Falkon GT 5.0", car: "falkonGT", build: { ...DRIFT, diff: "oneHalf", exhaust: "straight", wheels: "wide" }, tune: DRIFT_TUNE },
  // полный привод: тянет из заноса, контрруля меньше, газ нужен смелее
  { id: "raijin", name: "Raijin TT-4", car: "raijin", build: { ...DRIFT, diff: "oneHalf", exhaust: "sport" }, tune: DRIFT_TUNE },
  { id: "sora", name: "Sora R4", car: "soraR4", build: { ...DRIFT, diff: "oneHalf", exhaust: "straight" }, tune: DRIFT_TUNE },
];

/** Подпись сетапа в списке и в заезде: имя + привод (RWD/AWD/FWD). */
const presetLabel = (p: Preset) => `${p.name} · ${carById(p.car).drive}`;

const MAPS = [
  { id: "port", name: "Портовый район" },
  { id: "random", name: "Случайная" },
  { id: "real", name: "Реальный город" },
] as const;
type MapId = (typeof MAPS)[number]["id"];

interface Prefs {
  preset: string;
  weather: WeatherId;
  map: MapId;
  seed: number;
  steer: SteerMode;
  sens: number;
  assist: number;
  manual: boolean;
  gfx: "auto" | "mobile" | "low" | "medium" | "high";
  traffic: number;
  analogGas: boolean;
  /** обвес поверх сетапа: "" — как в сетапе */
  kitF: Atelier | "";
  kitR: Atelier | "";
  kitS: Atelier | "";
  face: -1 | 0 | 1 | 2;
  music: "off" | "phonk" | "synthwave" | "lofi";
  musicVol: number;
}

const PREF_KEY = "sideways-testdrive";
function loadPrefs(): Prefs {
  const d: Prefs = { preset: "z86", weather: "clear", map: "port", seed: randomSeed(), steer: "drag", sens: 1, assist: 0.35, manual: false, gfx: "auto", traffic: 6, analogGas: false, kitF: "", kitR: "", kitS: "", face: -1, music: "phonk", musicVol: 0.5 };
  try {
    return { ...d, ...(JSON.parse(localStorage.getItem(PREF_KEY) ?? "{}") as Partial<Prefs>) };
  } catch {
    return d;
  }
}
function savePrefs(p: Prefs): void {
  try {
    localStorage.setItem(PREF_KEY, JSON.stringify(p));
  } catch {
    /* приватный режим — без сохранения */
  }
}

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const isTouch = matchMedia("(pointer: coarse)").matches || "ontouchstart" in window;

class TestDrive {
  prefs = loadPrefs();
  settings: Settings;
  renderer: Renderer;
  input: TouchInput;
  audio = new GameAudio();
  world: World | null = null;
  map: MapData | null = null;
  session: Session | null = null;
  private realMap: MapData | null = null;
  private last = performance.now();
  private hudT = 0;
  private fpsAcc = 0;
  private fpsN = 0;
  fps = 0;
  private running = false;
  private lastMsg = 0;
  private tiltChecked = false;

  constructor() {
    // телефон: облегчённые модели машин (≈7k треугольников) и без дорогого стекла с преломлением
    if (isTouch) setDefaultCarLod("low");
    this.settings = this.makeSettings();
    this.renderer = new Renderer($("game"), () => this.settings);
    this.input = new TouchInput(() => this.settings, document.body);
    // витрина: палец по свободной части экрана крутит машину, пока открыто меню
    {
      let drag: { id: number; x: number } | null = null;
      const layer = $("touch");
      layer.addEventListener("pointerdown", (e) => {
        if ($("panel").classList.contains("hidden")) return;
        drag = { id: e.pointerId, x: e.clientX };
      });
      window.addEventListener("pointermove", (e) => {
        if (!drag || e.pointerId !== drag.id) return;
        const d = ((e.clientX - drag.x) / window.innerWidth) * Math.PI * 1.6;
        drag.x = e.clientX;
        this.pvAngle -= d;
        this.pvTarget = this.pvAngle;
      });
      const end = (e: PointerEvent) => { if (drag && e.pointerId === drag.id) drag = null; };
      window.addEventListener("pointerup", end);
      window.addEventListener("pointercancel", end);
    }
    this.applyPrefs();
    this.bindUi();
    // сохранён «Наклон», а датчика нет (окно Claude, ПК) — через 1.5 с честно откатываемся на палец
    if (this.prefs.steer === "tilt")
      setTimeout(() => {
        this.tiltChecked = true;
        if (!this.input.tiltAlive) {
          this.flash("Датчик наклона недоступен — руль пальцем");
          this.applyPrefs();
        }
      }, 1500);
    this.start();
    $("bootSub").textContent = "Готово. Звук включится после нажатия.";
    $("bStart").classList.remove("hidden");
    requestAnimationFrame((t) => this.loop(t));
  }

  makeSettings(): Settings {
    const p = this.prefs;
    // «Авто»: пресет по устройству (телефон → mobile), разрешение держит динамический скейлер рендера
    const q: Settings["quality"] = p.gfx === "auto" ? autoQuality() : p.gfx;
    return {
      ...DEFAULT_SETTINGS,
      quality: q,
      bloom: q !== "mobile" && q !== "low",
      shadows: q !== "low",
      particles: QUALITY_PRESETS[q].particles,
      fov: isTouch ? 66 : 62,
      autoGearbox: !p.manual,
      countersteer: p.assist,
      stability: p.assist > 0 ? 0.1 : 0,
      steerSens: p.sens,
      vibration: true,
    };
  }

  applyPrefs(): void {
    this.settings = this.makeSettings();
    const p = this.prefs;
    if (p.steer === "tilt" && !this.input.tiltAlive && this.tiltChecked) p.steer = "drag";
    this.input.setMode(p.steer);
    // палец: полный лок за ~17% короткой стороны экрана (≈65 px на телефоне)
    this.input.steerRange = Math.round((Math.min(window.innerWidth, window.innerHeight) * 0.17) / p.sens);
    this.input.wheelLockDeg = 100 / p.sens;
    this.input.analogGas = p.analogGas;
    this.input.tiltRangeDeg = 22 / p.sens;
    $("hint").classList.toggle("up", p.steer === "arrows");
    $("hint").textContent = p.steer === "wheel" ? "крути руль пальцем, отпусти — вернётся" : p.steer === "tilt" ? "наклоняй телефон как руль" : p.steer === "arrows" ? "◀ ▶ — руль, держи дольше — круче" : "← руль: тяни пальцем вбок →";
    this.renderer.resize();
    $("shift").classList.toggle("hidden", !this.prefs.manual);
    savePrefs(this.prefs);
  }

  private owned(): OwnedCar {
    const pr = PRESETS.find((p) => p.id === this.prefs.preset) ?? PRESETS[0];
    const spec = carById(pr.car);
    const p = this.prefs;
    const build: Build = { ...STOCK_BUILD, ...pr.build };
    if (p.kitF) build.bumperF = p.kitF;
    if (p.kitR) build.bumperR = p.kitR;
    if (p.kitS) build.skirts = p.kitS;
    if (p.face >= 0) build.face = p.face as Build["face"];
    return newOwnedCar(pr.car, { build, tune: { ...STOCK_TUNE, ...pr.tune }, color: pr.color ?? spec.color, label: presetLabel(pr) });
  }

  private mapFor(): MapData {
    if (this.prefs.map === "random") return generateMap(this.prefs.seed);
    if (this.prefs.map === "real" && this.realMap) return this.realMap;
    return fallbackMap();
  }

  /** Перезапуск заезда: новая машина/погода; мир пересоздаётся только при смене карты. */
  start(): void {
    this.session?.dispose();
    this.session = null;
    const map = this.mapFor();
    if (!this.world || this.map?.id !== map.id) {
      this.world?.dispose();
      this.map = map;
      const q = QUALITY_PRESETS[this.settings.quality];
      this.world = new World(map, Math.min(q.shadowMap, isTouch ? 1024 : 2048));
    }
    const weather = weatherById(this.prefs.weather);
    this.world.scene.environment = this.renderer.envFor(weather.id, weather.sky, weather.night);
    this.session = new Session(this.world, this.renderer.camera, this.audio, this.input, () => this.settings, {
      owned: this.owned(), weather, mode: "free", duration: 0,
      culture: CULTURES[0], traffic: this.prefs.traffic,
    });
    this.renderer.setScene(this.world.scene);
  }

  private async loadReal(): Promise<boolean> {
    if (this.realMap) return true;
    try {
      const r = await fetch("./maps/city.json");
      if (!r.ok) return false;
      const m = (await r.json()) as MapData;
      if (!m.roads?.length) return false;
      this.realMap = m;
      return true;
    } catch {
      return false;
    }
  }

  // ---------- интерфейс ----------
  bindUi(): void {
    const unlock = () => this.audio.init();
    window.addEventListener("pointerdown", unlock);
    window.addEventListener("keydown", unlock);
    this.audio.music.onTrack = (name) => this.flash(`♪ ${name}`);
    $("bStart").addEventListener("click", () => {
      this.audio.init();
      this.applyMusic();
      $("boot").classList.add("hidden");
      this.running = true;
      if (isTouch) this.fullscreen();
    });
    $("bReset").addEventListener("click", () => this.input.tap("reset"));
    $("bCam").addEventListener("click", () => this.input.tap("camera"));
    $("bUp").addEventListener("click", () => this.input.tap("shiftUp"));
    $("bDn").addEventListener("click", () => this.input.tap("shiftDown"));
    $("bFull").addEventListener("click", () => this.fullscreen());
    $("bMusic").addEventListener("click", () => {
      if (this.prefs.music === "off") {
        this.prefs.music = "phonk";
        this.applyMusic();
      } else this.audio.music.next();
      savePrefs(this.prefs);
    });
    $("bMenu").addEventListener("click", () => this.togglePanel());
    window.addEventListener("resize", () => this.applyPrefs());
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) this.audio.suspend();
      else this.audio.resume();
    });
    if (!isTouch) $("touch").classList.add("hidden");
    // фуллскрин в окне Claude и на iPhone недоступен — кнопку не показываем
    if (!document.fullscreenEnabled) $("bFull").classList.add("hidden");
    $("bRotate").addEventListener("click", () => $("rotate").classList.add("dismissed"));
  }

  private fullscreen(): void {
    const el = document.documentElement as HTMLElement & { webkitRequestFullscreen?: () => void };
    try {
      if (document.fullscreenElement) void document.exitFullscreen();
      else if (el.requestFullscreen) {
        el.requestFullscreen({ navigationUI: "hide" }).then(() => {
          const o = screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> };
          o.lock?.("landscape").catch(() => undefined);
        }).catch(() => undefined);
      } else el.webkitRequestFullscreen?.();
    } catch {
      /* iOS Safari без fullscreen API — играем как есть */
    }
  }

  togglePanel(): void {
    const p = $("panel");
    if (!p.classList.contains("hidden")) {
      p.classList.add("hidden");
      return;
    }
    this.renderPanel();
    p.classList.remove("hidden");
  }

  private renderPanel(): void {
    const p = $("panel");
    const pr = this.prefs;
    const group = <T extends string | number | boolean>(title: string, items: { v: T; label: string }[], cur: T, set: (v: T) => void, note?: string) => {
      const h = document.createElement("h3");
      h.textContent = title;
      const box = document.createElement("div");
      box.className = "opts";
      for (const it of items) {
        const b = document.createElement("button");
        b.textContent = it.label;
        if (it.v === cur) b.className = "sel";
        b.addEventListener("click", () => {
          set(it.v);
          this.renderPanel();
        });
        box.append(b);
      }
      p.append(h, box);
      if (note) {
        const n = document.createElement("div");
        n.className = "note";
        n.textContent = note;
        p.append(n);
      }
    };
    p.replaceChildren();
    {
      const n = document.createElement("div");
      n.className = "note pvhint";
      n.textContent = "⟲ Тяни пальцем по машине слева — крутить. Камера сама встаёт к тому, что меняешь.";
      p.append(n);
    }
    const restart = () => {
      this.applyPrefs();
      this.start();
    };
    group("Машина", PRESETS.map((x) => ({ v: x.id, label: presetLabel(x) })), pr.preset, (v) => { pr.preset = v; this.view(0.7); restart(); });
    const kitItems = [{ v: "" as Atelier | "", label: "Как в сетапе" }, ...ATELIERS.map((a) => ({ v: a.id as Atelier | "", label: a.id === "stock" ? "Завод" : a.name }))];
    const same = pr.kitF === pr.kitR && pr.kitR === pr.kitS ? pr.kitF : ("mix" as const);
    group("Обвес (весь)", kitItems, same as Atelier | "", (v) => { pr.kitF = pr.kitR = pr.kitS = v; this.view(0.7); restart(); },
      "Ателье: Kaze Works — тайм-аттак, Nordkante — OEM+, Oni Bōsō — босодзоку, Урал-Гараж — двор, Westcoast — Формула-дрифт.");
    group("Передний бампер", kitItems, pr.kitF, (v) => { pr.kitF = v; this.view(0.55); restart(); });
    group("Задний бампер", kitItems, pr.kitR, (v) => { pr.kitR = v; this.view(Math.PI - 0.6); restart(); });
    group("Пороги", kitItems, pr.kitS, (v) => { pr.kitS = v; this.view(Math.PI / 2); restart(); });
    group("Морда и фонари", [{ v: -1 as Prefs["face"], label: "Как в сетапе" }, { v: 0 as Prefs["face"], label: "Дорест" }, { v: 1 as Prefs["face"], label: "Рестайл" }, { v: 2 as Prefs["face"], label: "Экспорт" }], pr.face, (v) => { pr.face = v; this.view(0.35); restart(); });
    {
      const b = document.createElement("button");
      b.textContent = "🎲 Случайная вариация";
      b.className = "wide";
      b.addEventListener("click", () => {
        const pick = () => ATELIERS[Math.floor(Math.random() * ATELIERS.length)].id;
        pr.kitF = pick();
        pr.kitR = Math.random() < 0.6 ? pr.kitF : pick();
        pr.kitS = Math.random() < 0.6 ? pr.kitF : pick();
        pr.face = Math.floor(Math.random() * 3) as Prefs["face"];
        restart();
        this.renderPanel();
      });
      p.append(b);
    }
    group("Погода", WEATHERS.map((w) => ({ v: w.id, label: w.name })), pr.weather, (v) => { pr.weather = v; restart(); });
    group("Карта", MAPS.map((m) => ({ v: m.id as MapId, label: m.id === "random" ? `Случайная #${seedCode(pr.seed)}` : m.name })), pr.map, (v) => {
      if (v === "random" && pr.map === "random") pr.seed = randomSeed();
      if (v === "real") {
        void this.loadReal().then((ok) => {
          pr.map = ok ? "real" : pr.map;
          if (!ok) this.flash("Карта города не загрузилась");
          restart();
          this.renderPanel();
        });
        return;
      }
      pr.map = v;
      restart();
    }, "Повторное нажатие на «Случайная» — новый сид.");
    group("Руль", [{ v: "drag" as SteerMode, label: "Палец вбок" }, { v: "wheel" as SteerMode, label: "Руль на экране" }, { v: "tilt" as SteerMode, label: "Наклон" }, { v: "arrows" as SteerMode, label: "Стрелки ◀ ▶" }], pr.steer, (v) => {
      if (v === "tilt") return this.enableTilt();
      pr.steer = v;
      this.applyPrefs();
    }, "Палец вбок — самый быстрый. Руль на экране крутишь пальцем, отпустил — вернётся сам. Наклон — только если браузер даёт датчик (в окне Claude он закрыт). Стрелки ◀ ▶ — как в аркадах: держишь — руль идёт к упору, отпустил — возвращается.");
    if (pr.steer === "tilt") {
      const b = document.createElement("button");
      b.textContent = "Ноль наклона = как держу сейчас";
      b.style.marginTop = "6px";
      b.addEventListener("click", () => this.input.calibrateTilt());
      p.append(b);
    }
    group("Чувствительность руля", [0.7, 0.85, 1, 1.2, 1.4].map((v) => ({ v, label: `×${v}` })), pr.sens, (v) => { pr.sens = v; this.applyPrefs(); });
    group("Помощь контррулём", [{ v: 0, label: "Выкл (симулятор)" }, { v: 0.35, label: "Чуть-чуть" }, { v: 0.6, label: "Сильная" }], pr.assist, (v) => { pr.assist = v; this.applyPrefs(); });
    group("Газ", [{ v: false, label: "100% (кнопка)" }, { v: true, label: "Аналог по высоте пальца" }], pr.analogGas, (v) => { pr.analogGas = v; this.applyPrefs(); });
    group("Коробка", [{ v: false, label: "Автомат" }, { v: true, label: "Ручная ▲▼" }], pr.manual, (v) => { pr.manual = v; this.applyPrefs(); });
    group("Музыка", [{ v: "off" as Prefs["music"], label: "Выкл" }, ...GENRES.map((g) => ({ v: g.id as Prefs["music"], label: g.name }))], pr.music, (v) => { pr.music = v; this.applyMusic(); savePrefs(pr); }, this.audio.music.playing ? `Сейчас: ${this.audio.music.current}. Кнопка ♪ — следующий трек.` : "Кнопка ♪ сверху — следующий трек.");
    group("Громкость музыки", [0.25, 0.5, 0.75, 1].map((v) => ({ v, label: `${Math.round(v * 100)}%` })), pr.musicVol, (v) => { pr.musicVol = v; this.applyMusic(); savePrefs(pr); });
    group("Трафик", [0, 6, 14].map((v) => ({ v, label: v ? String(v) : "Нет" })), pr.traffic, (v) => { pr.traffic = v; restart(); });
    group("Графика", [{ v: "auto" as const, label: `Авто (${autoQuality()})` }, { v: "mobile" as const, label: "Телефон" }, { v: "medium" as const, label: "Средняя" }, { v: "high" as const, label: "Высокая" }], pr.gfx, (v) => {
      pr.gfx = v;
      this.world?.dispose();
      this.world = null;
      restart();
    }, "Разрешение подстраивается само под 50+ FPS.");
    const close = document.createElement("button");
    close.textContent = "Закрыть";
    close.style.marginTop = "14px";
    close.style.width = "100%";
    close.addEventListener("click", () => this.togglePanel());
    p.append(close);
  }

  applyMusic(): void {
    const p = this.prefs;
    this.audio.setMusicVolume(p.musicVol);
    if (p.music === "off") this.audio.music.stop();
    else if (!this.audio.music.playing || this.audio.music.genre !== p.music) this.audio.music.play(p.music);
  }

  /** Наклон: на iOS нужен запрос разрешения из нажатия; если данных нет — честно говорим и включаем экранный руль. */
  private enableTilt(): void {
    const D = (window as unknown as { DeviceOrientationEvent?: { requestPermission?: () => Promise<string> } }).DeviceOrientationEvent;
    const ask = D?.requestPermission ? D.requestPermission().catch(() => "denied") : Promise.resolve("granted");
    void ask.then((res) => {
      setTimeout(() => {
        this.tiltChecked = true;
        // решаем по факту: идут ли данные датчика (Chromium отвечает «prompt», хотя данные есть)
        if (res !== "denied" && this.input.tiltAlive) {
          this.prefs.steer = "tilt";
          this.input.calibrateTilt();
          this.flash("Наклон включён. Ноль — как держишь сейчас");
        } else {
          this.prefs.steer = "drag";
          this.flash("Датчик наклона закрыт этим окном/браузером — вернул руль пальцем");
        }
        this.applyPrefs();
        if (!$("panel").classList.contains("hidden")) this.renderPanel();
      }, 900);
    });
  }

  /** Угол камеры витрины (от носа машины) и куда его ведём. */
  private pvAngle = 0.7;
  private pvTarget = 0.7;

  /** Панель справа занимает часть экрана — сдвигаем машину в центр свободной левой части. */
  private panelShift(): number {
    const W = window.innerWidth;
    const pw = $("panel").getBoundingClientRect().width;
    if (W < 500 || pw > W * 0.8) return 0; // узкий экран: панель почти на весь — не двигаем
    return Math.min(0.3, (pw + 10) / W / 2);
  }

  /** Ракурс витрины под раздел меню. */
  private view(angle: number): void {
    // ближайший путь к новому углу с учётом текущего накрута
    this.pvTarget = this.pvAngle + wrapPi(angle - this.pvAngle);
  }

  private flash(text: string): void {
    const m = $("msg");
    m.textContent = text;
    this.lastMsg = performance.now();
  }

  // ---------- кадр ----------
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
    const s = this.session;
    if (s) {
      const menu = !$("panel").classList.contains("hidden");
      this.input.suspended = menu;
      document.body.classList.toggle("menu", menu);
      if (this.running && !menu) {
        s.preview = null;
        s.update(dt);
      } else {
        // меню открыто — мир стоит, камера витрины облетает машину (машина — в свободной части экрана слева)
        if (menu) {
          this.pvAngle += wrapPi(this.pvTarget - this.pvAngle) * (1 - Math.exp(-dt * 4));
          s.preview = { angle: this.pvAngle, shift: this.panelShift() };
        } else s.preview = null;
        s.update(0.0001);
        s.updatePreview(dt);
      }
      this.hudT += dt;
      if (this.hudT > 0.08) {
        this.hudT = 0;
        this.hud(s);
      }
    }
    this.renderer.render();
    requestAnimationFrame((tt) => this.loop(tt));
  }

  private hud(s: Session): void {
    const st = s.state;
    const kmh = Math.round(st.speed * 3.6);
    const ang = st.speed > 3 ? Math.round(Math.abs(st.slipDeg)) : 0;
    $("spd").textContent = String(kmh);
    $("ang").textContent = String(ang);
    $("gear").textContent = st.gear === -1 ? "R" : st.gear === 0 ? "N" : String(st.gear);
    const redline = s.params.redline;
    $("rpm").style.width = `${Math.min(100, (st.rpm / redline) * 100)}%`;
    $("rpmN").textContent = `${Math.round(st.rpm)} об/м${st.boost > 0.05 ? ` · ${st.boost.toFixed(2)} бар` : ""}`;
    const latG = Math.abs(st.ay) / 9.81;
    const inp = this.input.steerOut;
    const surf = s.surfaceName !== "Асфальт" ? ` · ${s.surfaceName}` : "";
    $("tele").textContent = `${latG.toFixed(2)} G · руль ${Math.round(inp * 100)}% · зад ${Math.round(Math.max(st.smokeL, st.smokeR) * 100)}% · перед ${Math.round(Math.min(1, st.frontSlip) * 100)}%${surf} · ${this.fps} FPS ${Math.round(this.renderer.drs.scale * 100)}%`;
    const sc = s.score;
    const sEl = $("score");
    sEl.textContent = sc.combo > 0
      ? `+${Math.round(sc.combo).toLocaleString("ru-RU")} ×${sc.mult.toFixed(1)} · ${Math.round(sc.comboDist)} м${sc.proxHot ? " · 🧱" : ""}  ·  ${Math.round(sc.total).toLocaleString("ru-RU")}`
      : `${Math.round(sc.total).toLocaleString("ru-RU")} очков${sc.bestDist > 0 ? ` · рекорд ${Math.round(sc.bestDist)} м` : ""}`;
    sEl.classList.toggle("hot", sc.combo > 0);
    sEl.classList.toggle("wall", sc.proxHot);
    sEl.dataset.mult = String(sc.multStep);
    const last = s.messages[s.messages.length - 1];
    if (last && s.time - last.t < 1.6) {
      $("msg").textContent = last.text;
      this.lastMsg = performance.now();
    } else if (performance.now() - this.lastMsg > 1800) $("msg").textContent = "";
    if (this.input.touchUsed && kmh > 20) $("hint").style.opacity = "0";
  }
}

function wrapPi(a: number): number {
  return a - Math.round(a / (Math.PI * 2)) * Math.PI * 2;
}

function boot(): void {
  const c = document.createElement("canvas");
  if (!c.getContext("webgl2")) {
    $("bootSub").textContent = "WebGL2 недоступен в этом браузере — открой в свежем Chrome/Safari.";
    return;
  }
  try {
    const td = new TestDrive();
    (window as unknown as { td: TestDrive }).td = td;
  } catch (e) {
    $("bootSub").textContent = `Не удалось запустить: ${(e as Error).message}`;
  }
}

boot();
