import { engineTorqueAt, hotPressure, pressureGrip, tempGrip, P_REF, type TireSpec, type VehicleParams } from "./tuning";

export interface DriveInput {
  steer: number; // -1..1, вправо +
  throttle: number;
  brake: number;
  handbrake: number;
  clutch: number;
}

export interface Assists {
  countersteer: number; // 0..1
  stability: number; // 0..1
  autoGearbox: boolean;
}

/** Индексы колёс в массивах состояния: перед-лево (+x), перед-право (−x), зад-лево (+x), зад-право (−x). */
export const FL = 0;
export const FR = 1;
export const RL = 2;
export const RR = 3;

export interface CarState {
  x: number;
  z: number;
  yaw: number;
  vx: number;
  vz: number;
  r: number;
  /** Средний угол поворота передних колёс, рад (динамическая степень свободы руля). */
  delta: number;
  engineW: number;
  wL: number;
  wR: number;
  gear: number; // -1 R, 0 N, 1..n
  shiftTimer: number;
  boost: number;
  /** Отфильтрованные ускорения (перенос веса/крен), м/с². */
  ax: number;
  ay: number;
  // телеметрия
  speed: number;
  slipDeg: number;
  rpm: number;
  limiter: boolean;
  smokeL: number;
  smokeR: number;
  frontSlip: number;
  throttle: number;
  popQueue: number;
  /** Состояние детерминированного ГСЧ (хлопки и пр.) — для повторяемых реплеев. */
  rng: number;

  // ---- physics v2 ----
  /** Скорость поворота колёс, рад/с. */
  steerRate: number;
  /** Отфильтрованная цель руля (рад на колёсах). */
  steerIn: number;
  /** Угловые скорости передних колёс, рад/с. */
  wFL: number;
  wFR: number;
  /** Релаксированные tan α и κ по колёсам [FL, FR, RL, RR] (длина релаксации). */
  tanA: number[];
  kap: number[];
  /** Вертикальные нагрузки по колёсам, Н (телеметрия). */
  fz: number[];
  /** Температура поверхности протектора и каркаса, °C; горячее давление, бар. */
  tireTs: number[];
  tireTc: number[];
  tireP: number[];
  /** Наполнение коллектора (эффективный дроссель 0..1). */
  thrEff: number;
  /** Отсечка: топливо выключено, пока обороты не упадут ниже гистерезиса. */
  revCut: boolean;
  /** Сцепление проскальзывает (μ скольжения), иначе — μ покоя. */
  clutchSlip: boolean;
  /** Момент на оси поворота колёс от шин (SAT + кастор + обкатка), Н·м, ФНЧ ~40 Гц. */
  steerTorque: number;
  /**
   * Force feedback: −1..1, + = руль тянет вправо (в сторону steer > 0).
   * Нормировано на FFB_REF_NM; для руля с FFB умножить на силу устройства.
   */
  ffb: number;
  /** Телеметрия привода: момент на передней/задней оси от трансмиссии (с муфтой), Н·м на колёсах. */
  torqueF: number;
  torqueR: number;
  /** Полный момент трансмиссии на колёсах до межосевого дифа (Tc·i·η), Н·м. torqueF + torqueR = torqueDrive. */
  torqueDrive: number;
}

export const G = 9.81;
/** Колесо + шина + диск, кг·м². */
const JW = 1.1;
const JW_FRONT = 1.0;
/** Первичный вал КПП и карданный вал + корпус дифа, кг·м² (приводятся к колёсам через передаточные). */
const J_GEARBOX_IN = 0.01;
const J_SHAFT = 0.03;
/** КПД трансмиссии: задний привод — КПП + кардан + главная пара; полный — ещё раздатка и передний редуктор. */
const DRIVELINE_EFF = 0.92;
const DRIVELINE_EFF_AWD = 0.88;
const DRIVELINE_EFF_FWD = 0.93;
/** Полный привод: максимальная доля момента на перед под тягой (блокировка муфты = 50:50). */
const AWD_MAX_FRONT = 0.5;
/** Скорость, при которой сопротивление качению удваивается (f = f0·(1 + v/v_ref), SAE-аппроксимация), м/с. */
const ROLL_VREF = 44.4;

// --- руль (приведено к оси поворота колёс) ---
/** Инерция рулевой системы (колёса вокруг шкворня + рейка + руль·i²), кг·м². */
const STEER_J = 1.5;
/** Вязкость рулевой системы, Н·м·с/рад. */
const STEER_C = 40;
/** «Руки» водителя (с ГУР): PD-регулятор к цели стика. */
const STEER_KP = 12000;
const STEER_KD = 160;
/** Постоянная времени ФНЧ на входе руля (антидребезг стика/тача), с. */
const STEER_IN_TAU = 0.008;
/** Подъём передка при повороте (весовой стабилизирующий момент от кастора/КПИ), м. */
const STEER_E_LIFT = 0.012;
/** Плечо обкатки, м. */
const SCRUB_RADIUS = 0.015;
/** Опорный момент для нормировки FFB, Н·м на шкворнях. */
export const FFB_REF_NM = 500;

// --- шина: низкоскоростное демпфирование (как в MF-Tyre) ---
const V_LOW = 3;
const C_LOW_Y = 8000;
const C_LOW_X = 12000;

// --- тепло шин (§3 P1-2) ---
const TIRE_CS = 2000; // Дж/К, поверхностный слой
const TIRE_CC = 12000; // Дж/К, каркас + воздух
const TIRE_GSC = 100; // Вт/К, поверхность→каркас
const TIRE_AEXT = 0.5; // м²
const TIRE_GROAD = 50; // Вт/К
const TIRE_GIN = 5; // Вт/К, каркас→воздух (внутр.)
const TIRE_ETA = 0.45; // доля мощности скольжения в шину
const TIRE_KHYST = 0.006;
/** Стартовый прогрев шин над температурой воздуха (одеяла/прогревочный круг), °C. */
const TIRE_PREWARM = 20;

/** mulberry32 по состоянию машины: одинаковые входы → одинаковый результат. */
function rand(s: CarState): number {
  s.rng = (s.rng + 0x6d2b79f5) >>> 0;
  let t = s.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/** Фиксированный шаг физики: результат не зависит от FPS. */
export const PHYS_DT = 1 / 120;
const SUBSTEPS = 8;

export function createState(x: number, z: number, yaw: number, p: VehicleParams): CarState {
  const t0 = p.ambientC + TIRE_PREWARM;
  return {
    x, z, yaw, vx: 0, vz: 0, r: 0, delta: 0,
    engineW: (p.idle * 2 * Math.PI) / 60, wL: 0, wR: 0, gear: 1, shiftTimer: 0, boost: 0,
    ax: 0, ay: 0, speed: 0, slipDeg: 0, rpm: p.idle, limiter: false, smokeL: 0, smokeR: 0, frontSlip: 0,
    throttle: 0, popQueue: 0, rng: 0x9e3779b9,
    steerRate: 0, steerIn: 0, wFL: 0, wFR: 0,
    tanA: [0, 0, 0, 0], kap: [0, 0, 0, 0],
    fz: [0, 0, 0, 0],
    tireTs: [t0, t0, t0, t0], tireTc: [t0, t0, t0, t0],
    tireP: [hotPressure(p.pressF, t0), hotPressure(p.pressF, t0), hotPressure(p.pressR, t0), hotPressure(p.pressR, t0)],
    thrEff: 0, revCut: false, clutchSlip: false, steerTorque: 0, ffb: 0, torqueF: 0, torqueR: 0, torqueDrive: 0,
  };
}

/**
 * Сброс переходных состояний (шина-«пружина», руль, передние колёса) — после телепорта/ресета.
 * step() вызывает его сам, если машина ровно остановлена (vx = vz = r = wL = wR = 0, как делает resetCar).
 */
export function resetTransients(s: CarState): void {
  for (let i = 0; i < 4; i++) {
    s.tanA[i] = 0;
    s.kap[i] = 0;
  }
  s.wFL = s.wFR = 0;
  s.steerRate = 0;
  s.steerIn = s.delta;
}

// ------------------------------------------------------------------ шина

/** Результат tire(): силы в осях колеса и нормированное скольжение. Модульные скаляры — без аллокаций. */
let tFx = 0;
let tFy = 0;
let tS = 0;

/**
 * Нормированная Magic Formula с чувствительностью к нагрузке и эллипсом трения (§3 P0-1).
 * kap, tanA — (релаксированные) продольное скольжение и tan угла увода; vSlip — скорость скольжения пятна.
 * kStiff — множитель жёсткостей (давление/температура). Пиковые скольжения выводятся из жёсткости,
 * поэтому зависят от нагрузки автоматически.
 */
function tire(t: TireSpec, Fz: number, mu: number, kStiff: number, kap: number, tanA: number, vSlip: number): void {
  // нулевое сцепление (лёд/масло/тест) — сил нет; иначе деление на μ даёт NaN
  if (Fz <= 1 || !(mu > 1e-4)) {
    tFx = tFy = tS = 0;
    return;
  }
  const muL = mu * Math.max(0.6, 1 + (t.pDy2 * (Fz - t.Fz0)) / t.Fz0);
  // MF: Ky = kyN·Fz0·sin(2·atan(Fz/(pKy2·Fz0))); sin(2·atan x) = 2x/(1+x²) — без тригонометрии
  const xk = Fz / (t.pKy2 * t.Fz0);
  const Ca = ((t.kyN * t.Fz0 * 2 * xk) / (1 + xk * xk)) * kStiff;
  const tanPk = (t.CB * muL * Fz) / Ca;
  const kPk = (t.CB * muL * t.muXY) / (t.kxN * kStiff);
  const sx = kap / kPk;
  const sy = tanA / tanPk;
  const s = Math.sqrt(sx * sx + sy * sy);
  tS = s;
  if (s < 1e-9) {
    tFx = tFy = 0;
    return;
  }
  let f = Math.sin(t.C * Math.atan(t.B * s));
  // трение скольжения падает со скоростью скольжения (только за пиком, плавно)
  if (s > 1 && vSlip > 2) f *= 1 - Math.min(0.15, t.vSlideK * (vSlip - 2)) * Math.min(1, s - 1);
  const F = (muL * Fz * f) / s;
  tFx = F * t.muXY * sx;
  tFy = -F * sy;
}

/** Для тестов: пиковая сила шины по нагрузке → эффективный μ = Fmax/Fz. */
export function tirePeakMu(t: TireSpec, Fz: number, mu = 1): number {
  let best = 0;
  for (let a = 0.01; a < 0.6; a += 0.005) {
    tire(t, Fz, mu, 1, 0, a, 0);
    best = Math.max(best, Math.abs(tFy));
  }
  return best / Fz;
}

/** Для тестов/телеметрии: силы шины [Fx, Fy] без релаксации. */
export function tireForces(t: TireSpec, Fz: number, mu: number, kap: number, tanA: number): [number, number] {
  tire(t, Fz, mu, 1, kap, tanA, 0);
  return [tFx, tFy];
}

// ------------------------------------------------------------------ колесо

/** Рабочие переменные колеса за подшаг (переиспользуются, без аллокаций). */
interface WheelWork {
  Vx: number; // продольная скорость пятна в осях колеса
  Vy: number; // боковая
  Fz: number;
  mu: number;
  kStiff: number;
  sigX: number;
  /** tanα' уже обновлён на этом подшаге */
  tanA: number;
  /** κ'(ω) = (kap0 + h·(ωR − Vx)/σx) / den */
  kap0: number;
  den: number;
  // результат
  fx: number;
  fy: number;
  s: number;
  jEff: number;
  slipP: number;
}

function makeWork(): WheelWork {
  return { Vx: 0, Vy: 0, Fz: 0, mu: 0, kStiff: 1, sigX: 0.15, tanA: 0, kap0: 0, den: 1, fx: 0, fy: 0, s: 0, jEff: JW, slipP: 0 };
}
const WK: WheelWork[] = [makeWork(), makeWork(), makeWork(), makeWork()];

function kapOf(w: WheelWork, omega: number, R: number, h: number): number {
  const k = (w.kap0 + (h * (omega * R - w.Vx)) / w.sigX) / w.den;
  return k < -2 ? -2 : k > 6 ? 6 : k;
}

/** Продольная сила при ω (с релаксацией κ и низкоскоростным демпфированием). Пишет tFx/tFy/tS. */
function wheelForce(t: TireSpec, w: WheelWork, omega: number, R: number, h: number): void {
  const vsx = omega * R - w.Vx;
  const vSlip = Math.sqrt(vsx * vsx + w.Vy * w.Vy);
  tire(t, w.Fz, w.mu, w.kStiff, kapOf(w, omega, R, h), w.tanA, vSlip);
  // MF-Tyre: на малых скоростях «пружина» шины демпфируется, иначе машина дрожит на месте
  const vMax = Math.max(Math.abs(w.Vx), Math.abs(vsx), Math.abs(w.Vy));
  if (vMax < V_LOW && w.Fz > 1) {
    const k = 1 - vMax / V_LOW;
    let fx = tFx + k * C_LOW_X * vsx; // Fx того же знака, что скольжение пятна (ωR − Vx)
    let fy = tFy - k * C_LOW_Y * w.Vy;
    // не больше, чем позволяет трение
    const lim = w.mu * w.Fz * 1.1;
    const m2 = (fx * fx) / 1.1449 + fy * fy; // muXY² = 1.07²
    if (m2 > lim * lim) {
      const q = lim / Math.sqrt(m2);
      fx *= q;
      fy *= q;
    }
    tFx = fx;
    tFy = fy;
  }
}

/**
 * Полунеявный шаг колеса: линеаризация силы по ω (через κ'(ω)) — устойчиво при любой жёсткости.
 * Возвращает предсказанную ω; в w.jEff — эффективная инерция (для дифа/сцепления).
 */
function wheelPredict(t: TireSpec, w: WheelWork, omega: number, Tdrive: number, J: number, R: number, h: number): number {
  wheelForce(t, w, omega, R, h);
  const f0 = tFx;
  const eps = 0.05;
  wheelForce(t, w, omega + eps, R, h);
  const dfdw = Math.max(0, (tFx - f0) / eps);
  w.jEff = J + h * R * dfdw;
  return omega + (h * (Tdrive - f0 * R)) / w.jEff;
}

/** Тормоз (Кулон): момент не может развернуть колесо — только остановить. */
function applyBrake(omega: number, Tb: number, J: number, h: number): number {
  if (Tb <= 0) return omega;
  const dwB = (Tb * h) / J;
  return Math.abs(omega) <= dwB ? 0 : omega - Math.sign(omega) * dwB;
}

/** Результат axleDiff(): новые ω колёс оси и «мост заблокирован» (муфта дифа не проскальзывает). */
let dA = 0;
let dB = 0;
let dLocked = false;

/**
 * Дифференциал оси: T_lock = преднатяг + k_рампы·|T_вх|, k разный на газу и на сбросе (1.5-way / 2-way).
 * wa/wb — предсказанные ω колёс, Tin — момент на корпусе дифа, wAxle — скорость корпуса (для «газ/сброс»).
 */
function axleDiff(wa: number, wb: number, ka: WheelWork, kb: WheelWork, Tin: number, wAxle: number, gr: number, preload: number, kP: number, kC: number, welded: boolean, h: number): void {
  const onPower = Math.abs(wAxle) > 1 ? Tin * wAxle > 0 : Tin * Math.sign(gr || 1) > 0;
  const Tlock = welded ? Infinity : preload + (onPower ? kP : kC) * Math.abs(Tin);
  const Tneed = (wa - wb) / (h * (1 / ka.jEff + 1 / kb.jEff));
  const Tcpl = Math.max(-Tlock, Math.min(Tlock, Tneed));
  dA = wa - (h * Tcpl) / ka.jEff;
  dB = wb + (h * Tcpl) / kb.jEff;
  dLocked = welded || Math.abs(Tcpl) < Tlock;
}

/** Финальная сила при принятой ω + фиксация релаксированного κ. */
function wheelCommit(t: TireSpec, w: WheelWork, s: CarState, idx: number, omega: number, R: number, h: number): void {
  wheelForce(t, w, omega, R, h);
  w.fx = tFx;
  w.fy = tFy;
  w.s = tS;
  s.kap[idx] = kapOf(w, omega, R, h);
  // мощность скольжения в пятне → нагрев
  const vsx = omega * R - w.Vx;
  w.slipP += Math.abs(tFx * vsx) + Math.abs(tFy * w.Vy);
}

/** Подготовка колеса: скорости пятна, релаксация tanα, μ и жёсткость с учётом температуры/давления. */
function wheelSetup(t: TireSpec, w: WheelWork, s: CarState, idx: number, vLat: number, vLon: number, Fz: number, mu: number, kStiff: number, h: number): void {
  w.Vx = vLon;
  w.Vy = vLat;
  w.Fz = Fz;
  w.mu = mu;
  w.kStiff = kStiff;
  const fzr = Math.sqrt(Math.max(0.05, Fz / t.Fz0));
  const sigY = t.sigY0 * fzr * sigPT[idx];
  w.sigX = t.sigX0 * fzr;
  // σ·d(tanα')/dt + |Vx|·tanα' = Vsy — неявно (безусловно устойчиво, корректно при V = 0)
  let ta = (s.tanA[idx] + (h * vLat) / sigY) / (1 + (h * Math.abs(vLon)) / sigY);
  ta = ta < -6 ? -6 : ta > 6 ? 6 : ta;
  s.tanA[idx] = ta;
  w.tanA = ta;
  w.kap0 = s.kap[idx];
  w.den = 1 + (h * Math.abs(vLon)) / w.sigX;
}

// ------------------------------------------------------------------ шаг

function gearRatio(p: VehicleParams, gear: number): number {
  if (gear === 0) return 0;
  if (gear < 0) return -3.4 * p.finalDrive;
  return p.gears[gear - 1] * p.finalDrive;
}

const RPM = 60 / (2 * Math.PI);

function smoothstep(a: number, b: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

// поколёсные множители, считаются раз в step() (медленные тепловые состояния)
const muT = [1, 1, 1, 1];
const kStT = [1, 1, 1, 1];
/** (P_REF/p)^0.4 — релаксация длиннее на низком давлении; (P_REF/p)^0.5 — длина пятна → пневмо-след. */
const sigPT = [1, 1, 1, 1];
const trailPT = [1, 1, 1, 1];
/** Углы передних колёс за подшаг (cos, sin, δ) — между расчётом увода и сборкой сил. */
const fCos = [1, 1];
const fSin = [0, 0];
const fDl = [0, 0];

export function step(p: VehicleParams, s: CarState, inp: DriveInput, dt: number, as: Assists, env: { gripF: number; gripR: number } = { gripF: 1, gripR: 1 }): void {
  const sub = SUBSTEPS;
  const h = dt / sub;
  if (s.vx === 0 && s.vz === 0 && s.r === 0 && s.wL === 0 && s.wR === 0) resetTransients(s);

  // --- коробка ---
  s.shiftTimer = Math.max(0, s.shiftTimer - dt);
  const fwdSpeed = s.vx * Math.sin(s.yaw) + s.vz * Math.cos(s.yaw);
  let throttle = inp.throttle;
  let brake = inp.brake;
  if (as.autoGearbox) {
    if (s.gear > 0 && fwdSpeed < 0.8 && inp.brake > 0.5 && inp.throttle < 0.05) s.gear = -1;
    else if (s.gear === -1 && inp.throttle > 0.3 && fwdSpeed > -0.8) s.gear = 1;
    if (s.gear === -1) {
      throttle = inp.brake;
      brake = inp.throttle;
    }
    if (s.gear > 0 && s.shiftTimer <= 0) {
      const wc = Math.abs(fwdSpeed) / p.wheelRadius; // по скорости машины, а не буксующих колёс
      const rpmW = wc * gearRatio(p, s.gear) * RPM;
      const rpmDown = s.gear > 1 ? wc * gearRatio(p, s.gear - 1) * RPM : Infinity;
      if (rpmW > p.redline * 0.93 && s.gear < p.gears.length && inp.clutch < 0.5) {
        s.gear++;
        s.shiftTimer = 0.16;
      } else if (rpmW < p.redline * 0.45 && rpmDown < p.redline * 0.85 && s.gear > 1) {
        s.gear--;
        s.shiftTimer = 0.16;
      }
    }
  }
  s.throttle = throttle;

  const m = p.mass;
  const L = p.wheelbase;
  const R = p.wheelRadius;
  const halfT = p.track / 2;
  const speed0 = Math.hypot(s.vx, s.vz);

  // --- руль: цель и «руки» водителя ---
  const steerAbs = Math.abs(inp.steer);
  let tgt = -inp.steer * p.maxLock + (p.steerPull ?? 0);
  tgt = Math.max(-p.maxLock, Math.min(p.maxLock, tgt));
  // стик в нуле → руки расслаблены, колёса сами уходят в контрруль (кастор + SAT); задним ходом держим руль
  const hold = fwdSpeed < -0.5 ? 1 : Math.min(1, steerAbs / 0.12);
  const kpDrv = STEER_KP * (0.02 + 0.98 * hold);
  const kdDrv = STEER_KD * (0.3 + 0.7 * hold);
  // предел момента «рук+ГУР» задаёт максимальную скорость поворота колёс = p.steerRate (быстрая рейка)
  const tMaxDrv = p.steerRate * (STEER_C + kdDrv) * 1.15;
  const kIn = Math.min(1, h / STEER_IN_TAU);
  // ассист контрруля — честный: добавочный момент к углу скорости передней оси, а не подмена угла
  const assistK = as.countersteer * STEER_KP * 0.6 * (1 - 0.5 * steerAbs) * Math.min(1, Math.max(0, (speed0 - 2) / 4));
  const tMech = R * Math.tan(p.caster); // механический след
  const ack = p.ackermann;
  const cToeR = Math.cos(p.toeR);
  const sToeR = Math.sin(p.toeR);

  const idleW = p.idle / RPM;
  const redW = p.redline / RPM;

  // --- турбо ---
  if (p.turboBoost > 0) {
    const rpm = s.engineW * RPM;
    const spool = Math.min(1, Math.max(0, (rpm - p.spoolRpm * 0.7) / (p.spoolRpm * 0.6)));
    const tgtB = throttle * spool;
    const lag = Math.max(0.05, p.turboLag);
    const keepWarm = p.popcorn ? 0.45 : 0;
    const t2 = Math.max(tgtB, keepWarm * spool * s.boost);
    s.boost += (t2 - s.boost) * Math.min(1, dt / lag);
  }

  // --- шины: температура → μ и жёсткость; давление по ядру ---
  for (let i = 0; i < 4; i++) {
    const t = i < 2 ? p.tireF : p.tireR;
    const pHot = hotPressure(i < 2 ? p.pressF : p.pressR, s.tireTc[i]);
    s.tireP[i] = pHot;
    const pg = pressureGrip(t, pHot) / (i < 2 ? p.gripPressNomF : p.gripPressNomR);
    muT[i] = tempGrip(t, s.tireTs[i]) * pg;
    // жёсткость: давление (^0.3) и перегрев каркаса
    const pr = Math.max(0.5, pHot) / P_REF;
    kStT[i] = Math.pow(pr, 0.3) * (1 - 0.002 * Math.max(0, s.tireTc[i] - (t.Topt - 10)));
    sigPT[i] = Math.pow(pr, -0.4);
    trailPT[i] = 1 / Math.sqrt(pr);
  }
  for (let i = 0; i < 4; i++) WK[i].slipP = 0;

  let smokeL = 0;
  let smokeR = 0;
  let frontSlip = 0;
  let limiter = false;
  let tkSum = 0;
  const gr = gearRatio(p, s.gear);
  // эффективная инерция ведущего колеса: колесо + кардан/корпус дифа + первичный вал через передачу
  // --- привод: доли межосевого дифа и какие оси ведущие ---
  const awd = p.drive === "AWD";
  const sF = p.drive === "FWD" ? 1 : awd ? p.awdFront : 0;
  const sR = 1 - sF;
  const frontDriven = p.drive !== "RWD";
  const rearDriven = p.drive !== "FWD";
  const JWR = rearDriven ? JW + (J_SHAFT * p.finalDrive * p.finalDrive + (gr !== 0 ? J_GEARBOX_IN * gr * gr : 0)) / 2 : JW;
  let jEffRear = JWR;
  const JE = p.engineInertia;
  // у ведущего переда — полуоси/ШРУСы и корпус дифа (у переднего привода ещё первичный вал КПП)
  const JWF = !frontDriven ? JW_FRONT : JW_FRONT + (J_SHAFT * 0.5 * p.finalDrive * p.finalDrive + (p.drive === "FWD" && gr !== 0 ? J_GEARBOX_IN * gr * gr : 0)) / 2;
  let jEffFront = JWF;
  const effDrive = awd ? DRIVELINE_EFF_AWD : p.drive === "FWD" ? DRIVELINE_EFF_FWD : DRIVELINE_EFF;

  for (let i = 0; i < sub; i++) {
    const sy = Math.sin(s.yaw);
    const cy = Math.cos(s.yaw);
    const u = s.vx * sy + s.vz * cy; // вперёд
    const v = s.vx * cy - s.vz * sy; // вбок (+x локальная)

    // --- нагрузки: продольный + поперечный перенос по осям (центры крена + TLLTD) ---
    // аэро: прижим обвеса/крыла + подъёмная сила кузова по осям (Cl·A машины, см. CarSpec.aero)
    const u2 = u * u;
    const df = p.downforce * u2;
    let FzF = (m * G * p.b) / L - (m * s.ax * p.cgHeight) / L + df * p.aeroFront - p.liftF * u2;
    let FzR = (m * G * p.a) / L + (m * s.ax * p.cgHeight) / L + df * (1 - p.aeroFront) - p.liftR * u2;
    FzF = Math.max(0.1 * m * G, FzF);
    FzR = Math.max(0.1 * m * G, FzR);
    const hRA = p.rcF + ((p.rcR - p.rcF) * p.a) / L;
    const hArm = p.cgHeight - hRA;
    let dF = ((m * s.ay) / p.track) * ((p.b / L) * p.rcF + hArm * p.rollShareF);
    let dR = ((m * s.ay) / p.track) * ((p.a / L) * p.rcR + hArm * (1 - p.rollShareF));
    dF = Math.max(-FzF / 2, Math.min(FzF / 2, dF));
    dR = Math.max(-FzR / 2, Math.min(FzR / 2, dR));
    // ay > 0 → центростремительное к +x → нагружены колёса на −x
    const fz = s.fz;
    fz[FL] = FzF / 2 - dF;
    fz[FR] = FzF / 2 + dF;
    fz[RL] = FzR / 2 - dR;
    fz[RR] = FzR / 2 + dR;

    // --- перед: Аккерман, схождение, два колеса ---
    const d = Math.abs(s.delta);
    let dPx = s.delta; // колесо на +x
    let dMx = s.delta; // колесо на −x
    if (d > 1e-4) {
      const Rt = L / Math.tan(d);
      const dIn = Math.atan(L / Math.max(0.05, Rt - halfT));
      const dOut = Math.atan(L / (Rt + halfT));
      const inner = Math.sign(s.delta) * Math.min(1.4, d + ack * (dIn - d));
      const outer = Math.sign(s.delta) * Math.max(0, d + ack * (dOut - d));
      if (s.delta > 0) {
        dPx = inner;
        dMx = outer;
      } else {
        dPx = outer;
        dMx = inner;
      }
    }
    // toe-in: колёса смотрят к оси машины (+x колесо → −δ)
    dPx -= p.toeF;
    dMx += p.toeF;
    const brakeF = brake * p.brakeBias;
    const TbF = brakeF * p.brakeForce * R * 0.5;
    const vxf = v + s.r * p.a;
    // передние колёса: геометрия и релаксация увода (ω — после момента привода ниже)
    for (let k = 0; k < 2; k++) {
      const xi = k === 0 ? halfT : -halfT;
      const dl = k === 0 ? dPx : dMx;
      const cd = Math.cos(dl);
      const sd = Math.sin(dl);
      fCos[k] = cd;
      fSin[k] = sd;
      fDl[k] = dl;
      const vzf = u - s.r * xi;
      const latW = vxf * cd - vzf * sd;
      const lonW = vxf * sd + vzf * cd;
      wheelSetup(p.tireF, WK[k], s, k, latW, lonW, fz[k], p.muF * env.gripF * muT[k], kStT[k], h);
    }

    // --- двигатель: наполнение коллектора, отсечка, сцепление с точкой схватывания ---
    const thrTgt = s.shiftTimer > 0 ? 0 : throttle;
    s.thrEff += (thrTgt - s.thrEff) * Math.min(1, h / 0.05);
    let c = 1 - inp.clutch;
    if (s.gear === 0 || s.shiftTimer > 0) c = 0;
    if (p.hydro && inp.handbrake > 0.3) c = 0;
    const antiStall = Math.min(1, Math.max(0, (s.engineW - idleW) / (1500 / RPM)));
    const bite = smoothstep(p.clutchBite0, p.clutchBite1, c);
    c = Math.pow(bite, 1.5) * antiStall;
    // водило КПП: кинематика межосевого дифа с долями sF:sR — ω = sF·ω_перед + sR·ω_зад
    const wFront = (s.wFL + s.wFR) / 2;
    const wRear = (s.wL + s.wR) / 2;
    const wCarrier = sF * wFront + sR * wRear;
    const rpmNow = s.engineW * RPM;
    if (s.revCut) {
      if (rpmNow < p.redline - 150) s.revCut = false;
    } else if (rpmNow >= p.redline) s.revCut = true;
    limiter = limiter || s.revCut;
    const engBrake = p.peakTorque * (0.08 + 0.12 * (rpmNow / p.redline));
    let Teng: number;
    if (s.revCut) Teng = -engBrake; // отсечка топлива — обороты «прыгают» у красной зоны
    else {
      const full = engineTorqueAt(p, rpmNow) * (1 + p.turboBoost * s.boost);
      Teng = s.thrEff * full - (1 - s.thrEff) * engBrake;
      // регулятор ХХ: ниже холостых он сначала компенсирует торможение мотором (подача топлива на ХХ),
      // иначе трение перебарывало регулятор и обороты проседали до 540–860 вместо 900 (BUG-08). Выше ХХ — как было.
      if (s.engineW < idleW) Teng += (1 - s.thrEff) * engBrake + (idleW - s.engineW) * 2.5;
    }
    let Tc = 0;
    if (gr !== 0 && c > 0) {
      const dw = s.engineW - gr * wCarrier;
      const slipping = Math.abs(dw) > 1 || (s.clutchSlip && Math.abs(dw) > 0.2);
      s.clutchSlip = slipping;
      const cap = p.clutchCap * c * (slipping ? 1 : 1.2); // μ покоя / μ скольжения ≈ 1.2
      // приведённая к водилу инерция осей: 1/J = sF²/J_перед + sR²/J_зад (у заднего привода — как раньше)
      const invJc = (sR > 0 ? (sR * sR) / (2 * jEffRear) : 0) + (sF > 0 ? (sF * sF) / (2 * jEffFront) : 0);
      Tc = dw / (h * (1 / JE + gr * gr * invJc));
      Tc = Math.max(-cap, Math.min(cap, Tc));
    } else s.clutchSlip = true;
    s.engineW += (h * (Teng - Tc)) / JE;
    s.engineW = Math.max(idleW * 0.6, Math.min(redW * 1.04, s.engineW));

    // --- момент на оси: межосевой диф делит его статически, муфта перераспределяет по разнице скоростей ---
    const Td = Tc * gr * effDrive;
    const TdF = Td * sF;
    const TdR = Td * sR;
    const vRear = v - s.r * p.b;
    const brakeR = brake * (1 - p.brakeBias);
    const hb = inp.handbrake * p.handbrakeLock;
    const TbR = brakeR * p.brakeForce * R * 0.5 + hb * 3200;
    const wfl = WK[FL];
    const wfr = WK[FR];
    const wl = WK[RL];
    const wr = WK[RR];
    {
      // toe-in зада: +x колесо смотрит к −x
      const uL = u - s.r * halfT;
      const uR = u + s.r * halfT;
      wheelSetup(p.tireR, wl, s, RL, vRear * cToeR + uL * sToeR, -vRear * sToeR + uL * cToeR, fz[RL], p.muR * env.gripR * muT[RL], kStT[RL], h);
      wheelSetup(p.tireR, wr, s, RR, vRear * cToeR - uR * sToeR, vRear * sToeR + uR * cToeR, fz[RR], p.muR * env.gripR * muT[RR], kStT[RR], h);
    }
    let wFLn = wheelPredict(p.tireF, wfl, s.wFL, TdF / 2, JWF, R, h);
    let wFRn = wheelPredict(p.tireF, wfr, s.wFR, TdF / 2, JWF, R, h);
    let wLn = wheelPredict(p.tireR, wl, s.wL, TdR / 2, JWR, R, h);
    let wRn = wheelPredict(p.tireR, wr, s.wR, TdR / 2, JWR, R, h);
    // межосевая вязкостная муфта (неявно: T = c·Δω_новая → безусловно устойчиво). Ручник её размыкает.
    let Tctr = 0;
    if (awd && p.awdCoupling > 0 && inp.handbrake <= 0.3) {
      const gF = (1 / wfl.jEff + 1 / wfr.jEff) / 4;
      const gR = (1 / wl.jEff + 1 / wr.jEff) / 4;
      const wRa = (wLn + wRn) / 2;
      const dW0 = (wFLn + wFRn) / 2 - wRa;
      // мёртвая зона (муфта с электронным управлением, как ATTESA: включается, когда зад проскальзывает сильнее порога)
      const dead = p.awdDead * Math.abs(wRa);
      const dW = dW0 > dead ? dW0 - dead : dW0 < -dead ? dW0 + dead : 0;
      Tctr = (p.awdCoupling * dW) / (1 + h * p.awdCoupling * (gF + gR));
      Tctr = Math.max(-p.awdCap, Math.min(p.awdCap, Tctr));
      // под тягой перед получает не больше AWD_MAX_FRONT момента (ATTESA/DCCD: до 50:50)
      if (Td > 0 && Tctr < 0) Tctr = Math.max(Tctr, -Math.max(0, AWD_MAX_FRONT * Td - TdF));
      wFLn -= (h * Tctr) / 2 / wfl.jEff;
      wFRn -= (h * Tctr) / 2 / wfr.jEff;
      wLn += (h * Tctr) / 2 / wl.jEff;
      wRn += (h * Tctr) / 2 / wr.jEff;
    }
    if (frontDriven) {
      // передний диф (у полного привода — мягкий LSD; у переднего — деталь «диф» из сборки)
      const TinF = TdF - Tctr;
      axleDiff(wFLn, wFRn, wfl, wfr, TinF, wFront, gr, p.fDiffPreload, p.fDiffKPower, p.fDiffKCoast, p.fDiffWelded, h);
      wFLn = dA;
      wFRn = dB;
      if (TbF > 0) {
        if (p.fDiffWelded || dLocked) {
          const wm = (wFLn + wFRn) / 2;
          const wb = applyBrake(wm, 2 * TbF, wfl.jEff + wfr.jEff, h);
          wFLn += wb - wm;
          wFRn += wb - wm;
        } else {
          wFLn = applyBrake(wFLn, TbF, wfl.jEff, h);
          wFRn = applyBrake(wFRn, TbF, wfr.jEff, h);
        }
      }
    } else {
      wFLn = applyBrake(wFLn, TbF, wfl.jEff, h);
      wFRn = applyBrake(wFRn, TbF, wfr.jEff, h);
    }
    jEffFront = (wfl.jEff + wfr.jEff) / 2;
    s.torqueF = TdF - Tctr;
    s.torqueR = TdR + Tctr;
    s.torqueDrive = Td;
    let FfX = 0;
    let FfZ = 0;
    let tauF = 0;
    let tk = 0;
    for (let k = 0; k < 2; k++) {
      const xi = k === 0 ? halfT : -halfT;
      const w = WK[k];
      const om = k === 0 ? wFLn : wFRn;
      wheelCommit(p.tireF, w, s, k, om, R, h);
      if (k === 0) s.wFL = om;
      else s.wFR = om;
      const cd = fCos[k];
      const sd = fSin[k];
      const dl = fDl[k];
      const fa = Math.abs(Math.atan(w.tanA));
      if (fa > frontSlip) frontSlip = fa;
      const X = w.fx * sd + w.fy * cd;
      const Z = w.fx * cd - w.fy * sd;
      FfX += X;
      FfZ += Z;
      tauF += p.a * X - xi * Z;
      // --- момент на шкворне: пневмо-след (лёгчает к пику) + мех. след кастора, обкатка, подъём передка ---
      const t0 = 0.028 * Math.sqrt(Math.max(0, fz[k]) / p.tireF.Fz0) * trailPT[k];
      const sN = w.s;
      const tPn = sN < 1 ? t0 * (1 - sN) * (1 - 0.3 * sN) : -0.15 * t0 * Math.min(1, sN - 1);
      tk += -(tPn + tMech) * w.fy - (k === 0 ? 1 : -1) * w.fx * SCRUB_RADIUS - fz[k] * STEER_E_LIFT * (p.caster / 0.1) * Math.sin(dl);
    }

    // --- зад: диф с преднатягом и рампами ---
    if (rearDriven) {
      const TinR = TdR + Tctr;
      axleDiff(wLn, wRn, wl, wr, TinR, wRear, gr, p.diffPreload, p.diffKPower, p.diffKCoast, p.diffWelded, h);
      wLn = dA;
      wRn = dB;
    } else dLocked = false;
    if (TbR > 0) {
      if (rearDriven && dLocked) {
        // заблокированный мост тормозится как одно целое
        const wm = (wLn + wRn) / 2;
        const wb = applyBrake(wm, 2 * TbR, wl.jEff + wr.jEff, h);
        wLn += wb - wm;
        wRn += wb - wm;
      } else {
        wLn = applyBrake(wLn, TbR, wl.jEff, h);
        wRn = applyBrake(wRn, TbR, wr.jEff, h);
      }
    }
    jEffRear = (wl.jEff + wr.jEff) / 2;
    wheelCommit(p.tireR, wl, s, RL, wLn, R, h);
    wheelCommit(p.tireR, wr, s, RR, wRn, R, h);
    s.wL = wLn;
    s.wR = wRn;
    // силы задних колёс из осей колеса (toe) в оси кузова
    const fyL = wl.fy * cToeR - wl.fx * sToeR;
    const fxL = wl.fx * cToeR + wl.fy * sToeR;
    const fyR = wr.fy * cToeR + wr.fx * sToeR;
    const fxR = wr.fx * cToeR - wr.fy * sToeR;

    {
      const uL = u - s.r * halfT;
      const uR = u + s.r * halfT;
      const uAbs = Math.max(Math.abs(u), 0.5);
      const speed = Math.hypot(u, v);
      const srL = (s.wL * R - uL) / Math.max(Math.abs(uL), 3);
      const srR = (s.wR * R - uR) / Math.max(Math.abs(uR), 3);
      const aR = Math.abs(Math.atan2(vRear, uAbs));
      const slideFactor = Math.max(0, aR - 0.12) * 2.2;
      smokeL = Math.max(smokeL, Math.min(1, Math.max(0, Math.abs(srL) - 0.15) * 2 + slideFactor) * Math.min(1, speed / 4 + Math.abs(srL)));
      smokeR = Math.max(smokeR, Math.min(1, Math.max(0, Math.abs(srR) - 0.15) * 2 + slideFactor) * Math.min(1, speed / 4 + Math.abs(srR)));
    }

    // --- суммы сил в локальных осях ---
    // сопротивление: ½ρ·Cd·A·v² + качение шин f = f0·(1 + v/v_ref) (≈0.015 на 80 км/ч, растёт со скоростью)
    const drag = -p.drag * u * Math.abs(u) - p.rollRes * (1 + Math.abs(u) / ROLL_VREF) * m * G * Math.max(-1, Math.min(1, u));
    const latDrag = -1.8 * v * Math.abs(v); // боковое сопротивление кузова в заносе
    const Fx = FfX + fyL + fyR + latDrag; // боковая (+x)
    const Fz = FfZ + fxL + fxR + drag; // продольная
    let tau = tauF - p.b * (fyL + fyR) - halfT * fxL + halfT * fxR;

    // стабилизация
    if (as.stability > 0) tau -= s.r * p.inertia * 1.2 * as.stability;

    const kt = Math.min(1, h * p.transferRate);
    s.ax += (Fz / m - s.ax) * kt;
    s.ay += (Fx / m - s.ay) * kt;

    const wx = Fx * cy + Fz * sy;
    const wz = -Fx * sy + Fz * cy;
    s.vx += (wx / m) * h;
    s.vz += (wz / m) * h;
    s.r += (tau / p.inertia) * h;
    s.yaw += s.r * h;
    s.x += s.vx * h;
    s.z += s.vz * h;

    // --- рулевая система: динамическая степень свободы ---
    s.steerIn += (tgt - s.steerIn) * kIn;
    let Tdrv = kpDrv * (s.steerIn - s.delta) - kdDrv * s.steerRate;
    Tdrv = Math.max(-tMaxDrv, Math.min(tMaxDrv, Tdrv));
    if (assistK > 0) {
      // цель ассиста — чуть меньше угла скорости передней оси: перед продолжает «тянуть» по дуге
      const betaF = Math.max(-p.maxLock, Math.min(p.maxLock, 0.85 * Math.atan2(vxf, Math.max(Math.abs(u), 0.5))));
      Tdrv += Math.max(-tMaxDrv, Math.min(tMaxDrv, assistK * (betaF - s.delta)));
    }
    s.steerRate += (h * (Tdrv + tk - STEER_C * s.steerRate)) / STEER_J;
    s.delta += s.steerRate * h;
    if (s.delta > p.maxLock) {
      s.delta = p.maxLock;
      if (s.steerRate > 0) s.steerRate = 0;
    } else if (s.delta < -p.maxLock) {
      s.delta = -p.maxLock;
      if (s.steerRate < 0) s.steerRate = 0;
    }
    tkSum += tk;
  }

  // --- FFB: момент на шкворнях, ФНЧ ~40 Гц ---
  s.steerTorque += (tkSum / sub - s.steerTorque) * Math.min(1, dt * 2 * Math.PI * 40);
  // tk > 0 поворачивает колёса к +x (влево) → руль тянет влево (steer < 0)
  s.ffb = Math.max(-1, Math.min(1, -s.steerTorque / FFB_REF_NM));

  // --- тепло шин (раз в шаг; тепловые постоянные ≫ dt) ---
  const u1 = s.vx * Math.sin(s.yaw) + s.vz * Math.cos(s.yaw);
  const v1 = s.vx * Math.cos(s.yaw) - s.vz * Math.sin(s.yaw);
  const spd = Math.hypot(u1, v1);
  const hConvA = (20 + 6 * spd) * TIRE_AEXT;
  const tAir = p.ambientC;
  const tRoad = p.ambientC + 8;
  for (let i = 0; i < 4; i++) {
    const pSlip = WK[i].slipP / sub;
    const pHyst = TIRE_KHYST * Math.max(0, s.fz[i]) * spd * Math.sqrt(P_REF / Math.max(0.5, s.tireP[i]));
    const Ts = s.tireTs[i];
    const Tc = s.tireTc[i];
    s.tireTs[i] = Ts + (dt * (TIRE_ETA * pSlip - TIRE_GSC * (Ts - Tc) - hConvA * (Ts - tAir) - TIRE_GROAD * (Ts - tRoad))) / TIRE_CS;
    s.tireTc[i] = Tc + (dt * (pHyst + TIRE_GSC * (Ts - Tc) - TIRE_GIN * (Tc - tAir))) / TIRE_CC;
  }

  // --- телеметрия ---
  s.speed = Math.hypot(s.vx, s.vz);
  s.slipDeg = s.speed > 1.5 ? (Math.atan2(Math.abs(v1), u1) * 180) / Math.PI : 0;
  const prevLimiter = s.limiter;
  s.limiter = limiter;
  s.rpm = s.engineW * RPM;
  s.smokeL = smokeL;
  s.smokeR = smokeR;
  s.frontSlip = frontSlip;
  // хлопки: сброс газа на высоких оборотах или отсечка
  if (p.pops > 0) {
    const lift = throttle < 0.1 && s.rpm > p.redline * 0.55;
    const chance = (lift ? 6 : 0) + (limiter && !prevLimiter ? 3 : 0);
    if (rand(s) < chance * p.pops * dt) s.popQueue++;
  }
}

/** Отражение от стены: нормаль n (единичная), глубина проникновения. Возвращает силу удара (м/с). */
export function applyImpact(s: CarState, nx: number, nz: number, depth: number, ox: number, oz: number, p: VehicleParams): number {
  s.x += nx * depth;
  s.z += nz * depth;
  // скорость точки контакта
  const pvx = s.vx + s.r * oz;
  const pvz = s.vz - s.r * ox;
  const vn = pvx * nx + pvz * nz;
  if (vn >= 0) return 0;
  const e = 0.25;
  const rxn = oz * nx - ox * nz;
  const invM = 1 / p.mass;
  const invI = 1 / p.inertia;
  const j = (-(1 + e) * vn) / (invM + rxn * rxn * invI);
  s.vx += j * nx * invM;
  s.vz += j * nz * invM;
  s.r += j * rxn * invI;
  // трение о стену
  const tx = -nz;
  const tz = nx;
  const vt = pvx * tx + pvz * tz;
  const jt = Math.max(-Math.abs(j) * 0.4, Math.min(Math.abs(j) * 0.4, -vt / (invM * 2)));
  s.vx += jt * tx * invM;
  s.vz += jt * tz * invM;
  return -vn;
}
