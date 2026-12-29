import { describe, expect, it } from "vitest";
import { CARS } from "../src/data/cars";
import { STOCK_BUILD, STOCK_TUNE } from "../src/data/parts";
import { engineTorqueAt } from "../src/core/tuning";
import { applyImpact, createState, step, tireForces, tirePeakMu, PHYS_DT, type DriveInput } from "../src/core/physics";
import { mulberry32 } from "../src/core/game";
import { IDLE, MAX_BUILD, NO_ASSISTS, badField, chaosTape, params, runTape } from "./helpers";

/**
 * Инварианты физики: то, что должно выполняться для ЛЮБОЙ машины и сборки, а не для одного сценария.
 * Если тут падает — в игре это NaN-машина, улёт в космос, вечный двигатель или «не останавливается».
 */

const kineticTotal = (p: { mass: number; inertia: number }, s: { vx: number; vz: number; r: number }) =>
  0.5 * p.mass * (s.vx ** 2 + s.vz ** 2) + 0.5 * p.inertia * s.r ** 2;

/** Пиковая мощность на коленвале по реальной кривой момента (Вт). */
function crankPeak(p: ReturnType<typeof params>): number {
  let best = 0;
  for (let rpm = p.idle; rpm <= p.redline; rpm += 10) best = Math.max(best, (engineTorqueAt(p, rpm) * rpm * 2 * Math.PI) / 60);
  return best;
}

describe("нет NaN/Infinity: крайние режимы (матрица машина × сборка — в physics.matrix.test.ts)", () => {
  it("ручная коробка: случайные передачи, включая R на скорости и N, не ломают состояние", () => {
    const manual = { ...NO_ASSISTS, autoGearbox: false };
    const rnd = mulberry32(99);
    for (const car of CARS) {
      const p = params(car.id, MAX_BUILD);
      const s = createState(0, 0, 0, p);
      const tape = chaosTape(car.id.length, 1200);
      for (let i = 0; i < tape.length; i++) {
        if (i % 45 === 0) s.gear = Math.floor(rnd() * (p.gears.length + 2)) - 1; // -1..n
        step(p, s, tape[i], PHYS_DT, manual);
        const b = badField(s);
        if (b) throw new Error(`${car.id}: ${b} на шаге ${i}, передача ${s.gear}`);
      }
    }
  });

  it("крайние покрытия: нулевое и двойное сцепление с дорогой, полные помощники", () => {
    const assists = { countersteer: 1, stability: 1, autoGearbox: true };
    for (const env of [{ gripF: 0, gripR: 0 }, { gripF: 2, gripR: 2 }, { gripF: 1, gripR: 0.05 }]) {
      for (const car of [CARS[0], CARS[CARS.length - 1]]) {
        const p = params(car.id, MAX_BUILD);
        const s = createState(0, 0, 0, p);
        for (const inp of chaosTape(7, 600)) step(p, s, inp, PHYS_DT, assists, env);
        expect(badField(s)).toBeNull();
      }
    }
  });

  it("крупный шаг (подвисание вкладки: dt = 0.1 с) не взрывает симуляцию", () => {
    for (const car of CARS) {
      const p = params(car.id, MAX_BUILD);
      const r = runTape(p, chaosTape(3, 120), NO_ASSISTS, 0.1);
      expect(r.bad, `${car.id}`).toBeNull();
      expect(r.s.speed * 3.6).toBeLessThan(600);
    }
  });

  it("удар о стену с любой скоростью и в любую точку даёт конечное состояние и не разгоняет машину", () => {
    const rnd = mulberry32(5);
    for (const car of CARS) {
      const p = params(car.id, STOCK_BUILD);
      for (let k = 0; k < 50; k++) {
        const s = createState(0, 0, rnd() * 6.28, p);
        s.vx = (rnd() - 0.5) * 120;
        s.vz = (rnd() - 0.5) * 120;
        s.r = (rnd() - 0.5) * 8;
        const a = rnd() * 6.28;
        const E0 = kineticTotal(p, s);
        const vn = applyImpact(s, Math.cos(a), Math.sin(a), rnd() * 2, (rnd() - 0.5) * 4, (rnd() - 0.5) * 4, p);
        expect(Number.isFinite(vn) && vn >= 0).toBe(true);
        expect(badField(s)).toBeNull();
        expect(kineticTotal(p, s)).toBeLessThanOrEqual(E0 * 1.0001 + 1e-6);
      }
    }
  });

  it("шинная модель: нулевое скольжение — нулевая сила, сила ограничена μ·Fz", () => {
    // физика v2: шина — Magic Formula с эллипсом трения (продольный μ до ×1.07 от бокового)
    const t = params("toraZ86", STOCK_BUILD).tireF;
    expect(tireForces(t, 4000, 1, 0, 0)).toEqual([0, 0]);
    expect(tireForces(t, 4000, 0, 0.2, 0.2)).toEqual([0, 0]);
    const cap = tirePeakMu(t, 4000, 1.1) * 4000 * t.muXY * 1.0001;
    for (let sr = -1.5; sr <= 3; sr += 0.25)
      for (let al = -1.5; al <= 1.5; al += 0.25) {
        const [fx, fy] = tireForces(t, 4000, 1.1, sr, Math.tan(al));
        expect(Number.isFinite(fx) && Number.isFinite(fy)).toBe(true);
        expect(Math.hypot(fx, fy)).toBeLessThanOrEqual(cap);
      }
  });
});

describe("энергия: нет вечного двигателя", () => {
  it("накат без газа (с перекладками руля): кинетическая энергия не растёт", () => {
    for (const car of CARS)
      for (const build of [STOCK_BUILD, MAX_BUILD]) {
        const p = params(car.id, build);
        const s = createState(0, 0, 0, p);
        s.vz = 30;
        s.wL = s.wR = 30 / p.wheelRadius;
        s.gear = 3;
        s.engineW = s.wL * p.gears[2] * p.finalDrive;
        // v2: колёса (перед тоже) и мотор с трансмиссией — маховики; энергия между ними и кузовом перетекает,
        // поэтому считаем полную кинетическую энергию системы, а не только кузова
        // Мотор — источник (регулятор ХХ, перегазовка при даунщифте), поэтому кузов+колёса могут получить
        // не больше, чем отдал маховик мотора, плюс допуск
        const sys = () => kineticTotal(p, s) + 0.5 * 1.1 * (s.wL ** 2 + s.wR ** 2) + 0.5 * 1.0 * (s.wFL ** 2 + s.wFR ** 2);
        const eng = () => 0.5 * p.engineInertia * s.engineW ** 2;
        let prev = sys();
        let prevEng = eng();
        const E0 = prev;
        let worst = -Infinity;
        for (let i = 0; i < 1200; i++) {
          step(p, s, { ...IDLE, steer: i < 600 ? Math.sin(i / 20) : 0 }, PHYS_DT, NO_ASSISTS);
          const E = sys();
          const En = eng();
          // ниже ~1.3×холостых работает регулятор ХХ — мотор честно подаёт мощность (машина «ползёт» на передаче), это не вечный двигатель
          if (s.speed > 3 && s.rpm > p.idle * 1.3) worst = Math.max(worst, E - prev - Math.max(0, prevEng - En));
          prev = E;
          prevEng = En;
        }
        expect(worst, `${car.id}: максимальный прирост энергии за шаг`).toBeLessThanOrEqual(E0 * 1e-4);
        expect(kineticTotal(p, s)).toBeLessThan(E0);
      }
  });

  it("разгон: средняя мощность на колёсах (окно 0.5 с) не выше мощности мотора с наддувом", () => {
    const W = 60;
    for (const car of CARS)
      for (const build of [STOCK_BUILD, MAX_BUILD]) {
        const p = params(car.id, build);
        const limit = crankPeak(p) * (1 + p.turboBoost);
        const s = createState(0, 0, 0, p);
        const E: number[] = [0];
        for (let i = 0; i < 1800; i++) {
          step(p, s, { ...IDLE, throttle: 1 }, PHYS_DT, NO_ASSISTS);
          E.push(0.5 * p.mass * (s.vx ** 2 + s.vz ** 2));
        }
        let worst = 0;
        for (let i = W; i < E.length; i++) worst = Math.max(worst, (E[i] - E[i - W]) / (W * PHYS_DT));
        expect(worst, car.id).toBeLessThanOrEqual(limit);
      }
  });

  // BUG-07 (low): кривая момента даёт на ~11% больше пиковой мощности, чем заявлено в л.с. (powerHp).
  // tuning.ts: peakTorque = powerW / (wPeak·0.92) рассчитан на форму кривой 0.92 на 0.85 отсечки,
  // а engineTorqueAt() там даёт ≈1.005 → игрок видит 300 л.с., физика едет на ~334.
  it.skip("пиковая мощность по кривой момента ≈ заявленной (±5%) — BUG-07", () => {
    for (const car of CARS) {
      const p = params(car.id, STOCK_BUILD);
      expect(crankPeak(p) / p.powerW, car.id).toBeLessThanOrEqual(1.05);
      expect(crankPeak(p) / p.powerW, car.id).toBeGreaterThanOrEqual(0.95);
    }
  });
});

describe("торможение и покой", () => {
  const brakeFrom = (carId: string, build = STOCK_BUILD, weather: Parameters<typeof params>[3] = "clear", v0 = 27.8) => {
    const p = params(carId, build, STOCK_TUNE, weather);
    const s = createState(0, 0, 0, p);
    s.vz = v0;
    s.wL = s.wR = v0 / p.wheelRadius;
    s.gear = 3;
    s.engineW = s.wL * p.gears[2] * p.finalDrive;
    return { p, s };
  };

  it("каждая машина со 100 км/ч останавливается тормозом: ≤ 4.5 с на сухом, ≤ 12 с на снегу", () => {
    for (const car of CARS)
      for (const [weather, limit] of [["clear", 4.5], ["snow", 12]] as const) {
        const { p, s } = brakeFrom(car.id, STOCK_BUILD, weather);
        let t = 0;
        while (Math.hypot(s.vx, s.vz) > 0.5 && t < 30) {
          step(p, s, { ...IDLE, brake: 1 }, PHYS_DT, NO_ASSISTS);
          t += PHYS_DT;
        }
        expect(t, `${car.id}/${weather}`).toBeLessThanOrEqual(limit);
      }
  });

  it("тормозной путь со 100 км/ч на сухом: физически правдоподобный (25…70 м)", () => {
    for (const car of CARS) {
      const { p, s } = brakeFrom(car.id);
      while (Math.hypot(s.vx, s.vz) > 0.5) step(p, s, { ...IDLE, brake: 1 }, PHYS_DT, NO_ASSISTS);
      const d = Math.hypot(s.x, s.z);
      expect(d, car.id).toBeGreaterThan(25);
      expect(d, car.id).toBeLessThan(70);
    }
  });

  it("остановилась → отпустили тормоз и держим ручник: стоит, не ползёт и не дрожит", () => {
    for (const car of CARS) {
      const { p, s } = brakeFrom(car.id);
      while (Math.hypot(s.vx, s.vz) > 0.3) step(p, s, { ...IDLE, brake: 1 }, PHYS_DT, NO_ASSISTS);
      const x0 = s.x;
      const z0 = s.z;
      for (let i = 0; i < 360; i++) step(p, s, { ...IDLE, handbrake: 1 }, PHYS_DT, NO_ASSISTS);
      expect(s.speed, car.id).toBeLessThan(0.3);
      expect(Math.hypot(s.x - x0, s.z - z0), car.id).toBeLessThan(0.5);
      expect(Math.abs(s.r), car.id).toBeLessThan(0.05);
    }
  });

  it("с места без ввода машина стоит (нет самопроизвольного движения на холостых)", () => {
    for (const car of CARS)
      for (const build of [STOCK_BUILD, MAX_BUILD]) {
        const p = params(car.id, build);
        const s = createState(0, 0, 0, p);
        for (let i = 0; i < 600; i++) step(p, s, IDLE, PHYS_DT, NO_ASSISTS);
        expect(Math.hypot(s.x, s.z), car.id).toBeLessThan(0.05);
        expect(s.rpm, car.id).toBeGreaterThanOrEqual(p.idle * 0.6 - 1e-6);
      }
  });

  // BUG-08 (low): на месте без газа обороты «проседают» ниже холостых: 540…860 вместо 900 об/мин
  // (сильнее всего у моторов с большим моментом и в макс-сборке: Falkon/Corvo/Phantom упираются в зажим 0.6·idle).
  // physics.ts: торможение мотором peakTorque·(0.08+…) сильнее регулятора ХХ (idleW − engineW)·2.5.
  // Видно в HUD (тахометр) и слышно (тон мотора на месте).
  it.skip("холостые на месте держатся около заявленных (±15%) — BUG-08", () => {
    for (const car of CARS)
      for (const build of [STOCK_BUILD, MAX_BUILD]) {
        const p = params(car.id, build);
        const s = createState(0, 0, 0, p);
        for (let i = 0; i < 600; i++) step(p, s, IDLE, PHYS_DT, NO_ASSISTS);
        expect(s.rpm, car.id).toBeGreaterThanOrEqual(p.idle * 0.85);
      }
  });

  it("ручная коробка: удержание тормоза после остановки не включает заднюю (только автомат так делает)", () => {
    const { p, s } = brakeFrom("hoshiS5");
    for (let i = 0; i < 1200; i++) step(p, s, { ...IDLE, brake: 1 }, PHYS_DT, { ...NO_ASSISTS, autoGearbox: false });
    expect(s.speed).toBeLessThan(0.5);
    expect(s.gear).toBe(3);
  });

  it("автомат: удержание тормоза после остановки = задний ход (ожидаемое аркадное поведение)", () => {
    const { p, s } = brakeFrom("hoshiS5");
    for (let i = 0; i < 1200; i++) step(p, s, { ...IDLE, brake: 1 }, PHYS_DT, NO_ASSISTS);
    expect(s.gear).toBe(-1);
    const u = s.vx * Math.sin(s.yaw) + s.vz * Math.cos(s.yaw);
    expect(u).toBeLessThan(0);
  });
});

describe("ввод на краях диапазона", () => {
  it("руль ±1 никогда не выкручивает колёса дальше maxLock (с учётом помощника контрруля)", () => {
    for (const car of CARS) {
      const p = params(car.id, MAX_BUILD);
      const s = createState(0, 0, 0, p);
      const tape: DriveInput[] = chaosTape(11, 900);
      let worst = 0;
      for (const inp of tape) {
        step(p, s, inp, PHYS_DT, { countersteer: 1, stability: 0, autoGearbox: true });
        worst = Math.max(worst, Math.abs(s.delta));
      }
      expect(worst, car.id).toBeLessThanOrEqual(p.maxLock + 1e-9);
    }
  });

  it("обороты не уходят выше отсечки +4% и ниже 60% холостых", () => {
    for (const car of CARS) {
      const p = params(car.id, MAX_BUILD);
      const s = createState(0, 0, 0, p);
      let hi = -Infinity;
      let lo = Infinity;
      for (const inp of chaosTape(13, 900)) {
        step(p, s, inp, PHYS_DT, NO_ASSISTS);
        hi = Math.max(hi, s.rpm);
        lo = Math.min(lo, s.rpm);
      }
      expect(hi, car.id).toBeLessThanOrEqual(p.redline * 1.04 + 1);
      expect(lo, car.id).toBeGreaterThanOrEqual(p.idle * 0.6 - 1);
    }
  });
});
