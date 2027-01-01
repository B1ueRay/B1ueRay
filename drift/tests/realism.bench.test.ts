/**
 * REALISM bench: настоящая физика против реальных машин (эталоны — tests/realism/reference.ts, docs/REALISM.md).
 *
 * Режимы (env):
 *  - по умолчанию — быстрый набор из 6 машин, «мягкий» режим: грубые нарушения здравого смысла валят тест,
 *    а расхождения с эталоном (WARN/FAIL) только печатаются — CI остаётся зелёным;
 *  - REALISM_FULL=1   — весь ростер (17 машин, ~15 с);
 *  - REALISM_WRITE=1  — переписать авто-блок в docs/REALISM_REPORT.md (ручной анализ вокруг маркеров сохраняется);
 *  - REALISM_STRICT=1 — любой FAIL по эталону валит тест (для ветки, где физику уже подогнали).
 *
 *   REALISM_FULL=1 REALISM_WRITE=1 npx vitest run tests/realism.bench.test.ts
 */
import { afterAll, describe, expect, it } from "vitest";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import process from "node:process";
import { CARS } from "../src/data/cars";
import { benchCar, type CarBench } from "./realism/harness";
import { CAR_REFS, DEFAULT_SUBSET } from "./realism/reference";
import { audioRows, gradeCar, renderReport, spliceReport } from "./realism/report";

const FULL = process.env.REALISM_FULL === "1";
const WRITE = process.env.REALISM_WRITE === "1";
const STRICT = process.env.REALISM_STRICT === "1";
const IDS = FULL ? CARS.map((c) => c.id) : DEFAULT_SUBSET;
const results: CarBench[] = [];
const t0 = performance.now();

describe("realism reference data", () => {
  it("каждая машина ростера имеет эталон, диапазоны осмысленны", () => {
    for (const c of CARS) expect(CAR_REFS.some((r) => r.carId === c.id), c.id).toBe(true);
    for (const r of CAR_REFS) {
      for (const k of ["t100", "topKmh", "brake100", "skidG", "cdA", "massKg", "weightFront", "peakTorqueNm"] as const) {
        expect(r[k].lo, `${r.carId}.${k}`).toBeLessThanOrEqual(r[k].hi);
        expect(r[k].lo, `${r.carId}.${k}`).toBeGreaterThan(0);
      }
    }
  });

  it("звук: основной тон вспышек = rpm/60 · цил/2 (4-тактный), rpm/60 · роторы (Ванкель)", () => {
    const rows = audioRows(CARS.map((c) => c.id));
    for (const r of rows) expect(r.g, `${r.carId} ${r.metric}: ${r.value} vs ${r.ref}`).toBe("PASS");
  });
});

describe(`realism bench (${FULL ? "full roster" : "subset"})`, () => {
  for (const id of IDS) {
    it(`${id}: полигон (0–100, vmax, 100–0, скидпад, дрифт, ручник)`, () => {
      const b = benchCar(id);
      results.push(b);
      // --- жёсткие границы здравого смысла: их нарушение — баг, а не «нереализм» ---
      expect(b.accel.t100, "0–100 не достигнуто").not.toBeNull();
      expect(b.accel.t100!).toBeGreaterThan(2);
      expect(b.accel.t100!).toBeLessThan(30);
      expect(b.top.kmh).toBeGreaterThan(120);
      expect(b.top.kmh).toBeLessThan(400);
      expect(b.brake.best).toBeGreaterThan(20);
      expect(b.brake.best).toBeLessThan(80);
      expect(b.brake.best).toBeLessThanOrEqual(b.brake.fullPedal + 1e-9);
      expect(b.skidpad.g).toBeGreaterThan(0.5);
      expect(b.skidpad.g).toBeLessThan(1.5);
      expect(b.handbrakeStock.peakSlipDeg).toBeGreaterThan(10);
      // --- мягкая часть: сравнение с эталоном ---
      const rows = gradeCar(b);
      const bad = rows.filter((r) => r.g !== "PASS");
      if (bad.length) console.log(`[realism] ${id}: ${bad.map((r) => `${r.g} ${r.metric} = ${r.value} (ref ${r.ref})`).join("; ")}`);
      if (STRICT) expect(rows.filter((r) => r.g === "FAIL").map((r) => r.metric)).toEqual([]);
    }, 60_000);
  }

  afterAll(() => {
    if (!WRITE || !results.length) return;
    const order = new Map(IDS.map((id, i) => [id, i]));
    results.sort((a, b) => order.get(a.carId)! - order.get(b.carId)!);
    const path = fileURLToPath(new URL("../docs/REALISM_REPORT.md", import.meta.url));
    const auto = renderReport(results, { full: FULL, seconds: (performance.now() - t0) / 1000 });
    writeFileSync(path, spliceReport(existsSync(path) ? readFileSync(path, "utf8") : null, auto));
  });
});
