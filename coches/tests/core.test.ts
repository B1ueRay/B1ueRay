import { describe, expect, it } from "vitest";
import { estimateBadge } from "@/lib/badge";
import { dealOf, marketPrice, suspiciouslyCheap } from "@/lib/pricing";
import { filtersToPath, parseFilters, pathToFilters } from "@/lib/search";
import { safeBack } from "@/lib/safe-back";
import { listingPath } from "@/lib/format";
import { CATALOG, CATEGORIES } from "@/data/catalog";
import { PROVINCES } from "@/data/provinces";
import { localePath } from "@/i18n";

describe("filters", () => {
  it("round-trips through the URL", () => {
    const f = parseFilters("coches", ["seat", "leon"], { precio_max: "15000", combustible: "gasolina,diesel", provincia: "madrid", chollo: "1", orden: "precio", pagina: "3" })!;
    expect(pathToFilters(filtersToPath(f))).toEqual(f);
  });
  it("drops junk and rejects unknown routes", () => {
    const f = parseFilters("coches", [], { precio_max: "-5", combustible: "plutonio", provincia: "narnia", orden: "x", pagina: "99999999999", carroceria: ["suv", "scooter"] })!;
    expect(f).toMatchObject({ priceMax: undefined, fuel: [], province: undefined, sort: "relevancia", page: 1, body: ["suv"] });
    for (const bad of [["barcos", []], ["coches", ["nope"]], ["coches", ["seat", "golf"]], ["coches", ["seat", "leon", "x"]]] as [string, string[]][]) expect(parseFilters(bad[0], bad[1], {})).toBeNull();
  });
});
describe("market price", () => {
  const comps = [9000, 9500, 10000, 10500, 11000].map((price) => ({ price, year: 2020, km: 50000 }));
  it("needs a sample", () => expect(marketPrice({ year: 2020, km: 50000 }, comps.slice(1))).toBeNull());
  it("is the median and moves with mileage and age", () => {
    expect(marketPrice({ year: 2020, km: 50000 }, comps)!.price).toBe(10000);
    expect(marketPrice({ year: 2020, km: 150000 }, comps)!.price).toBeLessThan(10000);
    expect(marketPrice({ year: 2022, km: 50000 }, comps)!.price).toBeGreaterThan(10000);
  });
  it("grades and flags", () => { expect([8500, 9400, 10000, 12000].map((p) => dealOf(p, 10000))).toEqual(["great", "good", "fair", "high"]); expect(suspiciouslyCheap(4000, 10000)).toBe(true); expect(suspiciouslyCheap(4000, null)).toBe(false); });
});
it("estimates DGT badges", () => {
  expect(estimateBadge("electrico", 2015)).toBe("0"); expect(estimateBadge("phev", 2021, 50)).toBe("0"); expect(estimateBadge("phev", 2021, 30)).toBe("ECO"); expect(estimateBadge("hibrido", 2019)).toBe("ECO");
  expect(estimateBadge("diesel", 2016)).toBe("C"); expect(estimateBadge("diesel", 2010)).toBe("B"); expect(estimateBadge("gasolina", 2003)).toBe("B"); expect(estimateBadge("diesel", 2001)).toBe("none");
});
it("only redirects inside the site", () => {
  expect(safeBack("/coches?provincia=madrid")).toBe("/coches?provincia=madrid");
  for (const x of ["//evil.com", "/\\evil.com", "https://evil.com", "javascript:alert(1)", "/a\nb", ["/x"], undefined]) expect(safeBack(x)).toBe("/cuenta");
});
it("has a clean catalogue", () => {
  expect(PROVINCES).toHaveLength(52);
  for (const c of CATEGORIES) { const s = CATALOG[c].map((m) => m.slug); expect(new Set(s).size).toBe(s.length); for (const m of CATALOG[c]) { const k = m.models.map((x) => x.slug); expect(new Set(k).size, `${c}/${m.slug}`).toBe(k.length); for (const x of [m.slug, ...k]) expect(x).toMatch(/^[a-z0-9-]+$/); } }
});
it("builds localized and listing paths", () => {
  expect(localePath("es", "/coches")).toBe("/coches"); expect(localePath("ru", "/")).toBe("/ru"); expect(localePath("en", "/api/x")).toBe("/api/x");
  expect(listingPath({ id: 7, make: "seat", modelName: "León", version: "1.5 TSI", year: 2020 })).toBe("/anuncio/seat-leon-1-5-tsi-2020-7");
});
