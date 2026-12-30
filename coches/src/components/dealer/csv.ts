import { BODIES, CATALOG, COLORS, FUELS, TRANSMISSIONS, isCategory, type Category } from "@/data/catalog";
import { PROVINCES } from "@/data/provinces";
import { labels } from "@/i18n/labels";
import { estimateBadge } from "@/lib/badge";
import { OTHER, parsePatch, type Patch } from "@/lib/listing-rules";
import { normalize, slugify } from "@/lib/slug";

/** Spanish column names on purpose: one template for every language. */
export const COLUMNS = ["categoria", "marca", "modelo", "version", "estado", "anio", "mes", "km", "precio", "combustible", "cambio", "carroceria", "potencia_cv", "cilindrada", "puertas", "plazas", "color", "propietarios", "itv_hasta", "garantia_meses", "iva_deducible", "provincia", "localidad", "bastidor", "matricula", "descripcion"] as const;
type Col = (typeof COLUMNS)[number];
const REQUIRED: readonly Col[] = ["marca", "modelo", "anio", "km", "precio", "combustible", "cambio", "carroceria"];
export const MAX_ROWS = 200, MAX_BYTES = 1024 * 1024;
export const TEMPLATE = "\uFEFF" + [COLUMNS.join(";"), "coches;Seat;León;1.5 TSI FR;segunda mano;2021;5;48000;18900;gasolina;manual;compacto;150;1498;5;5;azul;1;2027-05-31;12;no;madrid;Getafe;;;Borra esta fila de ejemplo. Escribe aquí la descripción del vehículo."].join("\r\n") + "\r\n";

/** Excel in Spain often saves Windows-1252. */
export function decode(b: Uint8Array) { try { return new TextDecoder("utf-8", { fatal: true }).decode(b); } catch { return new TextDecoder("windows-1252").decode(b); } }
export function parseCsv(text: string): string[][] {
  const s = text.replace(/^\uFEFF/, ""), first = s.split(/\r?\n/, 1)[0], sep = [";", ",", "\t"].map((c) => [first.split(c).length, c] as const).sort((a, b) => b[0] - a[0])[0][1];
  const rows: string[][] = []; let row: string[] = [], cell = "", q = false;
  const endRow = () => { row.push(cell); cell = ""; if (row.some((c) => c.trim())) rows.push(row); row = []; };
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) { if (c === '"') { if (s[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
    else if (c === '"' && !cell.trim()) { q = true; cell = ""; }
    else if (c === sep) { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") { if (c === "\r" && s[i + 1] === "\n") i++; endRow(); }
    else cell += c;
  }
  endRow();
  return rows;
}
/** A text starting with = + - @ would run as a formula if someone later opens an export in a spreadsheet. */
export const defuse = (s: string) => s.replace(/^[\s=+\-@]+/, "").trim();
/** Accepts our code or its Spanish, English or Russian name. */
const choice = (v: string, ok: readonly string[], group: "fuel" | "transmission" | "body" | "color" | "category" | "condition") => {
  const n = normalize(v.trim());
  return ok.find((k) => normalize(k) === n || (["es", "en", "ru"] as const).some((l) => normalize((labels[l][group] as Record<string, string>)[k] ?? "") === n));
};
export type RowError = { row: number; col: string; code: string; info?: string };
export function readRows(rows: string[][]): { error?: "empty" | "rows" | "header"; missing?: string[]; items: Patch[]; errors: RowError[] } {
  if (rows.length < 2) return { error: "empty", items: [], errors: [] };
  const head = rows[0].map((h) => normalize(h.trim()).replace(/[^a-z0-9]+/g, "_").replace(/^ano$/, "anio"));
  const missing = REQUIRED.filter((c) => !head.includes(c));
  if (missing.length) return { error: "header", missing, items: [], errors: [] };
  if (rows.length - 1 > MAX_ROWS) return { error: "rows", items: [], errors: [] };
  const items: Patch[] = [], errors: RowError[] = [], vins = new Set<string>();
  rows.slice(1).forEach((r, i) => {
    const row = i + 2, get = (c: Col) => (r[head.indexOf(c)] ?? "").trim().slice(0, 6000), bad = (col: Col, code: string, info?: string) => { errors.push({ row, col, code, info }); };
    for (const c of REQUIRED) if (!get(c)) bad(c, "required");
    const pick = (c: Col, ok: readonly string[], g: Parameters<typeof choice>[2]) => { const v = get(c); if (!v) return ""; const k = choice(v, ok, g); if (!k) bad(c, "choice", ok.join(", ")); return k ?? ""; };
    const cat = (get("categoria") ? pick("categoria", Object.keys(CATALOG), "category") : "coches") as Category;
    if (!isCategory(cat)) return;
    const cond = get("estado") ? pick("estado", ["used", "km0", "new"], "condition") : "used";
    if (cond === "new") bad("estado", "cond");
    const mk = slugify(get("marca")), make = get("marca") ? CATALOG[cat].find((m) => m.slug === mk) : undefined;
    if (get("marca") && !make) bad("marca", "make");
    const md = slugify(get("modelo")), model = make?.models.find((m) => m.slug === md), prov = get("provincia") && slugify(get("provincia"));
    const province = PROVINCES.find((p) => p[0] === prov || slugify(p[1]) === prov)?.[0];
    if (prov && !province) bad("provincia", "other");
    const warranty = get("garantia_meses") || "12";
    const { patch, errors: e } = parsePatch({
      category: cat, make: make?.slug ?? "", model: model?.slug ?? (make ? OTHER : ""), modelName: model?.name ?? defuse(get("modelo")), version: defuse(get("version")), condition: cond || "used",
      year: get("anio"), month: get("mes"), km: get("km"), price: get("precio").replace(/[,.]00$/, "").replace(/€/g, ""), fuel: pick("combustible", FUELS, "fuel"), transmission: pick("cambio", TRANSMISSIONS, "transmission"), body: pick("carroceria", BODIES[cat], "body"),
      powerCv: get("potencia_cv"), displacement: get("cilindrada"), doors: get("puertas"), seats: get("plazas"), color: pick("color", COLORS, "color"), owners: get("propietarios"), itvUntil: get("itv_hasta").replace(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/, (_, d, m, y) => `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`),
      warrantyMonths: warranty, vatDeductible: /^(1|si|sí|s|yes|true|x|да)$/i.test(get("iva_deducible")), vin: get("bastidor"), plate: get("matricula"), city: defuse(get("localidad")), description: defuse(get("descripcion")), ...(province && { province }),
    });
    const cols: Record<string, Col> = { modelName: "modelo", version: "version", year: "anio", month: "mes", km: "km", price: "precio", powerCv: "potencia_cv", displacement: "cilindrada", doors: "puertas", seats: "plazas", owners: "propietarios", itvUntil: "itv_hasta", warrantyMonths: "garantia_meses", vin: "bastidor", plate: "matricula", city: "localidad", description: "descripcion" };
    for (const [f, code] of Object.entries(e)) bad(cols[f] ?? "categoria", ["number", "range", "long", "vin", "plate"].includes(code) ? code : "other");
    if (!e.warrantyMonths && cond === "used" && (patch.warrantyMonths ?? 0) < 12) bad("garantia_meses", "warranty");
    if (patch.vin) { if (vins.has(patch.vin)) bad("bastidor", "vinTaken"); vins.add(patch.vin); }
    items.push({ ...patch, ...(patch.year && patch.fuel ? { badge: estimateBadge(patch.fuel, patch.year, null, cat) } : {}) });
  });
  return { items, errors };
}
