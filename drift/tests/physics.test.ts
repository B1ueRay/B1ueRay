import { describe, expect, it } from "vitest";
import { carById } from "../src/data/cars";
import { STOCK_BUILD, STOCK_TUNE, type Build } from "../src/data/parts";
import { weatherById } from "../src/data/world";
import { deriveParams } from "../src/core/tuning";
import { createState, step, type DriveInput } from "../src/core/physics";

const assists = { countersteer: 0, stability: 0, autoGearbox: true };
const idle: DriveInput = { steer: 0, throttle: 0, brake: 0, handbrake: 0, clutch: 0 };

function sim(carId: string, build: Build, seconds: number, ctrl: (t: number) => Partial<DriveInput>, weather = "clear" as const) {
  const p = deriveParams(carById(carId), build, STOCK_TUNE, weatherById(weather));
  const s = createState(0, 0, 0, p);
  let maxSlip = 0;
  let minSpeedLate = Infinity;
  const dt = 1 / 120;
  for (let t = 0; t < seconds; t += dt) {
    step(p, s, { ...idle, ...ctrl(t) }, dt, assists);
    if (t > 2) maxSlip = Math.max(maxSlip, s.slipDeg);
    if (t > seconds / 2) minSpeedLate = Math.min(minSpeedLate, s.speed);
    for (const v of [s.x, s.z, s.vx, s.vz, s.r, s.engineW, s.wL, s.wR]) expect(Number.isFinite(v)).toBe(true);
  }
  return { s, maxSlip, p, minSpeedLate };
}

describe("физика", () => {
  it("разгоняется по прямой без NaN и без заноса", () => {
    const { s, maxSlip } = sim("hoshiS5", STOCK_BUILD, 8, () => ({ throttle: 1 }));
    expect(s.speed * 3.6).toBeGreaterThan(90);
    expect(maxSlip).toBeLessThan(8);
    expect(s.gear).toBeGreaterThan(1);
  });

  it("тормозит до остановки", () => {
    const { minSpeedLate } = sim("hoshiS5", STOCK_BUILD, 10, (t) => (t < 5 ? { throttle: 1 } : { brake: 1 }));
    expect(minSpeedLate).toBeLessThan(1);
  });

  it("мощная машина со сваркой уходит в занос на газу в повороте", () => {
    const built: Build = { ...STOCK_BUILD, engine: 3, diff: "welded", clutch: "twin", angleKit: "pro" };
    const { maxSlip } = sim("supreme4", built, 10, (t) => (t < 3 ? { throttle: 0.6 } : { throttle: 1, steer: t < 3.6 ? 1 : 0.2, clutch: t > 3 && t < 3.3 ? 1 : 0 }));
    expect(maxSlip).toBeGreaterThan(15);
  });

  it("ручник срывает зад", () => {
    const { maxSlip } = sim("vostok07", STOCK_BUILD, 7, (t) => (t < 4 ? { throttle: 1 } : { steer: 0.8, handbrake: t < 4.6 ? 1 : 0, throttle: 0.5 }));
    expect(maxSlip).toBeGreaterThan(12);
  });

  it("на снегу зацеп меньше, чем на сухом", () => {
    const dry = deriveParams(carById("hoshiS5"), STOCK_BUILD, STOCK_TUNE, weatherById("clear"));
    const snow = deriveParams(carById("hoshiS5"), STOCK_BUILD, STOCK_TUNE, weatherById("snow"));
    expect(snow.muR).toBeLessThan(dry.muR * 0.6);
  });
});

describe("детерминизм (основа для проверки реплеев)", () => {
  it("одинаковые входы → бит-в-бит одинаковое состояние", () => {
    const run = () => {
      const p = deriveParams(carById("toraZ86"), { ...STOCK_BUILD, exhaust: "popcorn", ecu: 1 } as Build, STOCK_TUNE, weatherById("clear"));
      const s = createState(0, 0, 0, p);
      for (let i = 0; i < 1200; i++) {
        const t = i / 120;
        step(p, s, { ...idle, throttle: t < 3 ? 1 : (i % 40) / 40, steer: t > 3 ? Math.sin(t * 2) : 0, handbrake: t > 3 && t < 3.3 ? 1 : 0 }, 1 / 120, assists);
      }
      return JSON.stringify(s);
    };
    expect(run()).toBe(run());
  });
});
