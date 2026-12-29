/**
 * Синтез мотора из импульсов сгорания: чистые хелперы (порядок работы цилиндров, тайминги),
 * исходник AudioWorklet-процессора строкой и загрузчик через Blob/data URL.
 * Ничего не трогает window при импорте — хелперы тестируются в node.
 */

import workletSource from "./audioWorkletProcessor.ts?raw";
import workletAssetUrl from "./audioWorkletProcessor.ts?worker&url";

export type EngineLayout = "inline" | "boxer" | "v" | "rotary";

export interface FiringPulse {
  /** Угол коленвала (эксцентрика у ротора) в градусах внутри рабочего цикла. */
  angle: number;
  /** Относительная сила импульса (неравномерность цилиндров/банков). */
  amp: number;
  /** Банк/сторона выпуска: 0 или 1 (у V и оппозитов два коллектора). */
  bank: 0 | 1;
  /** Номер цилиндра/ротора (1..n) — для отладки и тестов. */
  cyl: number;
}

export interface FiringPattern {
  layout: EngineLayout;
  cylinders: number;
  /** 720° для четырёхтакта, 360° для ротора (каждая секция работает раз за оборот эксцентрика). */
  cycleDeg: number;
  pulses: FiringPulse[];
  banks: 1 | 2;
  /** Длительность импульса относительно интервала между вспышками (меньше — острее, «жужжит»). */
  sharp: number;
  /** Доля шума сгорания в импульсе. */
  noise: number;
  /** Неровность холостых (ротор «брап-брап», оппозит «бу-бу»). */
  lope: number;
}

/** Определяет компоновку по описанию мотора из CarSpec.engine ("2.5 I6", "4.4 V8", "2.4 B4", "1.3 ротор"...). */
export function detectLayout(cylinders: number, rotary: boolean, engineName = ""): EngineLayout {
  if (rotary || /ротор|rotary|wankel/i.test(engineName)) return "rotary";
  if (/\bB\d|boxer|оппозит|flat/i.test(engineName)) return "boxer";
  if (/\bV\d|\bW\d/i.test(engineName)) return "v";
  if (/\bI\d|\bL\d|inline|рядн/i.test(engineName)) return "inline";
  return cylinders >= 8 ? "v" : "inline";
}

const ORDERS: Record<string, number[]> = {
  "inline-3": [1, 3, 2],
  "inline-4": [1, 3, 4, 2],
  "inline-5": [1, 2, 4, 5, 3],
  "inline-6": [1, 5, 3, 6, 2, 4],
  "boxer-4": [1, 3, 2, 4],
  "boxer-6": [1, 6, 2, 4, 3, 5],
  "v-6": [1, 2, 3, 4, 5, 6],
  // cross-plane V8 (GM/BMW-нумерация: нечётные — левый банк)
  "v-8": [1, 8, 4, 3, 6, 5, 7, 2],
  "v-10": [1, 6, 5, 10, 2, 7, 3, 8, 4, 9],
  "v-12": [1, 7, 5, 11, 3, 9, 6, 12, 2, 8, 4, 10],
};

/**
 * Порядок работы и углы вспышек. Ровные моторы (I6, V12) дают ровный «вой»,
 * cross-plane V8 — неровные импульсы в каждом банке (бубнёж), оппозит с разнодлинным
 * выпуском — сдвинутые приходы импульсов в коллектор (рокот), ротор — острые частые импульсы.
 */
export function firingPattern(cylinders: number, rotary: boolean, engineName = ""): FiringPattern {
  const layout = detectLayout(cylinders, rotary, engineName);
  const n = Math.max(1, Math.round(cylinders));
  if (layout === "rotary") {
    const pulses: FiringPulse[] = [];
    for (let i = 0; i < n; i++) pulses.push({ angle: (i * 360) / n, amp: i % 2 ? 0.93 : 1, bank: 0, cyl: i + 1 });
    return { layout, cylinders: n, cycleDeg: 360, pulses, banks: 1, sharp: 0.17, noise: 0.5, lope: 0.32 };
  }
  const order = ORDERS[`${layout}-${n}`] ?? Array.from({ length: n }, (_, i) => i + 1);
  const step = 720 / n;
  const pulses: FiringPulse[] = order.map((cyl, i) => {
    let angle = i * step;
    let bank: 0 | 1 = 0;
    let amp = 1;
    if (layout === "v") {
      bank = n === 8 ? (cyl % 2 ? 0 : 1) : (i % 2 as 0 | 1);
      amp = bank ? (n === 8 ? 0.8 : 0.92) : 1;
    } else if (layout === "boxer") {
      bank = n === 4 ? (cyl % 2 ? 0 : 1) : cyl <= n / 2 ? 0 : 1;
      // разнодлинный выпуск EJ: импульсы правой стороны приходят в коллектор позже — «бу-бу»
      if (n === 4 && bank === 1) angle += 30;
      if (n === 6 && bank === 1) angle += 6;
      amp = bank ? 0.95 : 1;
    } else {
      // лёгкий разброс цилиндров: живой рядный мотор, а не генератор
      amp = 1 - 0.025 * ((cyl * 7) % 3);
    }
    return { angle, amp, bank, cyl };
  });
  const banks: 1 | 2 = layout === "v" || layout === "boxer" ? 2 : 1;
  const ch: Record<Exclude<EngineLayout, "rotary">, [number, number, number]> = {
    inline: [n >= 6 ? 0.26 : 0.3, n >= 6 ? 0.14 : 0.2, n >= 6 ? 0.03 : 0.06],
    boxer: [0.32, 0.22, 0.1],
    v: [n >= 10 ? 0.24 : 0.34, n >= 10 ? 0.12 : 0.2, n >= 10 ? 0.03 : 0.12],
  };
  const [sharp, noise, lope] = ch[layout];
  return { layout, cylinders: n, cycleDeg: 720, pulses: pulses.sort((a, b) => a.angle - b.angle), banks, sharp, noise, lope };
}

/** Средняя частота вспышек, Гц (для I4 при 6000 об/мин — 200 Гц). */
export function firingFrequency(p: FiringPattern, rpm: number): number {
  return (rpm / 60) * (360 / p.cycleDeg) * p.pulses.length;
}

/** Частота рабочего цикла, Гц: основной тон для PeriodicWave-фоллбэка. */
export function cycleFrequency(p: FiringPattern, rpm: number): number {
  return (rpm / 60) * (360 / p.cycleDeg);
}

/** Моменты вспышек (с) на постоянных оборотах в окне [0, duration). */
export function pulseTimes(p: FiringPattern, rpm: number, duration: number): { t: number; cyl: number; bank: 0 | 1 }[] {
  const degPerSec = 6 * rpm;
  const out: { t: number; cyl: number; bank: 0 | 1 }[] = [];
  if (degPerSec <= 0) return out;
  for (let k = 0; ; k++) {
    const base = k * p.cycleDeg;
    if (base / degPerSec >= duration) break;
    for (const pu of p.pulses) {
      const t = (base + pu.angle) / degPerSec;
      if (t < duration) out.push({ t, cyl: pu.cyl, bank: pu.bank });
    }
  }
  return out.sort((a, b) => a.t - b.t);
}

/**
 * Гармоники цикла для createPeriodicWave (фоллбэк без AudioWorklet): спектр поезда импульсов
 * с экспоненциальным спадом. real/imag в формате WebAudio (индекс 0 — DC = 0).
 */
export function harmonicSpectrum(p: FiringPattern, harmonics = 96): { real: Float32Array; imag: Float32Array } {
  const real = new Float32Array(harmonics + 1);
  const imag = new Float32Array(harmonics + 1);
  const tau = p.sharp / p.pulses.length; // ширина импульса в долях цикла
  for (let k = 1; k <= harmonics; k++) {
    let re = 0;
    let im = 0;
    // H(k) = 1 / (1 + j·2πkτ) — спектр экспоненциального импульса
    const w = 2 * Math.PI * k * tau;
    const hr = 1 / (1 + w * w);
    const hi = -w / (1 + w * w);
    for (const pu of p.pulses) {
      const ph = (-2 * Math.PI * k * pu.angle) / p.cycleDeg;
      const cr = Math.cos(ph) * pu.amp;
      const ci = Math.sin(ph) * pu.amp;
      re += cr * hr - ci * hi;
      im += cr * hi + ci * hr;
    }
    real[k] = re;
    imag[k] = -im;
  }
  return { real, imag };
}

/** Параметры выпускной системы, которые уходят в ворклет. */
export interface ExhaustVoice {
  /** Задержка гребенчатого фильтра (длина трубы), мс. */
  combMs: number;
  /** Обратная связь отражения от открытого конца (0..0.8). */
  combG: number;
  /** Демпфирование отражения (0..1, больше — ярче). */
  damp: number;
  /** Перегруз/«рашпиль» (асимметричный клиппер). */
  drive: number;
  /** Шум сгорания поверх импульсов. */
  rasp: number;
  /** Сила прострелов на сбросе (0 — нет). */
  pops: number;
}

export const WORKLET_NAME = "ss-engine";

/** Исходник AudioWorkletProcessor строкой — для Blob/data URL. */
export const ENGINE_WORKLET_SRC: string = workletSource;

/** Готовит сообщение конфигурации для ворклета. */
export function workletConfig(p: FiringPattern, ex: ExhaustVoice, redline: number, idle: number) {
  return {
    type: "config" as const,
    cycleDeg: p.cycleDeg, sharp: p.sharp, noise: p.noise, lope: p.lope, banks: p.banks, redline, idle,
    pulses: p.pulses.map((q) => ({ angle: q.angle, amp: q.amp, bank: q.bank })),
    ex,
  };
}

/**
 * Регистрирует процессор: ассет сборки → Blob URL → data: URL.
 * Бросает исключение, если все пути закрыты — вызывающий остаётся на фоллбэке.
 */
export async function loadEngineWorklet(ctx: BaseAudioContext): Promise<void> {
  const wl = (ctx as BaseAudioContext & { audioWorklet?: AudioWorklet }).audioWorklet;
  if (!wl || typeof AudioWorkletNode === "undefined") throw new Error("AudioWorklet unsupported");
  const errors: unknown[] = [];
  // 1) собственный файл сборки (same-origin) — работает и в песочнице артефакта, и на обычном хостинге
  if (workletAssetUrl) {
    try {
      await wl.addModule(workletAssetUrl);
      return;
    } catch (e) {
      errors.push(e);
    }
  }
  // 2) Blob URL из строки, 3) data: URL
  if (typeof Blob !== "undefined" && typeof URL !== "undefined" && URL.createObjectURL) {
    const url = URL.createObjectURL(new Blob([ENGINE_WORKLET_SRC], { type: "application/javascript" }));
    try {
      await wl.addModule(url);
      return;
    } catch (e) {
      errors.push(e);
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  try {
    await wl.addModule("data:application/javascript;charset=utf-8," + encodeURIComponent(ENGINE_WORKLET_SRC));
    return;
  } catch (e) {
    errors.push(e);
  }
  throw new Error("AudioWorklet load failed: " + errors.map(String).join("; "));
}
