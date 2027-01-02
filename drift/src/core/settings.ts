export type Action =
  | "steerLeft" | "steerRight" | "throttle" | "brake" | "handbrake" | "clutch"
  | "shiftUp" | "shiftDown" | "reset" | "camera" | "pause" | "interact";

export const ACTION_NAMES: Record<Action, string> = {
  steerLeft: "Руль влево", steerRight: "Руль вправо", throttle: "Газ", brake: "Тормоз / задний ход",
  handbrake: "Ручник", clutch: "Сцепление", shiftUp: "Передача вверх", shiftDown: "Передача вниз",
  reset: "Вернуть на трассу", camera: "Камера", pause: "Пауза", interact: "Обыскать / действие",
};

/** Привязка геймпада: кнопка или полуось (dir = +1/−1). full=true для педалей с диапазоном −1..1. */
export type PadBind =
  | { t: "btn"; i: number }
  | { t: "axis"; i: number; dir: 1 | -1; full?: boolean };

export interface Bindings {
  keys: Record<Action, string[]>;
  pad: Record<Action, PadBind[]>;
}

/** Действия за рулём: одна клавиша/кнопка не может управлять двумя из них сразу (газ+тормоз на одной клавише и т.п.). */
export const DRIVE_ACTIONS: readonly Action[] = ["steerLeft", "steerRight", "throttle", "brake", "handbrake", "clutch", "shiftUp", "shiftDown"];

const samePad = (a: PadBind, b: PadBind): boolean =>
  a.t === b.t && a.i === b.i && (a.t === "btn" || (b.t === "axis" && a.dir === b.dir));

/** Другие действия, на которых уже висит эта клавиша (`key`) или кнопка/ось геймпада (`pad`). */
export function bindingConflicts(binds: Bindings, action: Action, b: { key?: string; pad?: PadBind }): Action[] {
  const out: Action[] = [];
  for (const other of Object.keys(binds.keys) as Action[]) {
    if (other === action) continue;
    if (b.key && binds.keys[other]?.includes(b.key)) out.push(other);
    else if (b.pad && binds.pad[other]?.some((x) => samePad(x, b.pad!))) out.push(other);
  }
  return out;
}

/** Назначение запрещено, если и это действие, и занятое — оба «за рулём». Остальные пересечения — только предупреждение. */
export function blockingConflicts(binds: Bindings, action: Action, b: { key?: string; pad?: PadBind }): Action[] {
  if (!DRIVE_ACTIONS.includes(action)) return [];
  return bindingConflicts(binds, action, b).filter((x) => DRIVE_ACTIONS.includes(x));
}

export const DEFAULT_BINDINGS: Bindings = {
  keys: {
    steerLeft: ["KeyA", "ArrowLeft"], steerRight: ["KeyD", "ArrowRight"],
    throttle: ["KeyW", "ArrowUp"], brake: ["KeyS", "ArrowDown"], handbrake: ["Space"],
    clutch: ["KeyC"], shiftUp: ["KeyE", "ShiftLeft"], shiftDown: ["KeyQ", "ControlLeft"],
    reset: ["KeyR"], camera: ["KeyV"], pause: ["Escape", "KeyP"], interact: ["KeyF"],
  },
  pad: {
    steerLeft: [{ t: "axis", i: 0, dir: -1 }, { t: "btn", i: 14 }],
    steerRight: [{ t: "axis", i: 0, dir: 1 }, { t: "btn", i: 15 }],
    throttle: [{ t: "btn", i: 7 }], brake: [{ t: "btn", i: 6 }],
    handbrake: [{ t: "btn", i: 0 }], clutch: [{ t: "btn", i: 2 }],
    shiftUp: [{ t: "btn", i: 5 }], shiftDown: [{ t: "btn", i: 4 }],
    reset: [{ t: "btn", i: 8 }], camera: [{ t: "btn", i: 11 }], pause: [{ t: "btn", i: 9 }], interact: [{ t: "btn", i: 3 }],
  },
};

export interface Settings {
  quality: "mobile" | "low" | "medium" | "high" | "ultra";
  resolution: "native" | "1080" | "1440" | "2160";
  bloom: boolean;
  shadows: boolean;
  particles: number;
  fov: number;
  units: "kmh" | "mph";
  autoGearbox: boolean;
  countersteer: number;
  stability: number;
  masterVol: number;
  engineVol: number;
  vibration: boolean;
  deadzone: number;
  steerSens: number;
  steerLinearity: number;
  uiScale: number;
  colorblind: boolean;
  glyphs: "auto" | "xbox" | "ps";
  bindings: Bindings;
}

export const DEFAULT_SETTINGS: Settings = {
  quality: "high", resolution: "native", bloom: true, shadows: true, particles: 1, fov: 62,
  units: "kmh", autoGearbox: true, countersteer: 0.55, stability: 0.15, masterVol: 0.7, engineVol: 0.8,
  vibration: true, deadzone: 0.08, steerSens: 1, steerLinearity: 1.3, uiScale: 1, colorblind: false,
  glyphs: "auto", bindings: DEFAULT_BINDINGS,
};

/**
 * Пресет качества: бюджеты рендера. Значения подобраны так, чтобы
 * mobile ≈ 4–6 мс GPU на среднем телефоне 2024 г., ultra — 4K на RTX 4070-классе.
 * Подробности и измерения — docs/RENDERING.md.
 */
export interface QualityPreset {
  shadowMap: number;
  bloom: boolean;
  particles: number;
  maxPixelRatio: number;
  /** MSAA-сэмплы основного HDR-буфера (0 — выкл). */
  msaa: number;
  /** Пост-сглаживание поверх тонмаппинга. */
  aa: "none" | "fxaa" | "smaa";
  /** Ambient occlusion (GTAO в половинном разрешении). */
  ao: boolean;
  /** Радиус области теней вокруг машины, м (стабилизированная ортокамера). */
  shadowDistance: number;
  /** Мягкость PCF-теней в текселях. */
  shadowRadius: number;
  /** Масштаб планарного отражения мокрой дороги (0 — только env-map). */
  reflection: number;
  /** Мягкие частицы по глубине сцены (иначе — только аналитическое затухание у земли). */
  softParticles: boolean;
  /** Сколько настоящих PointLight-фонарей двигать за машиной. */
  lampLights: number;
  /** Объёмные конусы света фонарей в дождь/туман. */
  lightShafts: boolean;
  /** Динамическое разрешение: границы масштаба рендера. */
  drsMin: number;
  drsMax: number;
  anisotropy: number;
}

export const QUALITY_PRESETS: Record<Settings["quality"], QualityPreset> = {
  mobile: { shadowMap: 1024, bloom: false, particles: 0.35, maxPixelRatio: 1.5, msaa: 4, aa: "none", ao: false, shadowDistance: 34, shadowRadius: 1.5, reflection: 0, softParticles: false, lampLights: 2, lightShafts: false, drsMin: 0.6, drsMax: 1, anisotropy: 2 },
  low: { shadowMap: 1024, bloom: false, particles: 0.4, maxPixelRatio: 1, msaa: 0, aa: "fxaa", ao: false, shadowDistance: 40, shadowRadius: 1.5, reflection: 0, softParticles: false, lampLights: 4, lightShafts: false, drsMin: 0.6, drsMax: 1, anisotropy: 4 },
  medium: { shadowMap: 2048, bloom: false, particles: 0.7, maxPixelRatio: 1.5, msaa: 0, aa: "smaa", ao: false, shadowDistance: 50, shadowRadius: 2, reflection: 0.25, softParticles: true, lampLights: 6, lightShafts: false, drsMin: 0.65, drsMax: 1, anisotropy: 8 },
  high: { shadowMap: 2048, bloom: true, particles: 1, maxPixelRatio: 2, msaa: 4, aa: "smaa", ao: true, shadowDistance: 60, shadowRadius: 2.5, reflection: 0.35, softParticles: true, lampLights: 8, lightShafts: true, drsMin: 0.7, drsMax: 1, anisotropy: 8 },
  ultra: { shadowMap: 4096, bloom: true, particles: 1.3, maxPixelRatio: 3, msaa: 4, aa: "smaa", ao: true, shadowDistance: 80, shadowRadius: 3, reflection: 0.5, softParticles: true, lampLights: 8, lightShafts: true, drsMin: 0.75, drsMax: 1, anisotropy: 16 },
};

/** Что известно об устройстве (для тестов можно передать вручную). */
export interface DeviceInfo {
  touch: boolean;
  /** navigator.deviceMemory, ГБ (Chrome/Android; в Safari нет). */
  memory?: number;
  cores?: number;
  /** UNMASKED_RENDERER_WEBGL, например "ANGLE (NVIDIA, NVIDIA GeForce RTX 4070 ...)" или "Apple GPU". */
  gpu?: string;
  /** Физические пиксели экрана (ширина × высота × dpr²). */
  screenPixels?: number;
}

/** Снимает DeviceInfo в браузере. Вне браузера — «десктоп без данных». */
export function detectDevice(): DeviceInfo {
  if (typeof navigator === "undefined") return { touch: false };
  const nav = navigator as Navigator & { deviceMemory?: number };
  // Тач-ноутбук с мышью — не телефон: считаем «тач» только если основной указатель грубый.
  const mm = (q: string) => typeof matchMedia !== "undefined" && matchMedia(q).matches;
  const touch = mm("(pointer: coarse)") || ((nav.maxTouchPoints ?? 0) > 1 && !mm("(any-pointer: fine)"));
  let gpu: string | undefined;
  try {
    const c = document.createElement("canvas");
    const gl = c.getContext("webgl2") ?? c.getContext("webgl");
    if (gl) {
      const ext = gl.getExtension("WEBGL_debug_renderer_info");
      gpu = String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    }
  } catch {
    /* нет WebGL — решит boot() */
  }
  const dpr = typeof devicePixelRatio === "number" ? devicePixelRatio : 1;
  const screenPixels = typeof screen !== "undefined" ? screen.width * screen.height * dpr * dpr : undefined;
  return { touch, memory: nav.deviceMemory, cores: nav.hardwareConcurrency, gpu, screenPixels };
}

/**
 * Подбирает пресет под устройство: тач/мобильный GPU → mobile; встройка или мало памяти → low/medium;
 * дискретка → high, топовые дискретки → ultra. Программные рендеры (SwiftShader/llvmpipe) → low.
 */
export function autoQuality(info: DeviceInfo = detectDevice()): Settings["quality"] {
  const gpu = (info.gpu ?? "").toLowerCase();
  if (/swiftshader|llvmpipe|softpipe|software|basic render/.test(gpu)) return "low";
  const mobileGpu = /adreno|mali|powervr|immortalis|xclipse|tegra|videocore/.test(gpu);
  if (info.touch || mobileGpu) {
    // iPhone/iPad отдают просто «Apple GPU» — их ловим по тачу. Батарея и нагрев важнее — mobile.
    return "mobile";
  }
  const mem = info.memory ?? 8;
  const integrated = /intel|uhd|iris|radeon\(tm\) graphics|radeon graphics|vega \d+ graphics|apple m1(?! (pro|max|ultra))|^apple gpu$/.test(gpu);
  if (mem <= 2) return "low";
  if (integrated || mem <= 4) return "medium";
  if (/rtx ?(4080|4090|5070|5080|5090)|rx ?(7900|9070)|apple m\d (max|ultra)/.test(gpu)) return "ultra";
  return "high";
}
