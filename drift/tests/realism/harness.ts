/**
 * REALISM harness — headless «испытательный полигон» для физики (не тест-файл: vitest берёт только *.test.ts).
 *
 * Гоняет настоящий `step()` из src/core/physics.ts скриптованными «водителями» и меряет то же, что
 * меряют журналы (Car and Driver / Auto Motor und Sport / За рулём): 0–100, максималку, 100–0,
 * скидпад R40, удержание дрифта и вход ручником. Результаты сравниваются с tests/realism/reference.ts.
 *
 * Система координат физики: вперёд при yaw = 0 — +z; локальная +x — боковая; delta > 0 поворачивает
 * к +x; steer = +1 → delta = −maxLock.
 */
import { carById } from "../../src/data/cars";
import { STOCK_BUILD, STOCK_TUNE, type Build, type Tune } from "../../src/data/parts";
import { weatherById } from "../../src/data/world";
import { deriveParams, type VehicleParams } from "../../src/core/tuning";
import { createState, step, PHYS_DT, type Assists, type CarState, type DriveInput } from "../../src/core/physics";

export const DT = PHYS_DT;
const G = 9.81;
const IDLE: DriveInput = { steer: 0, throttle: 0, brake: 0, handbrake: 0, clutch: 0 };
const AUTO: Assists = { countersteer: 0, stability: 0, autoGearbox: true };
const MANUAL: Assists = { countersteer: 0, stability: 0, autoGearbox: false };

/** «Низовой» дрифт-сетап: сток-мотор и шины, сварка, угол-кит street, гидроручник, спорт-сцепление. */
export const GRASSROOTS_BUILD: Build = { ...STOCK_BUILD, diff: "welded", angleKit: "street", handbrake: "hydro", clutch: "sport" };

export function benchParams(carId: string, build: Build = STOCK_BUILD, tune: Tune = STOCK_TUNE): VehicleParams {
  return deriveParams(carById(carId), build, tune, weatherById("clear"));
}

export const fwdOf = (s: CarState): number => s.vx * Math.sin(s.yaw) + s.vz * Math.cos(s.yaw);
export const latOf = (s: CarState): number => s.vx * Math.cos(s.yaw) - s.vz * Math.sin(s.yaw);
const clamp = (x: number, a: number, b: number): number => (x < a ? a : x > b ? b : x);

function gearRatio(p: VehicleParams, g: number): number {
  return p.gears[g - 1] * p.finalDrive;
}

/** Состояние «едем прямо со скоростью v» (колёса катятся, передача — самая низкая с rpm ≤ 0.8 отсечки). */
export function rollingState(p: VehicleParams, v: number, gear?: number): CarState {
  const s = createState(0, 0, 0, p);
  const w = v / p.wheelRadius;
  s.vz = v;
  s.wL = s.wR = s.wFL = s.wFR = w;
  let g = gear ?? 1;
  if (gear === undefined) while (g < p.gears.length && w * gearRatio(p, g) * (60 / (2 * Math.PI)) > p.redline * 0.8) g++;
  s.gear = g;
  s.engineW = Math.max((p.idle * 2 * Math.PI) / 60, w * gearRatio(p, g));
  s.speed = v;
  return s;
}

// ------------------------------------------------------------------ 0–100

export interface AccelResult {
  /** Лучшее время 0–100 км/ч, с (null — не доехал за 40 с). */
  t100: number | null;
  /** 0–60 mph (96.6 км/ч), с — для сравнения с американскими тестами. */
  t60mph: number | null;
  /** Стратегия, давшая лучшее время. */
  strategy: string;
}

/**
 * Разгон с места. Водитель-испытатель: стартовые обороты (сцепление выжато, газ держит rpm), бросок сцепления
 * за 0.25 с, затем газ в пол с «ногой-трекшн-контролем» (сброс газа при пробуксовке > 15 %). Берётся лучшая попытка.
 */
export function accel(p: VehicleParams): AccelResult {
  let best: AccelResult = { t100: null, t60mph: null, strategy: "—" };
  const launches = [0, 3000, 4500, 6000].filter((r) => r < p.redline * 0.9);
  for (const launchRpm of launches) {
    for (const tc of [false, true]) {
      const s = createState(0, 0, 0, p);
      // предварительный подъём оборотов на месте
      if (launchRpm > 0) {
        for (let i = 0; i < 180; i++) step(p, s, { ...IDLE, clutch: 1, throttle: clamp((launchRpm - s.rpm) / 800, 0, 1) }, DT, AUTO);
      }
      let t = 0;
      let t60: number | null = null;
      let t100: number | null = null;
      let thr = 1;
      while (t < 40) {
        const clutch = launchRpm > 0 ? clamp(1 - t / 0.25, 0, 1) : 0;
        const u = Math.max(1, fwdOf(s));
        const slip = ((s.wL + s.wR) / 2 * p.wheelRadius - u) / u;
        if (tc && t > 0.3) thr = clamp(thr + (slip > 0.15 ? -0.08 : 0.04), 0.2, 1);
        step(p, s, { ...IDLE, throttle: thr, clutch }, DT, AUTO);
        t += DT;
        const kmh = fwdOf(s) * 3.6;
        if (t60 === null && kmh >= 96.56) t60 = t;
        if (kmh >= 100) {
          t100 = t;
          break;
        }
      }
      if (t100 !== null && (best.t100 === null || t100 < best.t100)) {
        best = { t100, t60mph: t60, strategy: `${launchRpm ? `launch ${launchRpm} rpm` : "floor it"}${tc ? " + feathering" : ""}` };
      }
    }
  }
  return best;
}

// ------------------------------------------------------------------ максималка

export interface TopSpeedResult {
  kmh: number;
  /** Чем ограничена: сопротивлением (drag), отсечкой в высшей передаче (redline) или временем теста. */
  limitedBy: "drag" | "redline" | "timeout";
  gear: number;
}

export function topSpeed(p: VehicleParams, maxSec = 150): TopSpeedResult {
  const s = rollingState(p, 100 / 3.6);
  let t = 0;
  let lastCheckV = 0;
  let lastCheckT = 0;
  let vmax = 0;
  let limiterTicks = 0;
  while (t < maxSec) {
    step(p, s, { ...IDLE, throttle: 1 }, DT, AUTO);
    t += DT;
    vmax = Math.max(vmax, fwdOf(s));
    if (s.gear === p.gears.length && s.limiter) limiterTicks++;
    if (t - lastCheckT >= 4) {
      if (fwdOf(s) - lastCheckV < 0.1) break; // < 0.36 км/ч за 4 с — установилась
      lastCheckV = fwdOf(s);
      lastCheckT = t;
    }
  }
  const limitedBy = limiterTicks > 60 ? "redline" : t >= maxSec ? "timeout" : "drag";
  return { kmh: vmax * 3.6, limitedBy, gear: s.gear };
}

// ------------------------------------------------------------------ 100–0

export interface BrakeResult {
  /** Педаль в пол (без ABS — как нажмёт игрок), м. */
  fullPedal: number;
  /** Лучшая постоянная сила на педали 40..100 % (≈ пороговое торможение / ABS), м. */
  best: number;
  bestPedal: number;
  /** Блокировались ли колёса при педали в пол. */
  lockedAtFull: boolean;
  /** Пиковое замедление при лучшей педали, g. */
  peakDecelG: number;
}

function brakeRun(p: VehicleParams, pedal: number): { d: number; locked: boolean; peak: number } {
  const s = rollingState(p, 100 / 3.6);
  // полсекунды накатом: релаксированные силы шин «оседают»
  for (let i = 0; i < 60; i++) step(p, s, { ...IDLE, clutch: 1 }, DT, AUTO);
  const k = (100 / 3.6) / fwdOf(s); // нормируем на ровно 100 км/ч (накат отнял доли км/ч)
  let d = 0;
  let t = 0;
  let locked = false;
  let peak = 0;
  let vPrev = fwdOf(s);
  while (fwdOf(s) > 0.3 && t < 20) {
    step(p, s, { ...IDLE, brake: pedal, clutch: 1 }, DT, MANUAL);
    const v = fwdOf(s);
    d += ((v + vPrev) / 2) * DT;
    if (t > 0.2) peak = Math.max(peak, (vPrev - v) / DT / G);
    vPrev = v;
    t += DT;
    if (v > 3 && (Math.abs(s.wFL) < 0.5 || Math.abs(s.wL) < 0.5)) locked = true;
  }
  return { d: d * k * k, locked, peak };
}

export function braking(p: VehicleParams): BrakeResult {
  const full = brakeRun(p, 1);
  let best = full.d;
  let bestPedal = 1;
  let peak = full.peak;
  for (let pedal = 0.4; pedal < 0.999; pedal += 0.05) {
    const r = brakeRun(p, pedal);
    if (r.d < best) {
      best = r.d;
      bestPedal = pedal;
      peak = r.peak;
    }
  }
  return { fullPedal: full.d, best, bestPedal, lockedAtFull: full.locked, peakDecelG: peak };
}

// ------------------------------------------------------------------ скидпад

export interface SkidpadResult {
  /** Максимальное установившееся (ср. за 1 с) поперечное ускорение на круге, g. */
  g: number;
  /** Скорость на этом ускорении, км/ч. */
  kmh: number;
  /** Чем закончился тест: «understeer» (выдавило наружу), «oversteer» (занос > 12°), «timeout». */
  end: string;
}

/**
 * Круг R = 40 м, водитель — pure pursuit по окружности, скорость растёт на 0.15 м/с² (как ступенчатый скидпад),
 * газ — П-регулятор скорости. Засчитываются только секунды на линии (|ошибка радиуса| < 2 м, угол заноса < 12°).
 */
export function skidpad(p: VehicleParams, R = 40): SkidpadResult {
  const v0 = Math.sqrt(0.5 * G * R);
  const s = rollingState(p, v0);
  // центр круга на +x: delta > 0 поворачивает к +x
  const cx = R;
  const cz = 0;
  const win: number[] = [];
  const winV: number[] = [];
  const nWin = Math.round(1 / DT);
  let sum = 0;
  let sumV = 0;
  let best = 0;
  let bestV = 0;
  let end = "timeout";
  let t = 0;
  while (t < 75) {
    const vT = v0 + 0.15 * t;
    const rx = s.x - cx;
    const rz = s.z - cz;
    const dist = Math.hypot(rx, rz);
    const theta = Math.atan2(rz, rx);
    const v = fwdOf(s);
    const Ld = Math.max(8, 0.7 * Math.abs(v));
    const th2 = theta - Ld / R; // направление объезда: θ убывает
    const tx = cx + R * Math.cos(th2) - s.x;
    const tz = cz + R * Math.sin(th2) - s.z;
    const df = tx * Math.sin(s.yaw) + tz * Math.cos(s.yaw);
    const dl = tx * Math.cos(s.yaw) - tz * Math.sin(s.yaw);
    const alpha = Math.atan2(dl, df);
    const delta = Math.atan((2 * p.wheelbase * Math.sin(alpha)) / Ld);
    const steer = clamp(-delta / p.maxLock, -1, 1);
    const thr = clamp(0.25 + (vT - v) * 0.6, 0, 1);
    step(p, s, { ...IDLE, steer, throttle: thr }, DT, AUTO);
    t += DT;
    const err = Math.abs(dist - R);
    if (t > 3 && s.slipDeg > 12) {
      end = "oversteer";
      break;
    }
    if (t > 3 && err > 4) {
      end = "understeer";
      break;
    }
    const aLat = err < 2 && s.slipDeg < 12 ? Math.abs(fwdOf(s) * s.r) : 0;
    win.push(aLat);
    winV.push(v);
    sum += aLat;
    sumV += v;
    if (win.length > nWin) {
      sum -= win.shift()!;
      sumV -= winV.shift()!;
    }
    if (win.length === nWin && t > 3 && sum / nWin > best) {
      best = sum / nWin;
      bestV = sumV / nWin;
    }
  }
  return { g: best / G, kmh: bestV * 3.6, end };
}

// ------------------------------------------------------------------ удержание дрифта

export interface DriftResult {
  /** Удалось ли держать 30–50° (±5° допуск) непрерывно ≥ 5 с. */
  held: boolean;
  /** Самый длинный непрерывный отрезок в окне 25–55°, с. */
  holdSec: number;
  meanDeg: number;
  /** Средняя скорость в дрифте, км/ч. */
  kmh: number;
  gear: number;
  targetDeg: number;
}

/**
 * Водитель-дрифтер (как в tests/physicsV2.test.ts): разгон до входной скорости, бросок руля + ручник
 * (у гидро — сцепление размыкается само), дальше руль — по углу скорости передней оси (контрруль), газ — ПИД по углу.
 */
export function driftRun(p: VehicleParams, gear: number, targetDeg: number, entryKmh: number): DriftResult {
  const s = rollingState(p, entryKmh / 3.6, gear);
  let integ = 0.5;
  let prev = 0;
  let run = 0;
  let bestRun = 0;
  let sumA = 0;
  let sumV = 0;
  let n = 0;
  const T = 14;
  for (let i = 0; i < T / DT; i++) {
    const t = i * DT;
    s.gear = gear;
    let inp: DriveInput;
    if (t < 1) inp = { ...IDLE, throttle: clamp((entryKmh / 3.6 - fwdOf(s)) * 0.5 + 0.3, 0, 1) };
    else if (t < 1.45) inp = { ...IDLE, throttle: 1, steer: 1, handbrake: t < 1.25 ? 1 : 0, clutch: t < 1.25 ? 1 : 0 };
    else {
      const betaF = Math.atan2(latOf(s) + s.r * p.a, Math.abs(fwdOf(s)));
      const e = targetDeg - s.slipDeg;
      const ds = (s.slipDeg - prev) / DT;
      integ = clamp(integ + e * 0.0003, 0, 1);
      const thr = clamp(integ + e * 0.006 - ds * 0.02, 0, 1);
      inp = { ...IDLE, throttle: thr, steer: clamp(-(betaF - Math.sign(betaF) * 0.1) / p.maxLock, -1, 1) };
    }
    prev = s.slipDeg;
    step(p, s, inp, DT, MANUAL);
    if (t > 2) {
      const ok = s.slipDeg >= 25 && s.slipDeg <= 55 && s.speed > 15 / 3.6;
      run = ok ? run + DT : 0;
      bestRun = Math.max(bestRun, run);
      if (ok) {
        sumA += s.slipDeg;
        sumV += s.speed;
        n++;
      }
    }
  }
  return { held: bestRun >= 5, holdSec: bestRun, meanDeg: n ? sumA / n : 0, kmh: n ? (sumV / n) * 3.6 : 0, gear, targetDeg };
}

export function driftHold(p: VehicleParams): DriftResult {
  let best: DriftResult | null = null;
  for (const gear of [2, 3, 1]) {
    for (const target of [32, 40]) {
      for (const entry of [40, 55]) {
        const r = driftRun(p, gear, target, entry);
        if (!best || r.holdSec > best.holdSec) best = r;
        if (best.holdSec >= 10) return best;
      }
    }
  }
  return best!;
}

// ------------------------------------------------------------------ вход ручником

export interface HandbrakeResult {
  /** Пиковый угол заноса за 1.5 с после рывка, град. */
  peakSlipDeg: number;
  /** Время от рывка до 20° заноса, с (null — не дошёл). */
  t20: number | null;
  /** Потеря скорости за 0.5 с рывка, км/ч. */
  lossKmh: number;
  /** Заблокировались ли задние колёса. */
  rearLocked: boolean;
}

/** 60 км/ч на 2-й, руль 50 % в поворот, ручник 0.5 с + сцепление выжато (как делает живой водитель). */
export function handbrakeEntry(p: VehicleParams, kmh = 60): HandbrakeResult {
  const s = rollingState(p, kmh / 3.6, 2);
  for (let i = 0; i < 60; i++) step(p, s, { ...IDLE, throttle: 0.3 }, DT, MANUAL);
  const v0 = s.speed;
  let peak = 0;
  let t20: number | null = null;
  let loss = 0;
  let locked = false;
  for (let i = 0; i < 1.5 / DT; i++) {
    const t = i * DT;
    const pull = t < 0.5;
    step(p, s, { ...IDLE, steer: 0.5, handbrake: pull ? 1 : 0, clutch: pull ? 1 : 0, throttle: pull ? 0 : 0.4 }, DT, MANUAL);
    if (pull && Math.abs(s.wL) < 0.5 && Math.abs(s.wR) < 0.5) locked = true;
    if (Math.abs(t - 0.5) < DT / 2) loss = (v0 - s.speed) * 3.6;
    peak = Math.max(peak, s.slipDeg);
    if (t20 === null && s.slipDeg >= 20) t20 = t;
  }
  return { peakSlipDeg: peak, t20, lossKmh: loss, rearLocked: locked };
}

// ------------------------------------------------------------------ сводка

export interface CarBench {
  carId: string;
  accel: AccelResult;
  top: TopSpeedResult;
  brake: BrakeResult;
  skidpad: SkidpadResult;
  /** Дрифт на «низовом» сетапе (сварка + угол-кит), сток-мотор. */
  drift: DriftResult;
  /** Дрифт в полном стоке (открытый диф) — для справки. */
  driftStock: DriftResult;
  handbrakeStock: HandbrakeResult;
  handbrakeHydro: HandbrakeResult;
  /** Эффективный C_d·A физики, м² (drag = ½ρC_dA). */
  cdA: number;
  peakTorqueNm: number;
}

export function benchCar(carId: string): CarBench {
  const p = benchParams(carId);
  const pg = benchParams(carId, GRASSROOTS_BUILD);
  return {
    carId,
    accel: accel(p),
    top: topSpeed(p),
    brake: braking(p),
    skidpad: skidpad(p),
    drift: driftHold(pg),
    driftStock: driftHold(p),
    handbrakeStock: handbrakeEntry(p),
    handbrakeHydro: handbrakeEntry(benchParams(carId, { ...STOCK_BUILD, handbrake: "hydro" })),
    cdA: (2 * p.drag) / 1.225,
    peakTorqueNm: p.peakTorque,
  };
}
