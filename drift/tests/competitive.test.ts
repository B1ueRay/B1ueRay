import { describe, expect, it } from "vitest";
import { glicko2, newComp, rankOf, resolveMatch, setupMatch, startCup, playCupRound, performanceRating, botScore, submitBoard, cupPrize, CUP_WEEK_DAYS } from "../src/core/competitive";
import { mulberry32 } from "../src/data/mapGen";

describe("Glicko-2", () => {
  it("совпадает с примером из статьи Glickman", () => {
    const p = glicko2({ r: 1500, rd: 200, vol: 0.06, games: 0, wins: 0, peak: 1500 }, [
      { r: 1400, rd: 30, s: 1 }, { r: 1550, rd: 100, s: 0 }, { r: 1700, rd: 300, s: 0 },
    ]);
    expect(p.r).toBeCloseTo(1464.06, 1);
    expect(p.rd).toBeCloseTo(151.52, 1);
    expect(p.vol).toBeCloseTo(0.05999, 4);
  });
});

describe("ранги и матчи", () => {
  it("калибровка, затем ранг", () => {
    expect(rankOf(1500, 2).label).toMatch(/Калибровка/);
    expect(rankOf(1500, 10).label).toMatch(/Клиппер|Дымарь|Перекладка/);
    expect(rankOf(3000, 10).label).toBe("Легенда Синдиката");
  });

  it("шкала очков абсолютная: результат среднего бота ≈ рейтинг 1500", () => {
    const rnd = mulberry32(1);
    let sum = 0;
    for (let i = 0; i < 400; i++) sum += botScore({ r: 1500 }, "C", 90, 1, rnd);
    expect(Math.abs(performanceRating(sum / 400, "C", 90, 1) - 1500)).toBeLessThan(60);
  });

  it("сильный результат поднимает рейтинг, слабый — опускает", () => {
    const c = newComp();
    const now = new Date("2026-12-19T12:00:00Z");
    const m = setupMatch(c, "duel", now, mulberry32(3));
    const up = resolveMatch(c, m, 40000, "D", 1, now);
    expect(up.win).toBe(true);
    expect(up.delta).toBeGreaterThan(0);
    const m2 = setupMatch(c, "duel", now, mulberry32(4));
    const down = resolveMatch(c, m2, 100, "D", 1, now);
    expect(down.win).toBe(false);
    expect(down.delta).toBeLessThan(0);
  });

  it("турнир доигрывается до конца и выдаёт место", () => {
    const c = newComp();
    const cup = startCup(c, new Date("2026-12-19T12:00:00Z"), 1);
    let guard = 0;
    while (!cup.done && guard++ < 5) playCupRound(cup, 1e6, "D", 1, 90);
    expect(cup.done).toBe(true);
    expect(cup.place).toBe(1);
    expect(cup.alive.filter(Boolean).length).toBe(1);
  });

  describe("кубок не фармится (ручной QA: вылет в 1/4 с 0 очков давал $800 + 60 REP бесконечно)", () => {
    const now = new Date("2026-12-19T12:00:00Z");
    const loseFirst = (c: ReturnType<typeof newComp>, day: number) => {
      const cup = startCup(c, now, day);
      while (!cup.done) playCupRound(cup, 0, "D", 1, 90);
      return cup;
    };

    it("вылет в четвертьфинале с 0 очков — без денег и REP", () => {
      const cup = loseFirst(newComp(), 1);
      expect(cup.place).toBe(5);
      const p = cupPrize(cup, false);
      expect(p.cash).toBe(0);
      expect(p.rep).toBe(0);
    });

    it("призовой турнир — один на игровую неделю; остальные — без денег, но доигрываются", () => {
      const c = newComp();
      const first = startCup(c, now, 3);
      expect(first.paid).toBe(true);
      while (!first.done) playCupRound(first, 1e6, "D", 1, 90);
      expect(cupPrize(first, false).cash).toBeGreaterThan(0);
      // та же игровая неделя (дни 1–7): сколько ни играй — ни $, ни REP, даже за победу
      let farmed = 0;
      for (let day = 3; day <= CUP_WEEK_DAYS; day++) {
        const cup = startCup(c, now, day);
        expect(cup.paid).toBe(false);
        while (!cup.done) playCupRound(cup, 1e6, "D", 1, 90);
        expect(cup.place).toBe(1);
        const p = cupPrize(cup, false);
        farmed += p.cash + p.rep;
      }
      expect(farmed).toBe(0);
      // следующая игровая неделя — снова призовой
      const next = startCup(c, now, CUP_WEEK_DAYS + 1);
      expect(next.paid).toBe(true);
      while (!next.done) playCupRound(next, 1e6, "D", 1, 90);
      expect(cupPrize(next, false).cash).toBeGreaterThan(0);
    });

    it("сдавшийся не получает ничего", () => {
      const c = newComp();
      const cup = startCup(c, now, 1);
      while (!cup.done) playCupRound(cup, 1e6, "D", 1, 90);
      expect(cupPrize(cup, true)).toMatchObject({ cash: 0, rep: 0 });
    });
  });

  it("личный рекорд в таблице трассы", () => {
    const c = newComp();
    expect(submitBoard(c, "k", { name: "me", value: 5000, car: "x", date: "" }, "drift")).toBe(true);
    expect(submitBoard(c, "k", { name: "me", value: 4000, car: "x", date: "" }, "drift")).toBe(false);
    expect(submitBoard(c, "t", { name: "me", value: 80, car: "x", date: "" }, "timeAttack")).toBe(true);
    expect(submitBoard(c, "t", { name: "me", value: 75, car: "x", date: "" }, "timeAttack")).toBe(true);
  });
});

describe("анти-фарм", () => {
  it("сдача матча — поражение без денег", () => {
    const c = newComp();
    const now = new Date("2026-12-19T12:00:00Z");
    const o = resolveMatch(c, setupMatch(c, "duel", now, mulberry32(9)), 999999, "D", 1, now, true);
    expect(o.win).toBe(false);
    expect(o.cash).toBe(0);
    expect(o.rep).toBe(0);
  });

  it("на калибровке соперники мягче: средний новичок (~6k) выигрывает часть матчей", () => {
    const c = newComp();
    const now = new Date("2026-12-19T12:00:00Z");
    let wins = 0;
    for (let i = 0; i < 40; i++) {
      const cc = newComp();
      if (resolveMatch(cc, setupMatch(cc, "duel", now, mulberry32(100 + i)), 6500, "D", 1, now).win) wins++;
    }
    expect(wins).toBeGreaterThan(10);
    expect(wins).toBeLessThan(38);
    void c;
  });
});
