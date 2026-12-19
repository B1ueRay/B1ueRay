import { engineTorqueAt, type VehicleParams } from "./tuning";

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

export interface CarState {
  x: number;
  z: number;
  yaw: number;
  vx: number;
  vz: number;
  r: number;
  delta: number;
  engineW: number;
  wL: number;
  wR: number;
  gear: number; // -1 R, 0 N, 1..n
  shiftTimer: number;
  boost: number;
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
}

export const G = 9.81;
const JE = 0.2;
const JW = 1.1;
const SR_PEAK = 0.1;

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

export function createState(x: number, z: number, yaw: number, p: VehicleParams): CarState {
  return {
    x, z, yaw, vx: 0, vz: 0, r: 0, delta: 0,
    engineW: (p.idle * 2 * Math.PI) / 60, wL: 0, wR: 0, gear: 1, shiftTimer: 0, boost: 0,
    ax: 0, ay: 0, speed: 0, slipDeg: 0, rpm: p.idle, limiter: false, smokeL: 0, smokeR: 0, frontSlip: 0,
    throttle: 0, popQueue: 0, rng: 0x9e3779b9,
  };
}

function pacejka(sigma: number, C: number): number {
  const B = Math.tan(Math.PI / (2 * C));
  return Math.sin(C * Math.atan(B * sigma));
}

/** Комбинированное скольжение: возвращает [Fx, Fy] в осях колеса. */
export function tireForce(sr: number, alpha: number, Fz: number, mu: number, stiff: number, C: number): [number, number] {
  const aPk = 1 / stiff;
  const sx = sr / SR_PEAK;
  const sy = alpha / aPk;
  const s = Math.hypot(sx, sy);
  if (s < 1e-6) return [0, 0];
  const F = mu * Fz * pacejka(s, C);
  return [(F * sx) / s, (-F * sy) / s];
}

function gearRatio(p: VehicleParams, gear: number): number {
  if (gear === 0) return 0;
  if (gear < 0) return -3.4 * p.finalDrive;
  return p.gears[gear - 1] * p.finalDrive;
}

const RPM = 60 / (2 * Math.PI);

export function step(p: VehicleParams, s: CarState, inp: DriveInput, dt: number, as: Assists, env: { gripF: number; gripR: number } = { gripF: 1, gripR: 1 }): void {
  const sub = 8;
  const h = dt / sub;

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

  // --- руль ---
  const uLocal = s.vx * Math.sin(s.yaw) + s.vz * Math.cos(s.yaw);
  const vLocal = s.vx * Math.cos(s.yaw) - s.vz * Math.sin(s.yaw);
  const speed = Math.hypot(s.vx, s.vz);
  const beta = speed > 2 ? Math.atan2(vLocal, Math.abs(uLocal)) : 0;
  const assistK = Math.min(1, as.countersteer * 0.85 + (p.selfAlign - 0.4) * 0.12);
  const inputDelta = -inp.steer * p.maxLock + (p.steerPull ?? 0);
  let target = inputDelta + assistK * beta * (1 - Math.abs(inp.steer) * 0.5);
  target = Math.max(-p.maxLock, Math.min(p.maxLock, target));
  const steerRate = 5.5 + p.selfAlign * 2;
  const dSteer = target - s.delta;
  s.delta += Math.sign(dSteer) * Math.min(Math.abs(dSteer), steerRate * dt);

  const idleW = p.idle / RPM;
  const redW = p.redline / RPM;

  // --- турбо ---
  if (p.turboBoost > 0) {
    const rpm = s.engineW * RPM;
    const spool = Math.min(1, Math.max(0, (rpm - p.spoolRpm * 0.7) / (p.spoolRpm * 0.6)));
    const tgt = throttle * spool;
    const lag = Math.max(0.05, p.turboLag);
    const keepWarm = p.popcorn ? 0.45 : 0;
    const t2 = Math.max(tgt, keepWarm * spool * s.boost);
    s.boost += (t2 - s.boost) * Math.min(1, dt / lag);
  }

  let smokeL = 0;
  let smokeR = 0;
  let frontSlip = 0;
  let limiter = false;

  for (let i = 0; i < sub; i++) {
    const sy = Math.sin(s.yaw);
    const cy = Math.cos(s.yaw);
    const u = s.vx * sy + s.vz * cy; // вперёд
    const v = s.vx * cy - s.vz * sy; // вбок (+x локальная)
    const uAbs = Math.max(Math.abs(u), 0.5);

    // нагрузки
    const m = p.mass;
    const L = p.wheelbase;
    const df = p.downforce * u * u;
    let FzF = (m * G * p.b) / L - (m * s.ax * p.cgHeight) / L + df * 0.3;
    let FzR = (m * G * p.a) / L + (m * s.ax * p.cgHeight) / L + df * 0.7;
    FzF = Math.max(0.15 * m * G, FzF);
    FzR = Math.max(0.15 * m * G, FzR);
    const latTransfer = Math.max(-FzR * 0.9, Math.min(FzR * 0.9, (m * s.ay * p.cgHeight) / p.track * 0.5));
    // ay > 0 → центростремительное к +x → нагружено колесо со стороны −x (правое по нашей схеме: wR на x = −tw/2)
    const FzWL = Math.max(50, FzR / 2 - latTransfer / 2); // колесо на +x
    const FzWR = Math.max(50, FzR / 2 + latTransfer / 2); // колесо на −x

    // --- перед ---
    const vxf = v + s.r * p.a;
    const vzf = u;
    const cd = Math.cos(s.delta);
    const sd = Math.sin(s.delta);
    const latW = vxf * cd - vzf * sd;
    const lonW = vxf * sd + vzf * cd;
    const alphaF = Math.atan2(latW, Math.max(Math.abs(lonW), 0.5));
    const brakeF = brake * p.brakeBias;
    const srF = -Math.sign(lonW) * Math.min(1, brakeF * 0.35 + brake * 0.02);
    const [fxF0, fyF] = tireForce(srF, alphaF, FzF, p.muF * env.gripF, p.stiffF, p.shapeF);
    const fxF = Math.abs(lonW) < 0.3 ? -lonW * m * 2 * brakeF : fxF0;
    frontSlip = Math.max(frontSlip, Math.abs(alphaF));
    const FfLocX = fxF * sd + fyF * cd;
    const FfLocZ = fxF * cd - fyF * sd;

    // --- двигатель и сцепление ---
    const gr = gearRatio(p, s.gear);
    let c = 1 - inp.clutch;
    if (s.gear === 0 || s.shiftTimer > 0) c = 0;
    if (p.hydro && inp.handbrake > 0.3) c = 0;
    const antiStall = Math.min(1, Math.max(0, (s.engineW - idleW) / (1500 / RPM)));
    c *= antiStall;
    const wCarrier = (s.wL + s.wR) / 2;
    const rpmNow = s.engineW * RPM;
    let Teng: number;
    limiter = limiter || rpmNow >= p.redline;
    if (rpmNow >= p.redline) Teng = -p.peakTorque * 0.25;
    else {
      const full = engineTorqueAt(p, rpmNow) * (1 + p.turboBoost * s.boost);
      const engBrake = p.peakTorque * (0.08 + 0.12 * (rpmNow / p.redline));
      const thr = s.shiftTimer > 0 ? 0 : throttle;
      Teng = thr * full - (1 - thr) * engBrake;
      if (s.engineW < idleW) Teng += (idleW - s.engineW) * 2.5;
    }
    let Tc = 0;
    if (gr !== 0 && c > 0) {
      const d = s.engineW - gr * wCarrier;
      const cap = p.clutchCap * c;
      Tc = d / (h * (1 / JE + (gr * gr) / (2 * JW)));
      Tc = Math.max(-cap, Math.min(cap, Tc));
    }
    s.engineW += (h * (Teng - Tc)) / JE;
    s.engineW = Math.max(idleW * 0.6, Math.min(redW * 1.04, s.engineW));

    // --- диф ---
    const Td = Tc * gr * 0.92;
    let TL = Td / 2;
    let TR = Td / 2;
    const dw = s.wL - s.wR;
    const onThrottle = Td * Math.sign(gr || 1) > 0;
    const cap = p.diffLock >= 1 ? 1e6 : (onThrottle ? p.diffLock * Math.abs(Td) : p.diffCoast * (Math.abs(Td) + 250)) + p.diffCoast * 150;
    const Tl = Math.max(-cap, Math.min(cap, dw / (h * (2 / JW))));
    TL -= Tl;
    TR += Tl;

    // --- зад: два колеса ---
    const halfT = p.track / 2;
    const uL = u - s.r * halfT; // колесо на +x
    const uR = u + s.r * halfT;
    const vRear = v - s.r * p.b;
    const brakeR = brake * (1 - p.brakeBias);
    const hb = inp.handbrake * p.handbrakeLock;
    const Tb = brakeR * p.brakeForce * p.wheelRadius * 0.5 + hb * 3200;

    const wheel = (w: number, uw: number, Fz: number, Tdrive: number): [number, number, number] => {
      const alpha = Math.atan2(vRear, Math.max(Math.abs(uw), 0.5));
      const fx = (ww: number) => {
        const sr = (ww * p.wheelRadius - uw) / Math.max(Math.abs(uw), 3);
        return tireForce(Math.max(-1.5, Math.min(3, sr)), alpha, Fz, p.muR * env.gripR, p.stiffR, p.shapeR);
      };
      const [f0] = fx(w);
      const eps = 0.05;
      const [f1] = fx(w + eps);
      const dfdw = Math.max(0, (f1 - f0) / eps);
      let wn = w + (h * (Tdrive - f0 * p.wheelRadius)) / (JW + h * p.wheelRadius * dfdw);
      if (Tb > 0) {
        const dwB = (Tb * h) / JW;
        wn = Math.abs(wn) <= dwB ? 0 : wn - Math.sign(wn) * dwB;
      }
      const [fxN, fyN] = fx(wn);
      return [wn, fxN, fyN];
    };
    const [wLn, fxL, fyL] = wheel(s.wL, uL, FzWL, TL);
    const [wRn, fxR, fyR] = wheel(s.wR, uR, FzWR, TR);
    s.wL = wLn;
    s.wR = wRn;
    const srL = (s.wL * p.wheelRadius - uL) / Math.max(Math.abs(uL), 3);
    const srR = (s.wR * p.wheelRadius - uR) / Math.max(Math.abs(uR), 3);
    const aR = Math.abs(Math.atan2(vRear, uAbs));
    const slideFactor = Math.max(0, aR - 0.12) * 2.2;
    smokeL = Math.max(smokeL, Math.min(1, Math.max(0, Math.abs(srL) - 0.15) * 2 + slideFactor) * Math.min(1, speed / 4 + Math.abs(srL)));
    smokeR = Math.max(smokeR, Math.min(1, Math.max(0, Math.abs(srR) - 0.15) * 2 + slideFactor) * Math.min(1, speed / 4 + Math.abs(srR)));

    // --- суммы сил в локальных осях ---
    const drag = -p.drag * u * Math.abs(u) - 0.015 * m * G * Math.max(-1, Math.min(1, u));
    const latDrag = -0.6 * v * Math.abs(v);
    let Fx = FfLocX + fyL + fyR + latDrag; // боковая (+x)
    let Fz = FfLocZ + fxL + fxR + drag; // продольная
    let tau = p.a * FfLocX - p.b * (fyL + fyR) - halfT * fxL + halfT * fxR;

    // стабилизация
    if (as.stability > 0) tau -= s.r * p.inertia * 1.2 * as.stability;

    // малые скорости: гасим дребезг
    if (speed < 1.2 && throttle < 0.05) {
      Fx -= v * m * 3;
      Fz -= (brake > 0.05 || inp.handbrake > 0.05 ? 3 : 0.6) * u * m;
      tau -= s.r * p.inertia * 4;
    }

    s.ax = s.ax + (Fz / m - s.ax) * Math.min(1, h * 12);
    s.ay = s.ay + (Fx / m - s.ay) * Math.min(1, h * 12);

    const wx = Fx * cy + Fz * sy;
    const wz = -Fx * sy + Fz * cy;
    s.vx += (wx / m) * h;
    s.vz += (wz / m) * h;
    s.r += (tau / (p.inertia / p.yawResponse)) * h;
    s.yaw += s.r * h;
    s.x += s.vx * h;
    s.z += s.vz * h;
  }

  // --- телеметрия ---
  const u = s.vx * Math.sin(s.yaw) + s.vz * Math.cos(s.yaw);
  const v = s.vx * Math.cos(s.yaw) - s.vz * Math.sin(s.yaw);
  s.speed = Math.hypot(s.vx, s.vz);
  s.slipDeg = s.speed > 1.5 ? (Math.atan2(Math.abs(v), u) * 180) / Math.PI : 0;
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
