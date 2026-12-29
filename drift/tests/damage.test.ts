import { describe, expect, it } from "vitest";
import {
  DAMAGE_NAMES, NO_DAMAGE, applyHit, applyRepair, coolantStep, damageTotal, damagedParams, repairJobs, type Damage,
} from "../src/core/damage";
import { mulberry32, newSave, selectedCar, startRepair, tick } from "../src/core/game";
import { MAX_BUILD, params } from "./helpers";

const fresh = (): Damage => ({ ...NO_DAMAGE });
const MASS = 1250;
const HALF = 2.2;
/** Скорость удара, дающая энергию E кДж для массы MASS. */
const vFor = (kJ: number) => Math.sqrt((2 * kJ * 1000) / MASS);
const PARTS = Object.keys(DAMAGE_NAMES) as (keyof typeof DAMAGE_NAMES)[];

describe("удары: какие узлы и когда", () => {
  it("царапина (< 2 кДж) ничего не ломает и молчит", () => {
    const d = fresh();
    expect(applyHit(d, 0, 2, vFor(1.9), MASS, HALF)).toEqual([]);
    expect(d).toEqual(NO_DAMAGE);
  });

  it("лоб: бампер; > 12 кДж — радиатор; > 30 кДж — мотор; рулевая — только спереди и > 20 кДж", () => {
    const soft = fresh();
    applyHit(soft, 0, 2, vFor(5), MASS, HALF);
    expect(soft.bumperF).toBeGreaterThan(0);
    expect(soft.radiator).toBe(0);
    expect(soft.engine).toBe(0);

    const mid = fresh();
    const msgs = applyHit(mid, 0, 2, vFor(15), MASS, HALF);
    expect(mid.radiator).toBeGreaterThan(0);
    expect(mid.engine).toBe(0);
    expect(msgs.join()).toMatch(/радиатор/i);

    const hard = fresh();
    applyHit(hard, 0.3, 2, vFor(40), MASS, HALF);
    expect(hard.engine).toBeGreaterThan(0);
    expect(hard.steering).toBeGreaterThan(0);
    expect(hard.bumperR).toBe(0);
  });

  it("зад: только задний бампер (+ задняя подвеска при сильном ударе), без мотора и радиатора", () => {
    const d = fresh();
    applyHit(d, -0.3, -2, vFor(40), MASS, HALF);
    expect(d.bumperR).toBeGreaterThan(0);
    expect(d.bumperF).toBe(0);
    expect(d.engine + d.radiator + d.steering).toBe(0);
    expect(d.suspRR).toBeGreaterThan(0); // localX < 0 → правая сторона
    expect(d.suspRL).toBe(0);
  });

  it("бок: +x — левые панели, −x — правые; удар у колеса гнёт рычаг и уводит схождение в сторону удара", () => {
    const l = fresh();
    applyHit(l, 0.9, 0.2, vFor(20), MASS, HALF);
    expect(l.panelsL).toBeGreaterThan(0);
    expect(l.panelsR).toBe(0);
    expect(l.suspFL).toBeGreaterThan(0);
    expect(l.toeShiftF).toBeGreaterThan(0);
    const r = fresh();
    applyHit(r, -0.9, 0.2, vFor(20), MASS, HALF);
    expect(r.panelsR).toBeGreaterThan(0);
    expect(r.toeShiftF).toBeLessThan(0);
  });

  it("сотня ударов в любые точки: все узлы в [0, 1], схождение в [−2.5°, 2.5°]", () => {
    const d = fresh();
    const r = mulberry32(42);
    for (let i = 0; i < 300; i++) applyHit(d, (r() - 0.5) * 2, (r() - 0.5) * 5, r() * 30, MASS, HALF);
    for (const k of PARTS) {
      expect(d[k], k).toBeGreaterThanOrEqual(0);
      expect(d[k], k).toBeLessThanOrEqual(1);
    }
    expect(Math.abs(d.toeShiftF)).toBeLessThanOrEqual(2.5);
    expect(Math.abs(d.toeShiftR)).toBeLessThanOrEqual(2.5);
    expect(damageTotal(d)).toBeGreaterThan(0.3);
    expect(damageTotal(d)).toBeLessThanOrEqual(1);
  });
});

describe("влияние повреждений на машину", () => {
  const p = params("hoshiS5", MAX_BUILD);

  it("целая машина при нормальной температуре = исходные параметры, не тянет в сторону", () => {
    const dp = damagedParams(p, NO_DAMAGE, 90);
    for (const k of ["powerW", "peakTorque", "muF", "muR", "maxLock", "drag", "downforce"] as const) expect(dp[k], k).toBeCloseTo(p[k], 9);
    expect(dp.steerPull).toBe(0);
    expect(dp.vibration).toBe(0);
  });

  it("полностью разбитая машина слабее, но едет: всё конечно и положительно", () => {
    const wreck = Object.fromEntries(Object.keys(NO_DAMAGE).map((k) => [k, 1])) as unknown as Damage;
    wreck.toeShiftF = 2.5;
    wreck.toeShiftR = -2.5;
    const dp = damagedParams(p, wreck, 135);
    expect(dp.powerW).toBeLessThan(p.powerW * 0.5);
    expect(dp.powerW).toBeGreaterThan(0);
    expect(dp.muF).toBeGreaterThan(0);
    expect(dp.muR).toBeGreaterThan(0);
    expect(dp.maxLock).toBeLessThan(p.maxLock);
    expect(dp.maxLock).toBeGreaterThan(0);
    expect(dp.steerPull).not.toBe(0);
    expect(dp.vibration).toBe(1);
    for (const [k, v] of Object.entries(dp)) if (typeof v === "number") expect(Number.isFinite(v), k).toBe(true);
  });

  it("перегрев (> 108 °C) режет мощность, монотонно до 126 °C", () => {
    let prev = Infinity;
    for (let t = 100; t <= 135; t += 1) {
      const pw = damagedParams(p, NO_DAMAGE, t).powerW;
      expect(pw).toBeLessThanOrEqual(prev);
      prev = pw;
    }
    expect(damagedParams(p, NO_DAMAGE, 108).powerW).toBeCloseTo(p.powerW, 6);
    expect(damagedParams(p, NO_DAMAGE, 126).powerW).toBeCloseTo(p.powerW * 0.5, 6);
  });

  it("температура ОЖ: всегда в [20, 135]; пробитый радиатор под нагрузкой греется сильнее целого", () => {
    const holed = { ...NO_DAMAGE, radiator: 1 };
    let ok = 85;
    let bad = 85;
    for (let i = 0; i < 120 * 300; i++) {
      ok = coolantStep(ok, NO_DAMAGE, 1, 0.9, 20, 1 / 120);
      bad = coolantStep(bad, holed, 1, 0.9, 20, 1 / 120);
      expect(bad).toBeLessThanOrEqual(135);
      expect(ok).toBeGreaterThanOrEqual(20);
    }
    expect(bad).toBeGreaterThan(ok + 10);
    expect(ok).toBeLessThan(108); // целая машина не перегревается при обычной езде
    let cold = 20;
    for (let i = 0; i < 1000; i++) cold = coolantStep(cold, NO_DAMAGE, 0, 0, 0, 1);
    expect(cold).toBeGreaterThanOrEqual(20);
  });
});

describe("ремонт", () => {
  it("целая машина — нет работ", () => {
    expect(repairJobs(fresh(), 1)).toEqual([]);
  });

  it("каждая работа: цена > 0, время > 0; дороже на высоких тирах; есть сход-развал при уводе", () => {
    const d = fresh();
    applyHit(d, 0.8, 1.5, vFor(45), MASS, HALF);
    const t1 = repairJobs(d, 1);
    const t4 = repairJobs(d, 4);
    expect(t1.length).toBeGreaterThan(2);
    expect(t1.some((j) => j.key === "alignment")).toBe(true);
    for (const j of [...t1, ...t4]) {
      expect(j.cost).toBeGreaterThan(0);
      expect(j.sec).toBeGreaterThan(0);
    }
    const sum = (js: typeof t1) => js.reduce((a, j) => a + j.cost, 0);
    expect(sum(t4)).toBeGreaterThan(sum(t1));
  });

  it("выполнить все работы → машина целая и работ больше нет", () => {
    const d = fresh();
    const r = mulberry32(3);
    for (let i = 0; i < 40; i++) applyHit(d, (r() - 0.5) * 2, (r() - 0.5) * 5, 4 + r() * 12, MASS, HALF);
    let guard = 0;
    while (repairJobs(d, 2).length && guard++ < 50) for (const j of repairJobs(d, 2)) applyRepair(d, j.key);
    expect(guard).toBeLessThan(5);
    expect(damageTotal(d)).toBe(0);
    expect(d.toeShiftF).toBe(0);
    expect(d.toeShiftR).toBe(0);
  });

  it("замена рычага возвращает геометрию частично (×0.3), остальное — сход-развал", () => {
    const d = { ...fresh(), suspFL: 0.6, toeShiftF: 2, toeShiftR: 1 };
    applyRepair(d, "suspFL");
    expect(d.suspFL).toBe(0);
    expect(d.toeShiftF).toBeCloseTo(0.6, 9);
    expect(d.toeShiftR).toBe(1);
    applyRepair(d, "alignment");
    expect(d.toeShiftF).toBe(0);
  });

  it("мастерская: ремонт списывает $, завершается по таймеру, второй ремонт параллельно нельзя, без денег — отказ", () => {
    const s = newSave();
    const c = selectedCar(s);
    c.damage = { ...fresh(), bumperF: 0.8, engine: 0.5 };
    const jobs = repairJobs(c.damage, 1);
    const job = jobs.find((j) => j.key === "engine")!;
    const cash = s.cash;
    expect(startRepair(s, c, job, 1000).ok).toBe(true);
    expect(s.cash).toBe(cash - job.cost);
    expect(startRepair(s, c, jobs[0], 1000).ok).toBe(false);
    expect(tick(s, 1000 + job.sec * 1000 - 1)).toEqual([]);
    expect(c.damage.engine).toBe(0.5);
    expect(tick(s, 1000 + job.sec * 1000).length).toBe(1);
    expect(c.damage.engine).toBe(0);
    expect(c.repairing).toBeNull();
    s.cash = 0;
    const r = startRepair(s, c, jobs.find((j) => j.key === "bumperF")!, 5000);
    expect(r.ok).toBe(false);
    expect(s.cash).toBe(0);
  });

  // BUG-12 (medium): частичная запись повреждений в сейве (сейв версии, где у Damage было меньше полей;
  // или ручная правка) → repairJobs() даёт работу с cost = NaN (`0.4 + undefined`), а startRepair()
  // пропускает её (`save.cash < NaN` → false) и делает `cash -= NaN` → деньги навсегда NaN (в JSON — null).
  // migrate() не дополняет c.damage до NO_DAMAGE (Session — дополняет, а Мастерская и экономика — нет).
  it.skip("частичная запись повреждений не превращает деньги в NaN — BUG-12", () => {
    const s = newSave();
    const c = selectedCar(s);
    c.damage = { bumperF: 0.5 } as Damage;
    for (const j of repairJobs(c.damage, 1)) expect(Number.isFinite(j.cost), j.key).toBe(true);
    const job = repairJobs(c.damage, 1)[0];
    if (job) startRepair(s, c, job, 0);
    expect(Number.isFinite(s.cash)).toBe(true);
  });

  it("ремонт машины без записи о повреждениях (старый сейв) не падает", () => {
    const s = newSave();
    const c = selectedCar(s);
    delete c.damage;
    c.repairing = { key: "bumperF", name: "x", endsAt: 0, total: 1 };
    expect(() => tick(s, 1)).not.toThrow();
    expect(c.damage).toEqual(NO_DAMAGE);
  });
});
