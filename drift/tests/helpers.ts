/**
 * Общие помощники для unit-тестов (не тест-файл: vitest берёт только *.test.ts).
 */
import { CARS, carById } from "../src/data/cars";
import { PARTS, STOCK_BUILD, STOCK_TUNE, TUNE_SLIDERS, optionsFor, type Build, type BuildKey, type Tune } from "../src/data/parts";
import { weatherById, type WeatherId } from "../src/data/world";
import { deriveParams, type VehicleParams } from "../src/core/tuning";
import { createState, step, PHYS_DT, type Assists, type CarState, type DriveInput } from "../src/core/physics";
import { mulberry32, proBuild } from "../src/core/game";

export const NO_ASSISTS: Assists = { countersteer: 0, stability: 0, autoGearbox: true };
export const IDLE: DriveInput = { steer: 0, throttle: 0, brake: 0, handbrake: 0, clutch: 0 };

/** Максимальная сборка: всё самое злое из каталога деталей. */
export const MAX_BUILD: Build = {
  engine: 3, turbo: 2, ecu: 1, intake: 1, intercooler: 1, exhaust: "popcorn", diff: "welded", clutch: "twin", handbrake: "hydro",
  angleKit: "pro", suspension: "pro", widebody: 1, wing: "gt", bumperF: "oni", bumperR: "oni", skirts: "oni", face: 2, weight: 2, wheels: "xwide", tireF: "slick", tireR: "drift",
};

/** Минимальные и максимальные значения всех ползунков тонкой настройки. */
export const TUNE_MIN: Tune = Object.fromEntries(TUNE_SLIDERS.map((s) => [s.key, s.min])) as unknown as Tune;
export const TUNE_MAX: Tune = Object.fromEntries(TUNE_SLIDERS.map((s) => [s.key, s.max])) as unknown as Tune;

/**
 * Набор сборок для перебора «каждая машина × сборка»: сток, макс, подписанная (pro) и сток с заменой
 * ровно одной детали на каждую из вариаций каталога. Полный декартов перебор — миллионы сочетаний,
 * а «одна деталь за раз + крайние сборки» ловит те же NaN за секунды.
 */
export function buildMatrix(carId: string): { name: string; build: Build }[] {
  const out: { name: string; build: Build }[] = [
    { name: "stock", build: { ...STOCK_BUILD } },
    { name: "max", build: { ...MAX_BUILD } },
    { name: "pro", build: proBuild(carById(carId)) },
  ];
  for (const slot of Object.keys(STOCK_BUILD) as BuildKey[]) {
    for (const o of optionsFor(slot)) {
      if (o.value === STOCK_BUILD[slot]) continue;
      out.push({ name: `${slot}=${String(o.value)}`, build: { ...STOCK_BUILD, [slot]: o.value } as Build });
    }
  }
  return out;
}

export const ALL_CAR_IDS = CARS.map((c) => c.id);
export const ALL_PARTS = PARTS;

export function params(carId: string, build: Build = STOCK_BUILD, tune: Tune = STOCK_TUNE, weather: WeatherId = "clear"): VehicleParams {
  return deriveParams(carById(carId), build, tune, weatherById(weather));
}

export const STATE_NUMERIC_KEYS: (keyof CarState)[] = [
  "x", "z", "yaw", "vx", "vz", "r", "delta", "engineW", "wL", "wR", "boost", "ax", "ay", "speed", "slipDeg", "rpm", "smokeL", "smokeR", "frontSlip",
];

/** Первое нечисловое/бесконечное поле состояния или null. */
export function badField(s: CarState): string | null {
  for (const k of STATE_NUMERIC_KEYS) if (!Number.isFinite(s[k] as number)) return `${String(k)}=${String(s[k])}`;
  return null;
}

/** Детерминированная «злая» лента ввода: резкие смены руля, ручник, газ-тормоз, сцепление. */
export function chaosTape(seed: number, steps: number): DriveInput[] {
  const r = mulberry32(seed);
  const tape: DriveInput[] = [];
  let cur: DriveInput = { ...IDLE, throttle: 1 };
  for (let i = 0; i < steps; i++) {
    if (r() < 0.08) {
      const pick = r();
      cur = {
        steer: r() < 0.5 ? (r() < 0.5 ? -1 : 1) : r() * 2 - 1,
        throttle: pick < 0.7 ? 1 : r(),
        brake: pick > 0.85 ? 1 : 0,
        handbrake: r() < 0.25 ? 1 : 0,
        clutch: r() < 0.1 ? 1 : 0,
      };
    }
    // иногда — руль «пила» каждый кадр (ввод с дребезгом)
    tape.push(i % 97 < 6 ? { ...cur, steer: i % 2 ? 1 : -1 } : cur);
  }
  return tape;
}

export function runTape(p: VehicleParams, tape: DriveInput[], as: Assists = NO_ASSISTS, dt = PHYS_DT, s: CarState = createState(0, 0, 0, p)): { s: CarState; bad: string | null; at: number } {
  for (let i = 0; i < tape.length; i++) {
    step(p, s, tape[i], dt, as);
    const b = badField(s);
    if (b) return { s, bad: b, at: i };
  }
  return { s, bad: null, at: -1 };
}

/** Хеш состояния машины для сравнения реплеев. */
export function stateHash(s: CarState): string {
  return JSON.stringify(s);
}

/** localStorage в памяти (для loadSave/storeSave). */
export function memoryStorage(init: Record<string, string> = {}): Storage & { data: Map<string, string> } {
  const data = new Map(Object.entries(init));
  return {
    data,
    get length() { return data.size; },
    clear: () => data.clear(),
    getItem: (k: string) => (data.has(k) ? data.get(k)! : null),
    key: (i: number) => [...data.keys()][i] ?? null,
    removeItem: (k: string) => void data.delete(k),
    setItem: (k: string, v: string) => void data.set(k, String(v)),
  };
}
