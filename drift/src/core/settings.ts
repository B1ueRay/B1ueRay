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
  quality: "low" | "medium" | "high" | "ultra";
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

export const QUALITY_PRESETS: Record<Settings["quality"], { shadowMap: number; bloom: boolean; particles: number; maxPixelRatio: number }> = {
  low: { shadowMap: 1024, bloom: false, particles: 0.4, maxPixelRatio: 1 },
  medium: { shadowMap: 2048, bloom: false, particles: 0.7, maxPixelRatio: 1.5 },
  high: { shadowMap: 2048, bloom: true, particles: 1, maxPixelRatio: 2 },
  ultra: { shadowMap: 4096, bloom: true, particles: 1.3, maxPixelRatio: 3 },
};
