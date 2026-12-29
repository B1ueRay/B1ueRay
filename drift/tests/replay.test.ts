import { describe, expect, it } from "vitest";
import { CARS } from "../src/data/cars";
import { STOCK_TUNE } from "../src/data/parts";
import { createState, step, applyImpact, PHYS_DT, type CarState, type DriveInput } from "../src/core/physics";
import { createScore, updateScore, bank, type ScoreState } from "../src/core/scoring";
import { NO_DAMAGE, applyHit, coolantStep, damagedParams, type Damage } from "../src/core/damage";
import { PRO_TUNE, proBuild } from "../src/core/game";
import { carById } from "../src/data/cars";
import { MAX_BUILD, NO_ASSISTS, chaosTape, params, stateHash } from "./helpers";

/**
 * Детерминированный реплей: одинаковая лента ввода → бит-в-бит одинаковый итог.
 * На этом держатся проверка рекордов в таблицах лидеров, призраки и мультиплеер (lockstep).
 * Реплей гоняет тот же конвейер, что и Session: физика → стена → повреждения → температура → очки.
 */

interface ReplayResult {
  state: CarState;
  score: ScoreState;
  damage: Damage;
  coolant: number;
  pops: number;
}

function replay(carId: string, tape: DriveInput[], opts: { build?: typeof MAX_BUILD; wall?: number } = {}): ReplayResult {
  const spec = carById(carId);
  const base = params(carId, opts.build ?? MAX_BUILD, PRO_TUNE);
  const damage: Damage = { ...NO_DAMAGE };
  let coolant = 85;
  let p = damagedParams(base, damage, coolant);
  const s = createState(0, 0, 0, p);
  const score = createScore();
  const wall = opts.wall ?? 60; // стена x = wall (как парапет)
  for (let i = 0; i < tape.length; i++) {
    step(p, s, tape[i], PHYS_DT, { countersteer: 0.35, stability: 0.1, autoGearbox: true });
    let impact = 0;
    if (Math.abs(s.x) > wall) {
      const nx = -Math.sign(s.x);
      impact = applyImpact(s, nx, 0, Math.abs(s.x) - wall, -nx * 1, 1.2, p);
      if (impact > 2.5) applyHit(damage, 0.5, 1.5, impact, p.mass, spec.body.length / 2);
    }
    coolant = coolantStep(coolant, damage, s.throttle, s.rpm / p.redline, s.speed, PHYS_DT);
    if (i % 60 === 0) p = damagedParams(base, damage, coolant);
    const v = s.vx * Math.cos(s.yaw) - s.vz * Math.sin(s.yaw);
    updateScore(score, { dt: PHYS_DT, angle: s.slipDeg, signedLat: v, speedKmh: s.speed * 3.6, zoneMul: 1, weatherMul: 1, impact });
  }
  bank(score);
  return { state: s, score, damage, coolant, pops: s.popQueue };
}

/** Скриптованные заходы: разгон, срыв ручником, удержание угла газом, выход и банк связки; стороны чередуются. */
function driftTape(steps: number): DriveInput[] {
  const tape: DriveInput[] = [];
  const idle = { brake: 0, clutch: 0 };
  for (let i = 0; i < steps; i++) {
    const t = i * PHYS_DT;
    const ph = t % 6;
    const side = Math.floor(t / 6) % 2 ? -1 : 1;
    tape.push(ph < 2.5 ? { ...idle, steer: 0, throttle: 1, handbrake: 0 }
      : ph < 2.8 ? { ...idle, steer: side, throttle: 0.6, handbrake: 1 }
      : ph < 3.8 ? { ...idle, steer: side * 0.3, throttle: 0.7, handbrake: 0 }
      : { ...idle, steer: -side * 0.2, throttle: 0, handbrake: 0 });
  }
  return tape;
}

const fingerprint = (r: ReplayResult) =>
  JSON.stringify({ s: stateHash(r.state), total: r.score.total, best: r.score.bestCombo, ev: r.score.events, d: r.damage, c: r.coolant, pops: r.pops });

describe("детерминированный реплей", () => {
  it("30 с «злой» езды: два прогона одной ленты совпадают бит-в-бит (физика, очки, повреждения, хлопки)", () => {
    const chaos = chaosTape(2026, 3600);
    const a = replay("kurogane", chaos, { wall: 12 });
    expect(fingerprint(replay("kurogane", chaos, { wall: 12 }))).toBe(fingerprint(a));
    // санити: «злая» лента бьёт машину о стену — повреждения реально считаются
    expect(Object.values(a.damage).some((v) => v !== 0)).toBe(true);

    const drift = driftTape(3600);
    const d = replay("kurogane", drift, { wall: 1e9 });
    expect(fingerprint(replay("kurogane", drift, { wall: 1e9 }))).toBe(fingerprint(d));
    // санити: скриптованный дрифт набирает очки — реплей проверяет и скоринг
    expect(d.score.total).toBeGreaterThan(300);
    expect(d.score.events.filter((e) => e.kind === "good").length).toBeGreaterThanOrEqual(3);
  });

  it("для каждой машины: про-сборка, реплей совпадает", () => {
    for (const car of CARS) {
      const tape = chaosTape(car.id.charCodeAt(0) * 7, 1200);
      const build = proBuild(car);
      expect(fingerprint(replay(car.id, tape, { build })), car.id).toBe(fingerprint(replay(car.id, tape, { build })));
    }
  });

  it("нет скрытого общего состояния: две машины, шагающие вперемешку, = две машины по отдельности", () => {
    const tapeA = chaosTape(1, 2400);
    const tapeB = chaosTape(2, 2400);
    const pa = params("hoshiS5", MAX_BUILD, STOCK_TUNE);
    const pb = params("supreme4", MAX_BUILD, STOCK_TUNE);
    const solo = (p: typeof pa, tape: DriveInput[]) => {
      const s = createState(0, 0, 0, p);
      for (const inp of tape) step(p, s, inp, PHYS_DT, NO_ASSISTS);
      return stateHash(s);
    };
    const sa = createState(0, 0, 0, pa);
    const sb = createState(0, 0, 0, pb);
    for (let i = 0; i < 2400; i++) {
      step(pa, sa, tapeA[i], PHYS_DT, NO_ASSISTS);
      step(pb, sb, tapeB[i], PHYS_DT, NO_ASSISTS);
    }
    expect(stateHash(sa)).toBe(solo(pa, tapeA));
    expect(stateHash(sb)).toBe(solo(pb, tapeB));
  });

  it("реплей не зависит от Math.random (ГСЧ хлопков — в состоянии машины)", () => {
    const tape = chaosTape(77, 2400);
    const orig = Math.random;
    try {
      const a = fingerprint(replay("hoshiS5", tape));
      let k = 0;
      Math.random = () => ((k = (k * 9301 + 49297) % 233280) / 233280);
      const b = fingerprint(replay("hoshiS5", tape));
      expect(b).toBe(a);
    } finally {
      Math.random = orig;
    }
  });

  it("разная лента → разный итог (реплей действительно зависит от ввода)", () => {
    const a = replay("hoshiS5", chaosTape(10, 1800));
    const b = replay("hoshiS5", chaosTape(11, 1800));
    expect(fingerprint(a)).not.toBe(fingerprint(b));
  });

  it("сериализация состояния (JSON) и продолжение = непрерывный прогон (сохранение реплея с середины)", () => {
    const p = params("toraZ86", MAX_BUILD, STOCK_TUNE);
    const tape = chaosTape(5, 2400);
    const full = createState(0, 0, 0, p);
    for (const inp of tape) step(p, full, inp, PHYS_DT, NO_ASSISTS);
    let half = createState(0, 0, 0, p);
    for (const inp of tape.slice(0, 1200)) step(p, half, inp, PHYS_DT, NO_ASSISTS);
    half = JSON.parse(JSON.stringify(half)) as CarState;
    for (const inp of tape.slice(1200)) step(p, half, inp, PHYS_DT, NO_ASSISTS);
    expect(stateHash(half)).toBe(stateHash(full));
  });
});
