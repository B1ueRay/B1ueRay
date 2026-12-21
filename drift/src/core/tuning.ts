import type { CarSpec } from "../data/cars";
import type { Build, Tune, Compound } from "../data/parts";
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
  yawResponse: number;
  selfAlign: number; // помощь кастора
  rollStiffness: number;
  bottomOut: number;
  hp: number;
  steerPull?: number;
}

const DEG = Math.PI / 180;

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
  const mass = car.massKg * massMultiplier(b);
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
  // пиковый момент: мощность на ~0.85 отсечки и коэффициент формы кривой 0.92
  const wPeak = (redline * 0.85 * 2 * Math.PI) / 60;
  const peakTorque = powerW / (wPeak * 0.92);

  const surface = SURFACE_GRIP[weather.surface];
  const wheelGrip = { stock: 1, wide: 1.05, xwide: 1.09 }[b.wheels];
  const susGrip = { stock: 0.97, coilover: 1.0, pro: 1.02 }[b.suspension];

  // Пружины/стабилизаторы: перераспределение баланса
  const adjustable = b.suspension !== "stock";
  const sF = adjustable ? t.springF : 0.4;
  const sR = adjustable ? t.springR : 0.4;
  const arbF = b.suspension === "pro" ? t.arbF : 0.4;
  const arbR = b.suspension === "pro" ? t.arbR : 0.4;
  const balance = (sF - sR) * 0.04 + (arbF - arbR) * 0.06; // + = перед теряет, зад получает
  const stiffLoss = 1 - 0.05 * ((sF + sR) / 2 - 0.4);

  // Развал
  const camF = b.suspension === "pro" ? t.camberF : -1;
  const camR = b.suspension === "pro" ? t.camberR : -0.5;
  const camberFrontGain = 1 + 0.035 * Math.exp(-Math.pow((camF + 4.5) / 2.5, 2)) - 0.012 * Math.max(0, -camF - 6);
  const camberRearLat = 1 + 0.01 * -camR;
  const camberRearLong = 1 - 0.035 * -camR;

  // Высота: рейк
  const rake = adjustable ? t.heightR - t.heightF : 0;
  const rakeF = rake * 0.0006;
  const rakeR = -rake * 0.0008;

  // Давление: ниже давление → больше зацепа, мягче отклик
  const pF = t.pressureF;
  const pR = t.pressureR;
  const pressGripF = 1 + (2.2 - pF) * 0.05;
  const pressGripR = 1 + (2.2 - pR) * 0.06;

  const wideBodyR = b.widebody ? 1.03 : 1;
  const toeStability = t.toeR * 0.05; // схождение зада → стабильность
  const muF = surface[b.tireF] * wheelGrip * susGrip * stiffLoss * camberFrontGain * pressGripF * (1 - balance + rakeF) * (1 - bottomOut * 0.06);
  const muR = surface[b.tireR] * wheelGrip * susGrip * stiffLoss * camberRearLat * pressGripR * wideBodyR * (1 + balance + rakeR + toeStability) * (1 - bottomOut * 0.06);

  const stiffF = 9.5 * (1 + (pF - 2.2) * 0.12) * (1 - t.toeF * 0.15);
  const stiffR = 10 * (1 + (pR - 2.2) * 0.12) * camberRearLong;

  const diffLock = { open: 0.1, oneHalf: 0.6, twoWay: 0.75, welded: 1 }[b.diff];
  const diffCoastBase = { open: 0.05, oneHalf: 0.3, twoWay: 0.75, welded: 1 }[b.diff];
  const diffCoast = Math.min(1, diffCoastBase + t.diffPreload * 0.25);

  const clutchCap = peakTorque * { stock: 1.3, sport: 1.8, twin: 2.4 }[b.clutch];

  const lock = lockDegrees(car, b);
  const turbo = car.turbo || b.turbo > 0;
  const turboLagBase = b.turbo === 2 ? 0.8 : b.turbo === 1 ? 0.4 : car.turbo ? 0.35 : 0;
  const turboLag = turboLagBase * (b.exhaust === "popcorn" ? 0.7 : 1);
  const spoolRpm = b.turbo === 2 ? 4800 : b.turbo === 1 ? 3500 : 3200;
  const turboBoost = turbo ? 0.25 + b.turbo * 0.08 : 0;

  const downforce = { none: 0.05, duck: 0.35, gt: 1.1 }[b.wing];
  const drag = 0.42 + (b.wing === "gt" ? 0.08 : 0) + (b.widebody ? 0.03 : 0);

  return {
    mass, inertia: mass * (a * a + bb * bb) * 0.55, wheelbase: L, a, b: bb, track, cgHeight,
    powerW, peakTorque, redline, idle: 900,
    gears: car.gears, finalDrive: car.finalDrive * t.finalDrive, wheelRadius: 0.31,
    muF, muR, stiffF, stiffR, shapeF: compoundShape(b.tireF), shapeR: compoundShape(b.tireR),
    maxLock: lock * DEG, diffLock, diffCoast, clutchCap,
    hydro: b.handbrake === "hydro", handbrakeLock: b.handbrake === "hydro" ? 1 : 0.65,
    brakeForce: mass * 9.81 * 1.05, brakeBias: t.brakeBias,
    downforce, drag,
    turboBoost, turboLag, spoolRpm,
    popcorn: b.exhaust === "popcorn",
    pops: { stock: 0, sport: 0.05, straight: 0.3, popcorn: 1 }[b.exhaust],
    yawResponse: 1 + (adjustable ? (t.damper - 0.4) * 0.25 : 0) - t.toeF * 0.3,
    selfAlign: 0.4 + (t.caster - 4) * 0.12,
    rollStiffness: 0.4 + (sF + sR) * 0.3 + (arbF + arbR) * 0.2,
    bottomOut,
    hp,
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

export function engineTorqueAt(p: VehicleParams, rpm: number): number {
  const x = Math.min(1.08, Math.max(0, rpm / p.redline));
  // мягкая кривая: подъём, плато около 0.6–0.8, спад к отсечке
  const shape = 0.55 + 0.5 * Math.sin(Math.min(1, x / 0.72) * Math.PI * 0.5) - Math.max(0, x - 0.8) * 0.9;
  return p.peakTorque * Math.max(0.3, shape);
}
