import { describe, expect, it } from "vitest";
import { CARS } from "../src/data/cars";
import { ATELIERS, PARTS, STOCK_BUILD, kitMassKg, type Build } from "../src/data/parts";
import { params } from "./helpers";

/** Обвесы ателье: в основном внешний вид — на езду влияют чуть-чуть и без NaN. */
describe("обвесы ателье и версии морды", () => {
  it("каждое ателье есть в каталоге для бампера спереди, сзади и порогов, плюс 3 версии морды", () => {
    for (const slot of ["bumperF", "bumperR", "skirts"] as const)
      for (const a of ATELIERS) expect(PARTS.some((p) => p.slot === slot && p.value === a.id), `${slot}/${a.id}`).toBe(true);
    expect(PARTS.filter((p) => p.slot === "face").length).toBe(3);
  });

  it("масса и аэро меняются в разумных пределах на любой машине", () => {
    for (const car of CARS) {
      const base = params(car.id, STOCK_BUILD);
      for (const a of ATELIERS) {
        const b: Build = { ...STOCK_BUILD, bumperF: a.id, bumperR: a.id, skirts: a.id };
        const p = params(car.id, b);
        expect(Number.isFinite(p.mass) && Number.isFinite(p.downforce) && Number.isFinite(p.aeroFront)).toBe(true);
        expect(Math.abs(p.mass - base.mass)).toBeLessThanOrEqual(20);
        expect(p.mass - base.mass).toBeCloseTo(kitMassKg(b), 5);
        expect(p.aeroFront).toBeGreaterThan(0);
        expect(p.aeroFront).toBeLessThan(1);
        expect(p.drag).toBeLessThan(base.drag + 0.08);
      }
    }
  });

  it("сплиттер переносит прижим на перед: у Westcoast доля передней оси выше стока", () => {
    const s = params("toraZ86", STOCK_BUILD);
    const w = params("toraZ86", { ...STOCK_BUILD, bumperF: "west" });
    expect(w.aeroFront).toBeGreaterThan(s.aeroFront);
    expect(w.downforce * w.aeroFront).toBeGreaterThan(s.downforce * s.aeroFront);
  });
});
