import { describe, expect, it } from "vitest";
import { DRIFT_MIN_ANGLE, DRIFT_MIN_SPEED, SPIN_ANGLE, bank, clipBonus, createScore, grade, updateScore, type ScoreFrame, type ScoreState, PROX_RANGE, DEEP_ANGLE } from "../src/core/scoring";

const DT = 1 / 60;
const frame = (f: Partial<ScoreFrame> = {}): ScoreFrame => ({ dt: DT, angle: 30, signedLat: 1, speedKmh: 60, zoneMul: 1, weatherMul: 1, impact: 0, ...f });
const run = (s: ScoreState, seconds: number, f: Partial<ScoreFrame> = {}) => {
  for (let t = 0; t < seconds - 1e-9; t += DT) updateScore(s, frame(f));
};

describe("скоринг дрифта: пороги", () => {
  it("ниже порога угла или скорости — ни одного очка", () => {
    const s = createScore();
    run(s, 3, { angle: DRIFT_MIN_ANGLE - 0.01 });
    run(s, 3, { speedKmh: DRIFT_MIN_SPEED - 0.01 });
    run(s, 3, { angle: 80, speedKmh: 5 });
    expect(s.combo).toBe(0);
    expect(s.total).toBe(0);
    expect(s.drifting).toBe(false);
    expect(s.events).toEqual([]);
  });

  it("ровно на порогах (10° и 20 км/ч) — уже дрифт", () => {
    const s = createScore();
    updateScore(s, frame({ angle: DRIFT_MIN_ANGLE, speedKmh: DRIFT_MIN_SPEED }));
    expect(s.drifting).toBe(true);
    expect(s.combo).toBeGreaterThan(0);
  });

  it("очки в секунду: 120 × (угол/30) × (скорость/60) × зона × погода; угол режется на 75°, скорость на 160", () => {
    const pts = (f: Partial<ScoreFrame>) => {
      const s = createScore();
      run(s, 1, f);
      return s.combo;
    };
    expect(pts({ angle: 30, speedKmh: 60 })).toBeCloseTo(120, 0);
    expect(pts({ angle: 50, speedKmh: 60 })).toBeCloseTo(200, 0); // ниже DEEP_ANGLE — без бонуса «ЖЕСТЬ»
    expect(pts({ angle: 75, speedKmh: 160 })).toBeCloseTo(pts({ angle: 110, speedKmh: 300 }), 6);
    expect(pts({ zoneMul: 2 })).toBeCloseTo(2 * pts({}), 6);
    expect(pts({ weatherMul: 1.5 })).toBeCloseTo(1.5 * pts({}), 6);
  });

  it("dt = 0 ничего не начисляет и не двигает таймеры", () => {
    const s = createScore();
    for (let i = 0; i < 100; i++) updateScore(s, frame({ dt: 0 }));
    expect(s.combo).toBe(0);
    expect(s.comboTime).toBe(0);
  });

  it("мусорный кадр (NaN угол/скорость) не портит счёт", () => {
    const s = createScore();
    run(s, 1);
    const combo = s.combo;
    updateScore(s, frame({ angle: NaN }));
    updateScore(s, frame({ speedKmh: NaN }));
    expect(Number.isFinite(s.combo)).toBe(true);
    expect(s.combo).toBe(combo);
    run(s, 2, { angle: 0 });
    expect(Number.isFinite(s.total)).toBe(true);
  });
});

describe("скоринг: множитель, банк, потеря связки", () => {
  it("множитель растёт на 0.5 каждые 2.5 с непрерывного дрифта и упирается в ×5", () => {
    const s = createScore();
    run(s, 2.4);
    expect(s.mult).toBe(1);
    run(s, 0.2);
    expect(s.mult).toBe(1.5);
    run(s, 60);
    expect(s.mult).toBe(5);
  });

  it("связка банкуется ровно после 1.3 с вне дрифта: total = round(combo × mult)", () => {
    const s = createScore();
    run(s, 5);
    const expected = Math.round(s.combo * s.mult);
    run(s, 1.25, { angle: 0 });
    expect(s.total).toBe(0);
    run(s, 0.1, { angle: 0 });
    expect(s.total).toBe(expected);
    expect(s.combo).toBe(0);
    expect(s.mult).toBe(1);
    expect(s.bestCombo).toBe(expected);
    expect(s.events.at(-1)).toMatchObject({ kind: "good", points: expected });
  });

  it("возврат в занос в окне 1.3 с продолжает ту же связку", () => {
    const s = createScore();
    run(s, 3);
    const c = s.combo;
    run(s, 1, { angle: 0 });
    run(s, 1);
    expect(s.total).toBe(0);
    expect(s.combo).toBeGreaterThan(c);
  });

  it("удар > 4 м/с сжигает связку (total не меняется), удар ровно 4 — нет", () => {
    const s = createScore();
    run(s, 3);
    updateScore(s, frame({ impact: 4 }));
    expect(s.combo).toBeGreaterThan(0);
    updateScore(s, frame({ impact: 4.01 }));
    expect(s.combo).toBe(0);
    expect(s.total).toBe(0);
    expect(s.drifting).toBe(false);
    expect(s.events.at(-1)?.kind).toBe("bad");
    expect(s.events.at(-1)!.points).toBeLessThan(0);
  });

  it("удар в окне «грейса» (уже не в заносе, ещё не в банке) тоже сжигает связку", () => {
    const s = createScore();
    run(s, 3);
    run(s, 0.5, { angle: 0 });
    updateScore(s, frame({ angle: 0, impact: 10 }));
    run(s, 3, { angle: 0 });
    expect(s.total).toBe(0);
  });

  it("разворот (> 115° на скорости > 10 км/ч) сжигает связку", () => {
    const s = createScore();
    run(s, 3);
    updateScore(s, frame({ angle: SPIN_ANGLE + 1, speedKmh: 30 }));
    expect(s.combo).toBe(0);
    expect(s.events.at(-1)?.text).toMatch(/РАЗВОРОТ/);
    run(s, 3, { angle: 0 });
    expect(s.total).toBe(0);
  });

  it("разворот на 115° ровно — ещё дрифт; на парковочной скорости (≤ 10 км/ч) — не наказывается", () => {
    const a = createScore();
    run(a, 2);
    updateScore(a, frame({ angle: SPIN_ANGLE }));
    expect(a.combo).toBeGreaterThan(0);
    const b = createScore();
    run(b, 2);
    updateScore(b, frame({ angle: 170, speedKmh: 10 }));
    expect(b.events.some((e) => e.kind === "bad")).toBe(false);
  });

  it("ручной bank: пустая связка ничего не даёт и не пишет событий", () => {
    const s = createScore();
    expect(bank(s)).toBe(0);
    expect(s.events).toEqual([]);
  });

  it("total никогда не убывает при любой последовательности кадров", () => {
    const s = createScore();
    let seed = 1;
    const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    let prev = 0;
    for (let i = 0; i < 20000; i++) {
      updateScore(s, frame({ angle: r() * 140, speedKmh: r() * 120, signedLat: r() - 0.5, impact: r() < 0.002 ? 8 : 0 }));
      if (r() < 0.01) clipBonus(s, Math.floor(r() * 4), i * DT, 1);
      expect(s.total).toBeGreaterThanOrEqual(prev);
      expect(s.mult).toBeLessThanOrEqual(5);
      prev = s.total;
    }
  });
});

describe("скоринг: перекладки и клиппинг", () => {
  it("перекладка в заносе (смена знака при связке > 200) даёт +350 один раз", () => {
    const s = createScore();
    run(s, 2, { signedLat: 1 });
    expect(s.combo).toBeGreaterThan(200);
    const c = s.combo;
    updateScore(s, frame({ signedLat: -1 }));
    expect(s.combo - c).toBeGreaterThan(350);
    expect(s.events.filter((e) => e.text.includes("ПЕРЕКЛАДКА")).length).toBe(1);
    run(s, 1, { signedLat: -1 });
    expect(s.events.filter((e) => e.text.includes("ПЕРЕКЛАДКА")).length).toBe(1);
  });

  it("смена знака при маленькой связке (≤ 200) — без бонуса", () => {
    const s = createScore();
    updateScore(s, frame({ signedLat: 1 }));
    updateScore(s, frame({ signedLat: -1 }));
    expect(s.events.some((e) => e.text.includes("ПЕРЕКЛАДКА"))).toBe(false);
  });

  // BUG-03 (medium, эксплойт таблиц лидеров): вторая ветка «перекладки через прямую» в scoring.ts
  // (`!s.drifting && s.grace > 0 && sign !== s.lastSign`) не проверяет `s.combo > 200`, в отличие от первой.
  // «Виляние» змейкой — кадр заноса влево, пара кадров прямо, кадр вправо — даёт +350 за каждый взмах руля
  // без настоящего дрифта: за ~5 с 49 «перекладок» ≈ 17 000 очков против ~600 за 5 с честного заноса 30°/60 км/ч.
  it("виляние без настоящей связки не фармит перекладки — BUG-03", () => {
    const s = createScore();
    let sign = 1;
    for (let i = 0; i < 50; i++) {
      updateScore(s, frame({ signedLat: sign }));
      run(s, 0.1, { angle: 0 });
      sign = -sign;
    }
    run(s, 2, { angle: 0 });
    expect(s.events.filter((e) => e.text.includes("ПЕРЕКЛАДКА")).length).toBe(0);
    expect(s.total).toBeLessThan(1000);
  });

  it("разворот не засчитывает угол для контрактов («Угол-Про» 60°+ не берётся кручением)", () => {
    const s = createScore();
    run(s, 1, { angle: 30 });
    for (let a = 30; a <= SPIN_ANGLE; a += 5) updateScore(s, frame({ angle: a }));
    updateScore(s, frame({ angle: SPIN_ANGLE + 20 }));
    run(s, 3, { angle: 0 });
    expect(s.maxAngle).toBeLessThan(60);
    // честный забанкованный занос на 65° — засчитывается
    run(s, 2, { angle: 65 });
    run(s, 3, { angle: 0 });
    expect(s.maxAngle).toBeCloseTo(65, 5);
  });

  it("перекладка через прямую (короткий выход из угла и заход в другую сторону) тоже считается", () => {
    const s = createScore();
    run(s, 2, { signedLat: 1 });
    run(s, 0.3, { angle: 2, signedLat: 1 });
    updateScore(s, frame({ signedLat: -1 }));
    expect(s.events.some((e) => e.text.includes("ПЕРЕКЛАДКА"))).toBe(true);
  });

  it("клиппинг: +500 × погода, только в заносе, кулдаун 6 с на точку, точки независимы", () => {
    const s = createScore();
    clipBonus(s, 1, 0, 1);
    expect(s.combo).toBe(0); // не в заносе
    updateScore(s, frame());
    const c0 = s.combo;
    clipBonus(s, 1, 10, 1.5);
    expect(s.combo - c0).toBe(750);
    clipBonus(s, 1, 15.9, 1);
    expect(s.combo - c0).toBe(750); // кулдаун
    clipBonus(s, 2, 15.9, 1);
    expect(s.combo - c0).toBe(1250); // другая точка
    clipBonus(s, 1, 16, 1);
    expect(s.combo - c0).toBe(1750); // кулдаун прошёл
  });
});

describe("оценка заезда", () => {
  it("границы грейдов включительно", () => {
    const cases: [number, string][] = [
      [0, "D"], [5999, "D"], [6000, "C"], [14999, "C"], [15000, "B"], [29999, "B"], [30000, "A"],
      [49999, "A"], [50000, "S"], [79999, "S"], [80000, "SS"], [119999, "SS"], [120000, "SSS"], [1e9, "SSS"], [-5, "D"],
    ];
    for (const [score, g] of cases) expect(grade(score), String(score)).toBe(g);
  });
});

describe("скоринг v2: стена, длина, большой угол", () => {
  it("у стены: вплотную ×2, на границе PROX_RANGE — ×1, событие одно с кулдауном", () => {
    const rate = (proximity: number) => {
      const s = createScore();
      run(s, 1, { proximity, angle: 30, speedKmh: 60 });
      return { combo: s.combo, ev: s.events.filter((e) => /СТЕН/.test(e.text)).length, prox: s.proxTime };
    };
    expect(rate(0).combo).toBeCloseTo(240, 0);
    expect(rate(PROX_RANGE).combo).toBeCloseTo(120, 0);
    expect(rate(Infinity).prox).toBe(0);
    expect(rate(0.3).ev).toBe(1);
    expect(rate(0.3).prox).toBeGreaterThan(0.9);
  });

  it("длина: каждые 100 м связки — бонус 150×номер отметки, длина считается в метрах", () => {
    const s = createScore();
    run(s, 6.2, { angle: 30, speedKmh: 72 }); // 20 м/с × 6.2 с = 124 м
    expect(s.comboDist).toBeCloseTo(124, 0);
    expect(s.events.some((e) => e.text.startsWith("100 м!"))).toBe(true);
    expect(s.nextMilestone).toBe(200);
    bank(s);
    expect(s.bestDist).toBeCloseTo(124, 0);
    expect(s.comboDist).toBe(0);
  });

  it("ЖЕСТЬ: угол ≥ DEEP_ANGLE дольше 0.8 с — один бонус за связку; разворот не засчитывается", () => {
    const s = createScore();
    run(s, 0.5, { angle: DEEP_ANGLE + 5 });
    expect(s.deepShown).toBe(false);
    run(s, 2, { angle: DEEP_ANGLE + 5 });
    expect(s.events.filter((e) => e.text.startsWith("ЖЕСТЬ")).length).toBe(1);
    const spin = createScore();
    run(spin, 2, { angle: SPIN_ANGLE + 5 });
    expect(spin.deepShown).toBe(false);
  });
});

