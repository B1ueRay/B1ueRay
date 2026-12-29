import { describe, expect, it } from "vitest";
import { CARS, carById } from "../src/data/cars";
import { STOCK_BUILD, STOCK_TUNE, type Build, type Tune } from "../src/data/parts";
import { WEATHERS, weatherById } from "../src/data/world";
import { deriveParams, hotPressure, pressureGrip, tireSpec } from "../src/core/tuning";
import { createState, step, tirePeakMu, RL, PHYS_DT, type CarState, type DriveInput } from "../src/core/physics";
import { PRO_TUNE, proBuild } from "../src/core/game";

const idle: DriveInput = { steer: 0, throttle: 0, brake: 0, handbrake: 0, clutch: 0 };
const MANUAL = { countersteer: 0, stability: 0, autoGearbox: false };
const dt = PHYS_DT;

function setup(carId: string, b: Build, t: Tune = STOCK_TUNE) {
  const p = deriveParams(carById(carId), b, t, weatherById("clear"));
  return { p, s: createState(0, 0, 0, p) };
}
const lat = (s: CarState) => s.vx * Math.cos(s.yaw) - s.vz * Math.sin(s.yaw);
const fwd = (s: CarState) => s.vx * Math.sin(s.yaw) + s.vz * Math.cos(s.yaw);

describe("physics v2 — шина", () => {
  it("чувствительность к нагрузке: больше Fz → ниже μ", () => {
    const t = tireSpec("street");
    const mu2 = tirePeakMu(t, 2000);
    const mu35 = tirePeakMu(t, 3500);
    const mu5 = tirePeakMu(t, 5000);
    expect(mu2).toBeGreaterThan(mu35);
    expect(mu35).toBeGreaterThan(mu5);
    // pDy2 = −0.15: на +43 % нагрузки μ падает ≈ на 6 %
    expect(mu5 / mu35).toBeGreaterThan(0.9);
    expect(mu5 / mu35).toBeLessThan(0.97);
    // μ скольжения / пик = slide (0.75 у уличной) — хвост кривой
    expect(t.C).toBeCloseTo(2 - (2 / Math.PI) * Math.asin(0.75), 6);
  });

  it("перенос веса между колёсами оси снижает суммарный зацеп оси", () => {
    const t = tireSpec("drift");
    const even = 2 * tirePeakMu(t, 3500) * 3500;
    const split = tirePeakMu(t, 5000) * 5000 + tirePeakMu(t, 2000) * 2000;
    expect(split).toBeLessThan(even);
  });

  it("релаксация: боковая сила нарастает с пройденным путём, а не мгновенно", () => {
    const { p, s } = setup("hoshiS5", STOCK_BUILD);
    s.vz = 15; // едем прямо 15 м/с
    s.wL = s.wR = s.wFL = s.wFR = 15 / p.wheelRadius;
    s.gear = 0;
    s.vx = 1.5; // внезапный боковой снос (yaw = 0 → +x локально): tan α_уст ≈ 0.1
    step(p, s, idle, dt, MANUAL);
    const early = s.tanA[RL];
    for (let i = 0; i < 2; i++) step(p, s, idle, dt, MANUAL);
    const later = s.tanA[RL];
    const steady = lat(s) / fwd(s);
    // за 1 шаг машина проехала 0.125 м ≪ σ ≈ 0.45 м → накоплено лишь ~25 % увода
    expect(early).toBeGreaterThan(0);
    expect(early).toBeLessThan(0.4 * 0.1);
    expect(later).toBeGreaterThan(early);
    expect(later).toBeLessThan(steady * 1.05);
  });

  it("стоянка на тормозе: шина-«пружина» не дрожит и не ползёт", () => {
    const { p, s } = setup("hoshiS5", STOCK_BUILD);
    for (let i = 0; i < 120 * 3; i++) step(p, s, { ...idle, throttle: i < 120 ? 0.6 : 0, brake: i < 120 ? 0 : 1 }, dt, MANUAL);
    const x0 = s.x;
    const z0 = s.z;
    for (let i = 0; i < 120 * 5; i++) step(p, s, { ...idle, brake: 1 }, dt, MANUAL);
    expect(Math.hypot(s.x - x0, s.z - z0)).toBeLessThan(0.01);
    expect(s.speed).toBeLessThan(0.01);
  });

  it("температура и давление: шина греется в заносе, горячее перекачанное давление снижает μ", () => {
    const b: Build = { ...STOCK_BUILD, diff: "welded", angleKit: "street", tireR: "drift" };
    const { p, s } = setup("hoshiS5", b);
    const t0 = s.tireTs[RL];
    const p0 = s.tireP[RL];
    for (let i = 0; i < 120 * 6; i++) {
      const t = i / 120;
      s.gear = t < 2.5 ? 1 : 2;
      step(p, s, { ...idle, throttle: t < 3 ? 0.8 : 1, steer: t > 3 ? 0.6 : 0, handbrake: t > 3 && t < 3.3 ? 1 : 0 }, dt, MANUAL);
    }
    expect(s.tireTs[RL]).toBeGreaterThan(t0 + 15);
    expect(s.tireP[RL]).toBeGreaterThan(p0);
    const tr = tireSpec("drift");
    expect(pressureGrip(tr, hotPressure(3.0, 90))).toBeLessThan(pressureGrip(tr, hotPressure(2.1, 90)));
  });
});

describe("physics v2 — установившийся дрифт", () => {
  it("сварка: угол держится стабильно (водитель: руль по скорости передней оси, газ по углу)", () => {
    const b: Build = { ...STOCK_BUILD, diff: "welded", clutch: "sport", angleKit: "street", tireR: "drift" };
    const { p, s } = setup("hoshiS5", b);
    let integ = 0.4;
    let prev = 0;
    const slips: number[] = [];
    let v0 = 0;
    for (let i = 0; i < 12 * 120; i++) {
      const t = i / 120;
      s.gear = t < 2.5 ? 1 : 3;
      let inp: DriveInput;
      if (t < 4) inp = { ...idle, throttle: Math.max(0, Math.min(1, (14 - s.speed) * 0.4)) };
      else if (t < 4.4) inp = { ...idle, throttle: 1, steer: 1 };
      else {
        const betaF = Math.atan2(lat(s) + s.r * p.a, Math.abs(fwd(s)));
        const e = 32 - s.slipDeg;
        const ds = (s.slipDeg - prev) * 120;
        integ = Math.max(0, Math.min(1, integ + e * 0.0003));
        const thr = Math.max(0, Math.min(1, integ + e * 0.006 - ds * 0.02));
        inp = { ...idle, throttle: thr, steer: Math.max(-1, Math.min(1, -(betaF - Math.sign(betaF) * 0.1) / p.maxLock)) };
      }
      prev = s.slipDeg;
      step(p, s, inp, dt, MANUAL);
      if (t >= 8) slips.push(s.slipDeg);
      if (Math.abs(t - 8) < 1e-9) v0 = s.speed;
    }
    const mean = slips.reduce((a, x) => a + x, 0) / slips.length;
    expect(mean).toBeGreaterThan(25);
    expect(mean).toBeLessThan(40);
    expect(Math.min(...slips)).toBeGreaterThan(18);
    expect(Math.max(...slips)).toBeLessThan(46);
    expect(Math.abs(s.speed - v0) * 3.6).toBeLessThan(20);
  });
});

describe("physics v2 — дифференциал", () => {
  function diffSlip(diff: Build["diff"]) {
    const { p, s } = setup("hoshiS5", { ...STOCK_BUILD, diff });
    let on = 0;
    let off = 0;
    for (let i = 0; i < 11 * 120; i++) {
      const t = i / 120;
      s.gear = t < 2 ? 1 : 2;
      const thr = t < 6 ? Math.max(0, Math.min(1, (14 - s.speed) * 0.3)) : t < 9 ? 0.35 : 0;
      step(p, s, { ...idle, throttle: thr, steer: t > 4 ? 0.35 : 0 }, dt, MANUAL);
      const d = Math.abs(s.wL - s.wR) * p.wheelRadius;
      if (t > 7.5 && t < 9) on = Math.max(on, d);
      if (t > 9.3 && t < 10.5) off = Math.max(off, d);
    }
    return { on, off };
  }
  it("на газу LSD блокирован; на сбросе 2-way держит блокировку, 1.5-way — частично, открытый — нет", () => {
    const open = diffSlip("open");
    const oneHalf = diffSlip("oneHalf");
    const twoWay = diffSlip("twoWay");
    const welded = diffSlip("welded");
    expect(oneHalf.on).toBeLessThan(0.02);
    expect(twoWay.on).toBeLessThan(0.02);
    expect(twoWay.off).toBeLessThan(oneHalf.off * 0.5);
    expect(oneHalf.off).toBeLessThan(open.off);
    expect(welded.off).toBeLessThan(1e-6);
  });
});

describe("physics v2 — руль", () => {
  it("быстрая рейка: колёса доходят до 90 % цели за ≤ 0.12 с (pro-сборка)", () => {
    for (const angleKit of ["street", "pro"] as const) {
      const b: Build = { ...proBuild(carById("hoshiS5")), angleKit };
      const { p, s } = setup("hoshiS5", b, PRO_TUNE);
      s.vz = 12;
      s.wL = s.wR = s.wFL = s.wFR = 12 / p.wheelRadius;
      let reached = Infinity;
      for (let i = 0; i < 60; i++) {
        step(p, s, { ...idle, steer: 1 }, dt, MANUAL);
        if (reached === Infinity && -s.delta >= 0.9 * p.maxLock) reached = (i + 1) * dt;
      }
      expect(p.steerRate).toBeGreaterThanOrEqual(9);
      expect(reached).toBeLessThanOrEqual(0.12);
    }
  });

  it("сток медленнее угол-кита, но не «ватный»: ≥ 9 рад/с на колёсах", () => {
    const stock = deriveParams(carById("hoshiS5"), STOCK_BUILD, STOCK_TUNE, weatherById("clear"));
    const pro = deriveParams(carById("hoshiS5"), { ...STOCK_BUILD, angleKit: "pro" }, STOCK_TUNE, weatherById("clear"));
    expect(stock.steerRate).toBeGreaterThanOrEqual(9);
    expect(pro.steerRate).toBeGreaterThan(stock.steerRate);
  });

  it("SAT/кастор: отпущенный руль сам возвращается; больший кастор — быстрее; FFB против поворота", () => {
    const back = (caster: number) => {
      const { p, s } = setup("hoshiS5", STOCK_BUILD, { ...STOCK_TUNE, caster });
      s.vz = 16;
      s.wL = s.wR = s.wFL = s.wFR = 16 / p.wheelRadius;
      s.gear = 0;
      let ffbHeld = 0;
      for (let i = 0; i < 30; i++) {
        step(p, s, { ...idle, steer: 0.3 }, dt, MANUAL);
        ffbHeld = s.ffb;
      }
      const d0 = Math.abs(s.delta);
      let tBack = Infinity;
      for (let i = 0; i < 240; i++) {
        step(p, s, idle, dt, MANUAL);
        if (Math.abs(s.delta) < 0.3 * d0) {
          tBack = (i + 1) * dt;
          break;
        }
      }
      return { tBack, ffbHeld };
    };
    const c4 = back(4);
    const c9 = back(9);
    expect(c9.tBack).toBeLessThan(1);
    expect(c9.tBack).toBeLessThan(c4.tBack);
    // руль повёрнут вправо (steer > 0) → FFB тянет обратно влево
    expect(c9.ffbHeld).toBeLessThan(-0.02);
  });
});

describe("physics v2 — мотор", () => {
  it("инерция мотора: облегчённый маховик набирает обороты быстрее; отсечка «прыгает»", () => {
    const rev = (b: Build) => {
      const { p, s } = setup("hoshiS5", b);
      s.gear = 0;
      let t90 = Infinity;
      let lo = Infinity;
      let hi = 0;
      for (let i = 0; i < 240; i++) {
        s.gear = 0;
        step(p, s, { ...idle, throttle: 1 }, dt, MANUAL);
        if (t90 === Infinity && s.rpm > 0.9 * p.redline) t90 = i * dt;
        if (i > 180) {
          lo = Math.min(lo, s.rpm);
          hi = Math.max(hi, s.rpm);
        }
      }
      return { t90, lo, hi, red: p.redline, J: p.engineInertia };
    };
    const stock = rev(STOCK_BUILD);
    const light = rev({ ...STOCK_BUILD, clutch: "twin", engine: 3 });
    expect(light.J).toBeLessThan(stock.J);
    expect(light.t90).toBeLessThan(stock.t90);
    // отсечка топлива: обороты «прыгают» в коридоре у красной зоны, а не стоят ровно
    expect(stock.hi).toBeLessThan(stock.red * 1.02);
    expect(stock.hi - stock.lo).toBeGreaterThan(60);
    const v8 = deriveParams(carById("falkonGT"), STOCK_BUILD, STOCK_TUNE, weatherById("clear"));
    const rotary = deriveParams(carById("kanzenRX7"), STOCK_BUILD, STOCK_TUNE, weatherById("clear"));
    expect(v8.engineInertia).toBeGreaterThan(rotary.engineInertia);
  });
});

describe("physics v2 — производительность", () => {
  it("step() укладывается в бюджет", () => {
    const { p, s } = setup("hoshiS5", proBuild(carById("hoshiS5")), PRO_TUNE);
    const N = 6000;
    for (let i = 0; i < 3000; i++) step(p, s, { ...idle, throttle: 1, steer: Math.sin(i / 50) }, dt, MANUAL);
    const t0 = performance.now();
    for (let i = 0; i < N; i++) step(p, s, { ...idle, throttle: 0.7, steer: Math.sin(i / 60) }, dt, MANUAL);
    const per = (performance.now() - t0) / N;
    console.log(`step(): ${(per * 1000).toFixed(1)} µs`);
    // десктоп ≈ 15 мкс; на телефоне ~3–5× медленнее — бюджет 0.3 мс. Порог с запасом на шумный CI.
    expect(per).toBeLessThan(0.15);
  });
});

describe("physics v2 — устойчивость", () => {
  it("все машины × вся погода × хаотичный ввод: без NaN и «взрывов»", () => {
    let seed = 12345;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296);
    for (const car of CARS) {
      for (const w of WEATHERS) {
        const b = proBuild(car);
        const p = deriveParams(car, b, PRO_TUNE, w);
        const s = createState(0, 0, 0, p);
        let inp: DriveInput = { ...idle };
        for (let i = 0; i < 120 * 6; i++) {
          if (i % 30 === 0) inp = { steer: rnd() * 2 - 1, throttle: rnd(), brake: rnd() < 0.2 ? 1 : 0, handbrake: rnd() < 0.15 ? 1 : 0, clutch: rnd() < 0.1 ? 1 : 0 };
          step(p, s, inp, dt, { countersteer: 0.55, stability: 0.15, autoGearbox: true });
        }
        for (const v of [s.x, s.z, s.vx, s.vz, s.r, s.delta, s.engineW, s.wL, s.wR, s.wFL, s.wFR, s.ffb, ...s.tanA, ...s.kap, ...s.tireTs, ...s.tireP]) expect(Number.isFinite(v)).toBe(true);
        expect(s.speed).toBeLessThan(110);
        expect(Math.abs(s.r)).toBeLessThan(8);
      }
    }
  });
});
