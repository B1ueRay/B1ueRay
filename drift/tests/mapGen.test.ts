import { describe, expect, it } from "vitest";
import { generateMap, parseSeed, periodSeed, seedCode, validateMap, THEMES } from "../src/data/mapGen";

describe("генератор карт", () => {
  it("один сид — одна и та же карта", () => {
    expect(JSON.stringify(generateMap(12345))).toBe(JSON.stringify(generateMap(12345)));
    expect(JSON.stringify(generateMap(12345))).not.toBe(JSON.stringify(generateMap(12346)));
  });

  it("код сида обратим", () => {
    for (const s of [0, 1, 777, 123456789, 2176782335]) expect(parseSeed(seedCode(s))).toBe(s);
    expect(periodSeed("day", new Date("2026-12-19T10:00:00Z"))).toBe(periodSeed("day", new Date("2026-12-19T23:00:00Z")));
  });

  it("300 случайных карт проходят проверку честности", () => {
    const bad: string[] = [];
    for (let s = 1; s <= 300; s++) {
      const theme = THEMES[s % THEMES.length].id;
      const errs = validateMap(generateMap(s * 7919, theme));
      if (errs.length) bad.push(`${s}: ${errs.join(", ")}`);
    }
    expect(bad).toEqual([]);
  });
});
