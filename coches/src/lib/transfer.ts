import { provinceCcaa } from "@/data/provinces";
/**
 * Cost of changing the owner of a used car between private people: regional transfer tax (ITP) plus the DGT fee.
 * Every figure carries its date, source and confidence. Update this file when the regions or the DGT change them.
 * The rules cover cars only. Unknown facts (exact registration day, fiscal horsepower) widen the result to a range instead of being guessed.
 */
export type Confidence = "official" | "secondary" | "unconfirmed";
export const TRANSFER_CHECKED = "2026-12-26";
export const DGT_FEE = { eur: 55.7, code: "1.5", year: 2026, confidence: "secondary" as Confidence, source: "https://sede.dgt.gob.es/es/vehiculos/transferencias-de-vehiculos/cambio-de-titularidad/" };
export const DGT_REPORT_FEE = { eur: 8.67, code: "4.1", year: 2026, confidence: "official" as Confidence, source: "https://sede.dgt.gob.es/es/vehiculos/informacion-de-vehiculos/informe-de-un-vehiculo/" };

type Facts = { age: number; cc: number | null; cvf: number | null; base: number; zero: boolean };
/** Either a percentage of the taxable base or a fixed amount range */
type Quota = { rate: number } | { fixed: [number, number] };
/** Codes of the caveats, translated in src/i18n/tools.ts */
export type TransferNote = "dealer" | "base" | "cvf" | "age" | "cc" | "oldFixed" | "zeroEmission" | "catalunyaOld" | "galiciaOld" | "vcTable" | "foral" | "extremadura" | "ceutaMelilla" | "rioja";
export type CcaaRule = {
  name: string; rate: number; confidence: Confidence; source: string;
  /** Tax office to check with */
  office: string;
  usesCvf?: boolean; notes?: TransferNote[]; quota?: (f: Facts) => Quota | null;
};
const G = "https://gestoria247.com/herramientas/calculadora-itp-coche";
const CRONISTA = "https://www.cronista.com/espana/actualidad-es/atencion-conductores-estos-son-los-impuestos-que-deberan-pagar-los-coches-usados";
const over15 = (f: Facts): Quota | null => (f.cvf != null && f.cvf > 15 ? { rate: 8 } : null);
const fixed = (n: number, m = n): Quota => ({ fixed: [n, m] });

export const CCAA: Record<string, CcaaRule> = {
  AN: { name: "Andalucía", rate: 4, confidence: "official", source: "https://www.juntadeandalucia.es/sites/default/files/2024-07/ATRIAN_GUIA_ITPAJD.pdf", office: "https://www.juntadeandalucia.es/agenciatributariadeandalucia/", usesCvf: true, quota: over15 },
  AR: { name: "Aragón", rate: 4, confidence: "official", source: "https://www.aragon.es/-/transmisiones-patrimoniales-onerosas", office: "https://www.aragon.es/",
    quota: (f) => (f.age > 10 && f.cc != null && f.cc <= 2000 ? fixed(f.cc <= 1000 ? 0 : f.cc <= 1500 ? 20 : 30) : null) },
  AS: { name: "Asturias", rate: 4, confidence: "unconfirmed", source: CRONISTA, office: "https://www.tributasenasturias.es/", usesCvf: true, quota: over15 },
  IB: { name: "Illes Balears", rate: 4, confidence: "unconfirmed", source: CRONISTA, office: "https://www.atib.es/", usesCvf: true, quota: over15 },
  CN: { name: "Canarias", rate: 5.5, confidence: "secondary", source: "https://taxdown.es/informacion-impuestos/itp-canarias", office: "https://www3.gobiernodecanarias.org/tributos/atc/",
    quota: (f) => (f.age > 10 && f.cc != null && f.cc <= 2000 ? fixed(f.cc <= 1000 ? 40 : f.cc <= 1500 ? 70 : 115) : null) },
  CB: { name: "Cantabria", rate: 8, confidence: "unconfirmed", source: CRONISTA, office: "https://www.agenciacantabratributaria.es/" },
  CM: { name: "Castilla-La Mancha", rate: 6, confidence: "official", source: "https://portaltributario.jccm.es/files/documentos/pdf/20260330/36-2026_itpajd_tpo.pdf", office: "https://portaltributario.jccm.es/" },
  CL: { name: "Castilla y León", rate: 5, confidence: "official", source: "https://tributos.jcyl.es/web/es/preguntas-frecuentes/compra-vehiculo-usado.html", office: "https://tributos.jcyl.es/", usesCvf: true, quota: over15 },
  CT: { name: "Cataluña", rate: 5, confidence: "secondary", source: "https://gestoria247.com/blog/itp-transferencia-vehiculo-cataluna", office: "https://atc.gencat.cat/",
    quota: (f) => (f.zero || f.age >= 10 ? { rate: 0 } : null) },
  VC: { name: "Comunitat Valenciana", rate: 6, confidence: "unconfirmed", source: "https://gestoria247.com/blog/itp-transferencia-vehiculo-comunidad-valenciana", office: "https://atv.gva.es/", notes: ["vcTable"],
    quota: (f) => (f.age > 5 && f.base < 20000 ? fixed(10, 280) : f.base >= 20000 || (f.cc != null && f.cc > 2000) ? { rate: 8 } : null) },
  EX: { name: "Extremadura", rate: 6, confidence: "unconfirmed", source: "https://taxdown.es/informacion-impuestos/itp-extremadura", office: "https://portaltributario.juntaex.es/", notes: ["extremadura"] },
  GA: { name: "Galicia", rate: 3, confidence: "official", source: "https://www.atriga.gal/documents/20632401/20633327/MK620-instrucciones-es-13042026.pdf/", office: "https://www.atriga.gal/",
    quota: (f) => (f.zero || (f.age >= 15 && f.cc != null && f.cc <= 1599) ? { rate: 0 } : null) },
  MD: { name: "Comunidad de Madrid", rate: 4, confidence: "secondary", source: "https://gestoria247.com/blog/itp-transferencia-vehiculo-madrid", office: "https://www.comunidad.madrid/servicios/atencion-contribuyente" },
  MC: { name: "Región de Murcia", rate: 4, confidence: "secondary", source: "https://taxdown.es/informacion-impuestos/itp-murcia", office: "https://agenciatributaria.carm.es/",
    quota: (f) => (f.age > 12 && f.cc != null ? (f.cc <= 1000 ? fixed(0) : fixed(30, 75)) : null) },
  NC: { name: "Navarra", rate: 4, confidence: "unconfirmed", source: CRONISTA, office: "https://www.navarra.es/es/hacienda", notes: ["foral"] },
  PV: { name: "Euskadi", rate: 4, confidence: "unconfirmed", source: CRONISTA, office: "https://www.euskadi.eus/", notes: ["foral"] },
  RI: { name: "La Rioja", rate: 4, confidence: "unconfirmed", source: CRONISTA, office: "https://www.larioja.org/tributos/es", notes: ["rioja"] },
  CE: { name: "Ceuta", rate: 4, confidence: "unconfirmed", source: G, office: "https://sede.agenciatributaria.gob.es/", notes: ["ceutaMelilla"] },
  ML: { name: "Melilla", rate: 4, confidence: "unconfirmed", source: G, office: "https://sede.agenciatributaria.gob.es/", notes: ["ceutaMelilla"] },
};
export type TransferInput = {
  province: string; price: number; year: number; fuel?: string; seller: "particular" | "profesional";
  /** Displacement in cm³ */
  cc?: number | null;
  /** Fiscal horsepower (P.2 / "potencia fiscal" in the technical sheet), not engine CV */
  cvf?: number | null;
  /** Value from the Hacienda tables (Orden HAC/1501/2025 for 2026), when the user knows it */
  tableValue?: number | null; now?: Date;
};
export type TransferResult = {
  ccaa: CcaaRule; taxable: boolean; base: number; itp: { min: number; max: number };
  /** Percentages that may apply; empty when the amount is fixed */
  rates: number[]; fixed: boolean; dgt: number; total: { min: number; max: number }; notes: TransferNote[]; confidence: Confidence; checked: string;
};
const cents = (n: number) => Math.round(n * 100) / 100;
export function transferCost(i: TransferInput): TransferResult | null {
  const rule = CCAA[provinceCcaa(i.province) ?? ""];
  if (!rule || !(i.price > 0) || !(i.year > 1900)) return null;
  const base = Math.max(i.price, i.tableValue || 0), dgt = DGT_FEE.eur;
  if (i.seller === "profesional")
    return { ccaa: rule, taxable: false, base, itp: { min: 0, max: 0 }, rates: [], fixed: false, dgt, total: { min: dgt, max: dgt }, notes: ["dealer"], confidence: "secondary", checked: TRANSFER_CHECKED };
  const now = i.now ?? new Date(), notes = new Set<TransferNote>(["base", ...(rule.notes ?? [])]);
  const elapsed = (month: number, day: number) => Math.max(0, (now.getTime() - Date.UTC(i.year, month, day)) / (365.25 * 86400000));
  const zero = i.fuel === "electrico", cc = zero ? 0 : i.cc || null;
  // 15 fiscal hp is only out of reach for certain below ~1,850 cm³ (six cylinders); electric cars are rated by power
  const cvfs = i.cvf ? [i.cvf] : rule.usesCvf && (zero || cc == null || cc > 1850) ? [1, 99] : [1];
  const ages = [elapsed(11, 31), elapsed(0, 1)];
  const ccs = cc != null ? [cc] : [900, 1300, 1800, 2500];
  const seen = (fs: Facts[]) => fs.map((f) => rule.quota?.(f) ?? { rate: rule.rate });
  const make = (a: number[], c: (number | null)[], v: number[]) => a.flatMap((age) => c.flatMap((x) => v.map((cvf) => ({ age, cc: x, cvf, base, zero }))));
  const quotas = seen(make(ages, ccs, cvfs)), key = (q: Quota[]) => new Set(q.map((x) => JSON.stringify(x))).size;
  if (cvfs.length > 1 && key(seen(make([ages[0]], [ccs[0]], cvfs))) > 1) notes.add("cvf");
  if (ccs.some((c) => key(seen(make(ages, [c], [cvfs[0]]))) > 1)) notes.add("age");
  if (ccs.length > 1 && ages.some((a) => key(seen(make([a], ccs, [cvfs[0]]))) > 1)) notes.add("cc");
  if (quotas.some((q) => "fixed" in q)) notes.add("oldFixed");
  if (zero && (rule === CCAA.CT || rule === CCAA.GA)) notes.add("zeroEmission");
  else if (rule === CCAA.CT && ages[1] >= 10) notes.add("catalunyaOld");
  else if (rule === CCAA.GA && quotas.some((q) => "rate" in q && q.rate === 0)) notes.add("galiciaOld");
  const lo = quotas.map((q) => ("fixed" in q ? q.fixed[0] : (base * q.rate) / 100)), hi = quotas.map((q) => ("fixed" in q ? q.fixed[1] : (base * q.rate) / 100));
  const itp = { min: cents(Math.min(...lo)), max: cents(Math.max(...hi)) };
  return {
    ccaa: rule, taxable: true, base, itp, rates: [...new Set(quotas.flatMap((q) => ("rate" in q ? [q.rate] : [])))].sort((a, b) => a - b), fixed: quotas.some((q) => "fixed" in q),
    dgt, total: { min: cents(itp.min + dgt), max: cents(itp.max + dgt) }, notes: [...notes], confidence: rule.confidence, checked: TRANSFER_CHECKED,
  };
}
