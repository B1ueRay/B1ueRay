import type { CarSpec, Drive } from "../data/cars";
import type { Build, Tune, Compound } from "../data/parts";
import { atelier, kitMassKg } from "../data/parts";
import { SURFACE_GRIP, type Weather } from "../data/world";

export interface VehicleParams {
  mass: number;
  inertia: number;
  wheelbase: number;
  a: number; // ЦТ → передняя ось
  b: number; // ЦТ → задняя ось
  track: number;
  cgHeight: number;
  powerW: number;
  peakTorque: number;
  redline: number;
  idle: number;
  gears: number[];
  finalDrive: number;
  wheelRadius: number;
  muF: number;
  muR: number;
  stiffF: number; // B коэффициент
  stiffR: number;
  shapeR: number; // C коэффициент (пологость срыва)
  shapeF: number;
  maxLock: number; // рад
  diffLock: number; // 0..1 на газу
  diffCoast: number; // 0..1 на сбросе
  clutchCap: number; // Н·м
  hydro: boolean;
  handbrakeLock: number;
  brakeForce: number;
  brakeBias: number;
  downforce: number; // коэф. Н/(м/с)^2
  drag: number;
  turboBoost: number; // доп. мощность от наддува (доля)
  turboLag: number; // с
  spoolRpm: number;
  popcorn: boolean;
  pops: number; // склонность к хлопкам 0..1
  /** @deprecated v1: в v2 инерция рыскания постоянна, отклик — из переноса веса и схождения. */
  yawResponse: number;
  /** @deprecated v1: в v2 самоподрулка считается из кастора (caster) и SAT. */
  selfAlign: number;
  /** @deprecated v1: в v2 см. rollShareF. */
  rollStiffness: number;
  bottomOut: number;
  hp: number;
  steerPull?: number;

  // ---- physics v2 (см. docs/PHYSICS_RESEARCH.md, «Changelog: physics v2») ----
  /** Модель шины по осям (компаунд + поправки развала/поверхности). */
  tireF: TireSpec;
  tireR: TireSpec;
  /** Холодное давление (бар избыточного), выставленное в гараже при T_SET_C. */
  pressF: number;
  pressR: number;
  /** μ-множитель давления при номинальной рабочей температуре — уже включён в muF/muR. */
  gripPressNomF: number;
  gripPressNomR: number;
  /** Температура воздуха, °C. */
  ambientC: number;
  /** Инерция мотора (коленвал + маховик + корзина), кг·м². */
  engineInertia: number;
  /** доля прижима на переднюю ось */
  aeroFront: number;
  /** Диф: преднатяг (Н·м) + коэффициенты рамп на газу / на сбросе. */
  diffPreload: number;
  diffKPower: number;
  diffKCoast: number;
  diffWelded: boolean;
  /** Доля Аккермана: 1 = 100 %, 0 = параллель, < 0 = анти. */
  ackermann: number;
  /** Статическое схождение на колесо, рад (+ = toe-in). */
  toeF: number;
  toeR: number;
  /** Кастор, рад. */
  caster: number;
  /** Высоты центров крена, м (могут уйти под землю при занижении). */
  rcF: number;
  rcR: number;
  /** Доля упругого поперечного переноса на передней оси (TLLTD). */
  rollShareF: number;
  /** Скорость переноса веса (1/с) — от демпферов. */
  transferRate: number;
  /** Зона схватывания сцепления по ходу отпускания педали. */
  clutchBite0: number;
  clutchBite1: number;
  /** Максимальная скорость поворота передних колёс от руля, рад/с (быстрая рейка у угол-китов). */
  steerRate: number;

  // ---- привод и аэро по машинам ----
  drive: Drive;
  /** AWD: статическая доля момента на перед (0 — подключаемый перед). */
  awdFront: number;
  /** AWD: межосевая вязкостная муфта, Н·м·с/рад (на колёсах) и её предел, Н·м. */
  awdCoupling: number;
  awdCap: number;
  /** AWD: мёртвая зона муфты, доля скорости задней оси. */
  awdDead: number;
  /** Передний диф (ведущий перед): преднатяг, рампы, сварка. */
  fDiffPreload: number;
  fDiffKPower: number;
  fDiffKCoast: number;
  fDiffWelded: boolean;
  /** Подъёмная сила кузова по осям, Н/(м/с)² = ½ρ·Cl·A (> 0 — разгружает ось). */
  liftF: number;
  liftR: number;
  /** Сопротивление качению f0 (доля веса) при нулевой скорости. */
  rollRes: number;
}

/** Плотность воздуха, кг/м³ (15 °C, уровень моря). */
export const RHO_AIR = 1.225;

/** Аэродинамическое сопротивление кузова в стоке, Н/(м/с)²: ½ρ·Cd·A. */
export function bodyDrag(car: CarSpec): number {
  return 0.5 * RHO_AIR * car.aero.cd * car.aero.area;
}

/** Параметры шины (нормированная Magic Formula с чувствительностью к нагрузке). */
export interface TireSpec {
  /** Номинальная нагрузка, Н. */
  Fz0: number;
  /** Чувствительность μ к нагрузке (Pacejka pDy2, < 0). */
  pDy2: number;
  /** Cα/Fz0 при Fz0, 1/рад. */
  kyN: number;
  /** Нагрузка (в Fz0), при которой Cα максимальна. */
  pKy2: number;
  /** Cκ/Fz, 1/ед. проскальзывания. */
  kxN: number;
  /** μx/μy — эллипс трения. */
  muXY: number;
  /** μ_скольж/μ_пик. */
  slide: number;
  /** Форма кривой: C из slide, B — пик при s = 1, CB — начальный наклон. */
  C: number;
  B: number;
  CB: number;
  /** Падение μ скольжения со скоростью скольжения, 1/(м/с). */
  vSlideK: number;
  /** Длины релаксации при Fz0, м. */
  sigY0: number;
  sigX0: number;
  /** Температурное окно поверхности протектора. */
  Topt: number;
  kCold: number;
  kHot: number;
  muTMin: number;
  /** Оптимальное горячее давление, бар; потеря μ на бар². */
  pOpt: number;
  kp: number;
}

type TireBase = Pick<TireSpec, "pDy2" | "kyN" | "kxN" | "slide" | "sigY0" | "Topt" | "kCold" | "kHot" | "muTMin" | "pOpt">;

/** Таблица компаундов: PHYSICS_RESEARCH §3 P0-1, P1-2, P1-3. */
const TIRE_BASE: Record<Compound, TireBase> = {
  street: { pDy2: -0.15, kyN: 22, kxN: 20, slide: 0.75, sigY0: 0.45, Topt: 65, kCold: 0.00004, kHot: 0.00006, muTMin: 0.85, pOpt: 2.35 },
  sport: { pDy2: -0.14, kyN: 26, kxN: 24, slide: 0.78, sigY0: 0.42, Topt: 85, kCold: 0.00006, kHot: 0.00006, muTMin: 0.8, pOpt: 2.25 },
  drift: { pDy2: -0.12, kyN: 19, kxN: 20, slide: 0.82, sigY0: 0.55, Topt: 100, kCold: 0.00005, kHot: 0.00004, muTMin: 0.82, pOpt: 2.4 },
  slick: { pDy2: -0.18, kyN: 31, kxN: 29, slide: 0.72, sigY0: 0.38, Topt: 95, kCold: 0.0001, kHot: 0.00008, muTMin: 0.7, pOpt: 1.85 },
  rain: { pDy2: -0.15, kyN: 20, kxN: 18, slide: 0.75, sigY0: 0.45, Topt: 45, kCold: 0.00004, kHot: 0.0001, muTMin: 0.75, pOpt: 2.3 },
  snow: { pDy2: -0.12, kyN: 16, kxN: 14, slide: 0.85, sigY0: 0.5, Topt: 5, kCold: 0.00002, kHot: 0.00012, muTMin: 0.7, pOpt: 2.3 },
};

/** Температура, при которой выставлено холодное давление (гараж), °C. */
export const T_SET_C = 20;
export const P_ATM = 1.013;
/** Опорное давление для жёсткости/релаксации, бар. */
export const P_REF = 2.2;

export function tireSpec(c: Compound, slideMul = 1, kyMul = 1, kxMul = 1): TireSpec {
  const t = TIRE_BASE[c];
  const slide = Math.min(0.97, Math.max(0.5, t.slide * slideMul));
  const C = 2 - (2 / Math.PI) * Math.asin(slide);
  const B = Math.tan(Math.PI / (2 * C));
  return {
    Fz0: 3500, pDy2: t.pDy2, kyN: t.kyN * kyMul, pKy2: 2.3, kxN: t.kxN * kxMul, muXY: 1.07,
    slide, C, B, CB: C * B, vSlideK: 0.006, sigY0: t.sigY0, sigX0: 0.15,
    Topt: t.Topt, kCold: t.kCold, kHot: t.kHot, muTMin: t.muTMin, pOpt: t.pOpt, kp: 0.12,
  };
}

/** Горячее давление по температуре каркаса (идеальный газ, ×0.75 на расширение шины). */
export function hotPressure(pCold: number, coreC: number): number {
  const pa = pCold + P_ATM;
  return pa * (1 + 0.75 * ((coreC + 273.15) / (T_SET_C + 273.15) - 1)) - P_ATM;
}

/** Множитель μ от отклонения горячего давления от оптимума. */
export function pressureGrip(t: TireSpec, pHot: number): number {
  const d = pHot - t.pOpt;
  return Math.max(0.7, 1 - t.kp * d * d);
}

/** Множитель μ от температуры поверхности протектора. */
export function tempGrip(t: TireSpec, surfC: number): number {
  const d = surfC - t.Topt;
  return Math.max(t.muTMin, 1 - (d < 0 ? t.kCold : t.kHot) * d * d);
}

const AMBIENT_C: Record<string, number> = { clear: 24, overcast: 17, rain: 13, snow: -4, fog: 11, night: 14, nightRain: 10 };

/** Инерция мотора по архитектуре (§3 P0-8), кг·м². */
export function engineInertiaOf(car: CarSpec, b: Build): number {
  const base = car.rotary ? 0.1 : car.cylinders >= 12 ? 0.24 : car.cylinders >= 8 ? 0.26 : car.cylinders >= 6 ? 0.18 : 0.15;
  // twin-plate корзины легче и обычно идут с облегчённым маховиком; Stage 3 — облегчённый маховик
  const clutch = { stock: 1, sport: 0.9, twin: 0.72 }[b.clutch];
  return base * clutch * (b.engine === 3 ? 0.88 : 1);
}

const DEG = Math.PI / 180;

/** @deprecated v1: форма кривой; в v2 C считается из TireSpec.slide. */
function compoundShape(c: Compound): number {
  // Чем ниже C, тем пологое падение зацепа после пика
  switch (c) {
    case "drift": return 1.22;
    case "street": return 1.35;
    case "sport": return 1.5;
    case "slick": return 1.62;
    case "rain": return 1.38;
    case "snow": return 1.3;
  }
}

export function powerMultiplier(car: CarSpec, b: Build): number {
  let m = 1;
  m *= [1, 1.12, 1.28, 1.55][b.engine];
  m *= [1, 1.18, 1.35][b.turbo];
  if (b.ecu) m *= 1.06;
  if (b.intake) m *= 1.04;
  if (b.intercooler) m *= car.turbo || b.turbo > 0 ? 1.05 : 1.02;
  m *= { stock: 1, sport: 1.03, straight: 1.06, popcorn: 1.05 }[b.exhaust];
  return m;
}

export function massMultiplier(b: Build): number {
  return [1, 0.96, 0.91][b.weight];
}

export function lockDegrees(car: CarSpec, b: Build): number {
  const kit = { stock: car.maxLock, street: Math.max(car.maxLock, 52), pro: Math.max(car.maxLock, 65) }[b.angleKit];
  return kit;
}

export function deriveParams(car: CarSpec, b: Build, t: Tune, weather: Weather): VehicleParams {
  const mass = car.massKg * massMultiplier(b) + kitMassKg(b);
  const L = car.wheelbase;
  const wf = car.weightFront;
  const a = L * (1 - wf);
  const bb = L * wf;
  const wideTrack = (b.widebody ? 0.16 : 0) + ({ stock: 0, wide: 0.06, xwide: 0.12 }[b.wheels]);
  const track = car.track + wideTrack;

  const avgH = (t.heightF + t.heightR) / 2;
  const cgHeight = Math.max(0.3, car.cgHeight + avgH / 1000);
  const bottomOut = Math.max(0, (-Math.min(t.heightF, t.heightR) - 45) / 25);

  const hp = car.powerHp * powerMultiplier(car, b);
  const powerW = hp * 745.7;
  const redline = car.redline + (b.ecu ? 300 : 0);
  // пиковый момент: как раньше, мощность = паспорт при 0.85 отсечки и форме 0.92 (POWER_FRAC = 0.782).
  // Кривая момента выше ~0.75 отсечки ограничена постоянной мощностью (см. torqueShape), поэтому пик мощности
  // по кривой ровно паспортный, а момент на низах/середине — прежний (BUG-07: было +11% на верхах).
  const wRed = (redline * 2 * Math.PI) / 60;
  const peakTorque = powerW / (wRed * POWER_FRAC);

  const surface = SURFACE_GRIP[weather.surface];
  const wheelGrip = { stock: 1, wide: 1.05, xwide: 1.09 }[b.wheels];
  // Качество демпфирования на неровностях (дорожная текстура пока не моделируется) — оставлено как малый множитель.
  const susGrip = { stock: 0.97, coilover: 1.0, pro: 1.02 }[b.suspension];

  // ---- Подвеска → угловые жёсткости осей → распределение поперечного переноса (§3 P0-3) ----
  // Баланс теперь получается из переноса веса + чувствительности шины к нагрузке, а не из множителей μ.
  const adjustable = b.suspension !== "stock";
  const sF = adjustable ? t.springF : 0.4;
  const sR = adjustable ? t.springR : 0.4;
  const arbF = b.suspension === "pro" ? t.arbF : 0.4;
  const arbR = b.suspension === "pro" ? t.arbR : 0.4;
  // жёсткость колеса, Н/м: перед strut MR 0.95, зад многорычажка MR 0.7; сток — мягкие заводские пружины
  const kwF = adjustable ? (4 + 10 * sF) * 9810 * 0.9 : 24000;
  const kwR = adjustable ? (3 + 9 * sR) * 9810 * 0.49 : 20000;
  const RAD_PER_DEG = 180 / Math.PI;
  const KarbF = (b.suspension === "pro" ? arbF * 1800 : 600) * RAD_PER_DEG; // Н·м/рад
  const KarbR = (b.suspension === "pro" ? arbR * 900 : 300) * RAD_PER_DEG;
  const Kf = (kwF * track * track) / 2 + KarbF;
  const Kr = (kwR * track * track) / 2 + KarbR;
  const rollShareF = Kf / (Kf + Kr);
  // центры крена: strut при занижении опускается ≈ 1.7·X, многорычажка ≈ 1.0·X
  const rcF = Math.max(-0.08, 0.06 - 1.7 * Math.max(0, -t.heightF / 1000));
  const rcR = Math.max(-0.05, 0.1 - 1.0 * Math.max(0, -t.heightR / 1000));
  const transferRate = adjustable ? 8 + 14 * t.damper : 10;

  // Развал (P1-1 пока упрощённо — множители μ/жёсткости)
  const camF = b.suspension === "pro" ? t.camberF : -1;
  const camR = b.suspension === "pro" ? t.camberR : -0.5;
  const camberFrontGain = 1 + 0.035 * Math.exp(-Math.pow((camF + 4.5) / 2.5, 2)) - 0.012 * Math.max(0, -camF - 6);
  const camberRearLat = 1 + 0.01 * -camR;
  const camberRearLong = 1 - 0.035 * -camR;

  // Шины: компаунд + поверхность (мокро — кривая за пиком падает сильнее)
  const slideMul = weather.surface === "wet" ? 0.9 : weather.surface === "snow" ? 1.08 : 1;
  const tireF = tireSpec(b.tireF, slideMul);
  const tireR = tireSpec(b.tireR, slideMul, 1, camberRearLong);

  // Давление: μ при номинальной рабочей температуре каркаса — для UI/PI; в физике множитель динамический.
  const pF = t.pressureF;
  const pR = t.pressureR;
  const gripPressNomF = pressureGrip(tireF, hotPressure(pF, tireF.Topt - 15));
  const gripPressNomR = pressureGrip(tireR, hotPressure(pR, tireR.Topt - 15));

  const wideBodyR = b.widebody ? 1.03 : 1;
  const bottom = 1 - bottomOut * 0.06;
  const muF = surface[b.tireF] * wheelGrip * susGrip * camberFrontGain * gripPressNomF * bottom;
  const muR = surface[b.tireR] * wheelGrip * susGrip * camberRearLat * gripPressNomR * wideBodyR * bottom;

  /** @deprecated v1: B-коэффициенты; физика v2 берёт жёсткость из tireF/tireR. */
  const stiffF = 9.5 * (1 + (pF - 2.2) * 0.12) * (1 - t.toeF * 0.15);
  const stiffR = 10 * (1 + (pR - 2.2) * 0.12) * camberRearLong;

  // Диф: преднатяг + рампы (§3 P0-6). diffLock/diffCoast оставлены для совместимости (UI/старый код).
  const diffLock = { open: 0.1, oneHalf: 0.6, twoWay: 0.75, welded: 1 }[b.diff];
  const diffCoastBase = { open: 0.05, oneHalf: 0.3, twoWay: 0.75, welded: 1 }[b.diff];
  const diffCoast = Math.min(1, diffCoastBase + t.diffPreload * 0.25);
  const buildPreload = b.diff === "open" ? 8 : 20 + 180 * t.diffPreload;
  const buildKPower = { open: 0, oneHalf: 0.65, twoWay: 0.75, welded: 0 }[b.diff];
  const buildKCoast = { open: 0, oneHalf: 0.3, twoWay: 0.75, welded: 0 }[b.diff];
  // деталь «диф» ставится на ведущую ось: у переднего привода — вперёд, у полного — назад
  // (перед у полного привода — заводской мягкий LSD: преднатяг ~30 Н·м, рампы 0.25/0.1)
  const fwd = car.drive === "FWD";
  const diffPreload = fwd ? 8 : buildPreload;
  const diffKPower = fwd ? 0 : buildKPower;
  const diffKCoast = fwd ? 0 : buildKCoast;
  const fDiffPreload = fwd ? buildPreload : 30;
  const fDiffKPower = fwd ? buildKPower : 0.25;
  const fDiffKCoast = fwd ? buildKCoast : 0.1;
  const fDiffWelded = fwd && b.diff === "welded";

  const clutchCap = peakTorque * { stock: 1.3, sport: 1.8, twin: 2.4 }[b.clutch];
  const [clutchBite0, clutchBite1] = { stock: [0.25, 0.65], sport: [0.35, 0.6], twin: [0.42, 0.55] }[b.clutch];

  const lock = lockDegrees(car, b);
  const turbo = car.turbo || b.turbo > 0;
  const turboLagBase = b.turbo === 2 ? 0.8 : b.turbo === 1 ? 0.4 : car.turbo ? 0.35 : 0;
  const turboLag = turboLagBase * (b.exhaust === "popcorn" ? 0.7 : 1);
  const spoolRpm = b.turbo === 2 ? 4800 : b.turbo === 1 ? 3500 : 3200;
  const turboBoost = turbo ? 0.25 + b.turbo * 0.08 : 0;

  const wingDf = { none: 0.05, duck: 0.35, gt: 1.1 }[b.wing];
  const kitDf = atelier(b.bumperF).downF;
  const downforce = wingDf + kitDf;
  // сплиттер давит перед, крыло — в основном зад
  const aeroFront = (wingDf * 0.3 + kitDf) / downforce;
  // кузов: ½ρ·Cd·A и подъёмная сила по осям из паспорта машины; крыло/расширители/обвес — надбавки сверху
  const drag = bodyDrag(car) + (b.wing === "gt" ? 0.08 : 0) + (b.widebody ? 0.03 : 0) + atelier(b.bumperF).dragF;
  const qA = 0.5 * RHO_AIR * car.aero.area;
  const liftF = qA * car.aero.clF;
  const liftR = qA * car.aero.clR;
  const awd = car.drive === "AWD" ? car.awd ?? { front: 0.4, coupling: 60, cap: 1000 } : null;

  return {
    mass, inertia: mass * (a * a + bb * bb) * 0.55, wheelbase: L, a, b: bb, track, cgHeight,
    powerW, peakTorque, redline, idle: 900,
    gears: car.gears, finalDrive: car.finalDrive * t.finalDrive, wheelRadius: 0.31,
    muF, muR, stiffF, stiffR, shapeF: compoundShape(b.tireF), shapeR: compoundShape(b.tireR),
    maxLock: lock * DEG, diffLock, diffCoast, clutchCap,
    hydro: b.handbrake === "hydro", handbrakeLock: b.handbrake === "hydro" ? 1 : 0.65,
    brakeForce: mass * 9.81 * 1.05, brakeBias: t.brakeBias,
    downforce, drag, aeroFront,
    turboBoost, turboLag, spoolRpm,
    popcorn: b.exhaust === "popcorn",
    pops: { stock: 0, sport: 0.05, straight: 0.3, popcorn: 1 }[b.exhaust],
    yawResponse: 1 + (adjustable ? (t.damper - 0.4) * 0.25 : 0) - t.toeF * 0.3,
    selfAlign: 0.4 + (t.caster - 4) * 0.12,
    rollStiffness: 0.4 + (sF + sR) * 0.3 + (arbF + arbR) * 0.2,
    bottomOut,
    hp,
    tireF, tireR, pressF: pF, pressR: pR, gripPressNomF, gripPressNomR,
    ambientC: AMBIENT_C[weather.id] ?? 20,
    engineInertia: engineInertiaOf(car, b),
    diffPreload, diffKPower, diffKCoast, diffWelded: !fwd && b.diff === "welded",
    ackermann: -0.3 + 1.3 * t.ackermann,
    toeF: t.toeF * DEG, toeR: t.toeR * DEG, caster: t.caster * DEG,
    rcF, rcR, rollShareF, transferRate,
    clutchBite0, clutchBite1,
    steerRate: { stock: 9.5, street: 11, pro: 12 }[b.angleKit],
    drive: car.drive,
    awdFront: awd ? Math.min(0.6, Math.max(0, awd.front)) : 0,
    awdCoupling: awd ? awd.coupling : 0,
    awdCap: awd ? awd.cap : 0,
    awdDead: awd ? awd.dead ?? 0 : 0,
    fDiffPreload, fDiffKPower, fDiffKCoast, fDiffWelded,
    liftF, liftR,
    rollRes: 0.01,
  };
}

/** Индекс производительности 100..999 и класс. */
export function performanceIndex(car: CarSpec, b: Build, t: Tune, weather: Weather): { pi: number; cls: "D" | "C" | "B" | "A" | "S" } {
  const p = deriveParams(car, b, t, weather);
  const pw = p.hp / (p.mass / 1000); // л.с. на тонну
  const grip = (p.muF + p.muR) / 2;
  const lock = (p.maxLock / DEG - 35) / 30;
  const pi = Math.round(Math.min(999, Math.max(100, 120 + pw * 1.25 + (grip - 1) * 900 + lock * 60 + (p.clutchCap / p.peakTorque - 1.3) * 40)));
  const cls: "D" | "C" | "B" | "A" | "S" = pi >= 850 ? "S" : pi >= 700 ? "A" : pi >= 550 ? "B" : pi >= 400 ? "C" : "D";
  return { pi, cls };
}

/** Пик мощности в долях peakTorque·ω_отсечки (исторически: 0.85 отсечки × форма 0.92). */
const POWER_FRAC = 0.85 * 0.92;

/** Форма кривой момента (доля peakTorque) от x = rpm / отсечка. */
function torqueShape(x: number): number {
  // мягкая кривая: подъём, плато около 0.6–0.8, спад к отсечке
  const shape = Math.max(0.3, 0.55 + 0.5 * Math.sin(Math.min(1, x / 0.72) * Math.PI * 0.5) - Math.max(0, x - 0.8) * 0.9);
  // верха: не больше паспортной мощности (момент ∝ 1/обороты) — так кривая не обгоняет паспорт (BUG-07)
  return x > 0 ? Math.min(shape, POWER_FRAC / x) : shape;
}

export function engineTorqueAt(p: VehicleParams, rpm: number): number {
  const x = Math.min(1.08, Math.max(0, rpm / p.redline));
  return p.peakTorque * torqueShape(x);
}
