import { BADGES, BODIES, CATALOG, FUELS, isCategory, TRANSMISSIONS, type Category } from "@/data/catalog";
import { isProvince } from "@/data/provinces";
import { normalize } from "./slug";

/** URL contract (Spanish, shared by search page, saved searches, alerts, sitemap): /{category}/{make?}/{model?}?provincia=… */
export type Filters = {
  category: Category; make?: string; model?: string; q?: string; province?: string;
  priceMin?: number; priceMax?: number; yearMin?: number; yearMax?: number; kmMax?: number; cvMin?: number;
  fuel: string[]; transmission?: string; body: string[]; badge: string[]; seller?: "particular" | "profesional";
  condition?: string; color?: string; seatsMin?: number;
  deal?: boolean; verified?: boolean; noRepair?: boolean; vat?: boolean; exchange?: boolean; warranty?: boolean;
  sort: Sort; page: number;
};
export const SORTS = ["relevancia", "recientes", "precio", "precio_desc", "km", "anio", "oferta"] as const;
export type Sort = (typeof SORTS)[number];
type SP = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)?.trim() || undefined;
const int = (v: string | string[] | undefined, max = 10_000_000) => { const s = one(v); if (!s || !/^\d{1,8}$/.test(s)) return undefined; return Math.min(Number(s), max); };
const many = (v: string | string[] | undefined, ok: readonly string[]) => [...new Set((Array.isArray(v) ? v : (v ?? "").split(",")).flatMap((x) => x.split(",")).filter((x) => ok.includes(x)))];

export function parseFilters(category: string, path: string[], sp: SP): Filters | null {
  if (!isCategory(category) || path.length > 2) return null;
  const make = path[0] ?? one(sp.marca);
  const def = make ? CATALOG[category].find((m) => m.slug === make) : undefined;
  if (path[0] && !def) return null;
  const model = def ? (path[1] ?? one(sp.modelo)) : undefined;
  if (path[1] && !def?.models.some((m) => m.slug === model)) return null;
  const sort = one(sp.orden), seller = one(sp.vendedor), cond = one(sp.estado), prov = one(sp.provincia), tr = one(sp.cambio);
  return {
    category, make: def?.slug, model: def?.models.some((m) => m.slug === model) ? model : undefined,
    q: one(sp.q)?.slice(0, 80), province: isProvince(prov) ? prov : undefined,
    priceMin: int(sp.precio_min), priceMax: int(sp.precio_max), yearMin: int(sp.anio_min, 2100), yearMax: int(sp.anio_max, 2100), kmMax: int(sp.km_max), cvMin: int(sp.cv_min, 3000),
    fuel: many(sp.combustible, FUELS), transmission: (TRANSMISSIONS as readonly string[]).includes(tr!) ? tr : undefined,
    body: many(sp.carroceria, BODIES[category]), badge: many(sp.etiqueta, BADGES),
    seller: seller === "particular" || seller === "profesional" ? seller : undefined,
    condition: ["used", "km0", "new"].includes(cond!) ? cond : undefined, color: one(sp.color)?.slice(0, 20), seatsMin: int(sp.plazas_min, 60),
    deal: one(sp.chollo) === "1", verified: one(sp.verificado) === "1", noRepair: one(sp.sin_averias) === "1", vat: one(sp.iva) === "1", exchange: one(sp.cambio_vehiculo) === "1", warranty: one(sp.garantia) === "1",
    sort: (SORTS as readonly string[]).includes(sort!) ? (sort as Sort) : "relevancia", page: Math.max(1, Math.min(int(sp.pagina) ?? 1, 500)),
  };
}
export function filtersToPath(f: Partial<Filters> & { category: Category }): string {
  const p = new URLSearchParams();
  const set = (k: string, v: unknown) => { if (v !== undefined && v !== "" && v !== false && !(Array.isArray(v) && !v.length)) p.set(k, v === true ? "1" : Array.isArray(v) ? v.join(",") : String(v)); };
  set("q", f.q); set("provincia", f.province); set("precio_min", f.priceMin); set("precio_max", f.priceMax); set("anio_min", f.yearMin); set("anio_max", f.yearMax);
  set("km_max", f.kmMax); set("cv_min", f.cvMin); set("combustible", f.fuel); set("cambio", f.transmission); set("carroceria", f.body); set("etiqueta", f.badge);
  set("vendedor", f.seller); set("estado", f.condition); set("color", f.color); set("plazas_min", f.seatsMin); set("chollo", f.deal); set("verificado", f.verified);
  set("sin_averias", f.noRepair); set("iva", f.vat); set("cambio_vehiculo", f.exchange); set("garantia", f.warranty);
  if (f.sort && f.sort !== "relevancia") set("orden", f.sort);
  if (f.page && f.page > 1) set("pagina", f.page);
  const q = p.toString().replace(/%2C/g, ",");
  return `/${[f.category, f.make, f.make && f.model].filter(Boolean).join("/")}${q ? `?${q}` : ""}`;
}
/** Parse a stored canonical path back into filters. */
export function pathToFilters(path: string): Filters | null {
  const [p, q = ""] = path.split("?");
  const seg = p.split("/").filter(Boolean);
  return seg.length ? parseFilters(seg[0], seg.slice(1), Object.fromEntries(new URLSearchParams(q))) : null;
}
export const countActive = (f: Filters) => [f.province, f.priceMin, f.priceMax, f.yearMin, f.yearMax, f.kmMax, f.cvMin, f.transmission, f.seller, f.condition, f.color, f.seatsMin, f.deal, f.verified, f.noRepair, f.vat, f.exchange, f.warranty, f.q].filter(Boolean).length + f.fuel.length + f.body.length + f.badge.length;
export const tokens = (q: string) => normalize(q).split(/\s+/).filter(Boolean).slice(0, 6);
