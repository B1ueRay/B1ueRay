import { ALL_EQUIPMENT, BADGES, BODIES, COLORS, DRIVETRAINS, findMake, findModel, FUELS, isCategory, TRANSMISSIONS, type Category } from "@/data/catalog";
import { isProvince } from "@/data/provinces";
import type { Listing } from "@/db/schema";

/** Rules for seller-entered listing data. Pure: used by the form, the actions and tests. */
export const MAX_PHOTOS = 20;
export const OTHER = "otro";
/** "Not filled in yet" for the NOT NULL km column of a draft (0 km is a real value). */
export const KM_UNSET = -1;

export type Patch = Partial<Pick<Listing, (typeof FIELDS)[number]>>;
export const FIELDS = ["category", "make", "model", "modelName", "version", "condition", "year", "month", "km", "price", "fuel", "transmission", "body", "drivetrain", "powerCv", "displacement", "doors", "seats", "color", "badge", "co2", "consumption", "rangeKm", "itvUntil", "owners", "equipment", "description", "serviceBook", "accidentFree", "needsRepair", "imported", "negotiable", "exchange", "vatDeductible", "warrantyMonths", "vin", "plate", "province", "city", "phone", "showPhone"] as const;
export type FieldName = (typeof FIELDS)[number];
/** Changing any of these on a published ad means it is a different vehicle or claim, so it is reviewed again. */
export const MATERIAL: readonly FieldName[] = ["category", "make", "model", "modelName", "version", "condition", "year", "month", "km", "fuel", "vin"];

export type ErrorCode = "required" | "number" | "range" | "choice" | "long" | "short" | "vin" | "vinTaken" | "plate" | "phone" | "date" | "future" | "warranty" | "noWarranty" | "photo" | "dealerOnly" | "newData";
export type Errors = Partial<Record<FieldName | "photos", ErrorCode>>;
class Bad extends Error { constructor(public code: ErrorCode) { super(code); } }

const str = (v: unknown) => (typeof v === "string" ? v.trim() : typeof v === "number" ? String(v) : "");
const text = (max: number) => (v: unknown) => { const s = str(v).replace(/\s+/g, " "); if (s.length > max) throw new Bad("long"); return s; };
const int = (min: number, max: number) => (v: unknown) => {
  const s = str(v).replace(/[.\s\u00a0\u202f]/g, "");
  if (!s) return null;
  if (!/^\d{1,9}$/.test(s)) throw new Bad("number");
  const n = Number(s);
  if (n < min || n > max) throw new Bad("range");
  return n;
};
const oneOf = (ok: readonly string[]) => (v: unknown) => { const s = str(v); if (!s) return null; if (!ok.includes(s)) throw new Bad("choice"); return s; };
const bool = (v: unknown) => v === true;
export const maxYear = () => new Date().getFullYear() + 1;

const parsers: Record<FieldName, (v: unknown) => unknown> = {
  category: (v) => { const s = str(v); if (!isCategory(s)) throw new Bad("choice"); return s; },
  make: text(60), model: text(60), modelName: text(60), version: text(80),
  condition: (v) => { const s = str(v); if (!["used", "km0", "new"].includes(s)) throw new Bad("choice"); return s; },
  year: (v) => int(1900, maxYear())(v) ?? 0, month: int(1, 12), km: (v) => int(0, 2_000_000)(v) ?? KM_UNSET, price: (v) => int(100, 9_999_999)(v) ?? 0,
  fuel: (v) => oneOf(FUELS)(v) ?? "", transmission: (v) => oneOf(TRANSMISSIONS)(v) ?? "", body: (v) => oneOf(Object.values(BODIES).flat())(v) ?? "",
  drivetrain: oneOf(DRIVETRAINS), powerCv: int(1, 2500), displacement: int(40, 9000), doors: int(2, 7), seats: int(1, 20), color: oneOf(COLORS), badge: oneOf(BADGES),
  co2: int(0, 800), rangeKm: int(1, 2000), owners: int(1, 30), warrantyMonths: int(0, 120),
  consumption: (v) => {
    const s = str(v).replace(",", ".");
    if (!s) return null;
    if (!/^\d{1,2}(\.\d{1,2})?$/.test(s)) throw new Bad("number");
    if (Number(s) <= 0) throw new Bad("range");
    return Number(s);
  },
  itvUntil: (v) => {
    const s = str(v);
    if (!s) return null;
    const d = new Date(`${s}T00:00:00Z`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || Number.isNaN(+d) || d.toISOString().slice(0, 10) !== s || d.getUTCFullYear() < 1990 || d.getUTCFullYear() > maxYear() + 10) throw new Bad("date");
    return s;
  },
  equipment: (v) => (Array.isArray(v) ? [...new Set(v.filter((x): x is string => ALL_EQUIPMENT.includes(x)))] : []),
  description: (v) => { const s = (typeof v === "string" ? v : "").replace(/\r\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim(); if (s.length > 5000) throw new Bad("long"); return s; },
  serviceBook: bool, accidentFree: bool, needsRepair: bool, imported: bool, negotiable: bool, exchange: bool, vatDeductible: bool, showPhone: bool,
  vin: (v) => { const s = str(v).toUpperCase().replace(/[\s-]/g, ""); if (!s) return null; if (!/^[A-HJ-NPR-Z0-9]{17}$/.test(s)) throw new Bad("vin"); return s; },
  plate: (v) => { const s = str(v).toUpperCase().replace(/[\s-]/g, ""); if (!s) return null; if (!/^(?=.*\d)[A-Z0-9]{4,10}$/.test(s)) throw new Bad("plate"); return s; },
  province: (v) => { const s = str(v); if (!s) return ""; if (!isProvince(s)) throw new Bad("choice"); return s; },
  city: text(60),
  phone: parsePhone,
};
export function parsePhone(v: unknown) {
  const s = str(v).replace(/[\s().-]/g, "").replace(/^00/, "+");
  if (!s) return null;
  if (!/^\+?\d{9,15}$/.test(s)) throw new Bad("phone");
  return s;
}
/** Validates each field alone, so a draft keeps everything that is already right. Unknown keys are ignored. */
export function parsePatch(input: unknown): { patch: Patch; errors: Errors } {
  const patch: Record<string, unknown> = {}, errors: Errors = {};
  if (input && typeof input === "object") for (const f of FIELDS) {
    if (!Object.hasOwn(input, f)) continue;
    try { patch[f] = parsers[f]((input as Record<string, unknown>)[f]); } catch (e) { if (!(e instanceof Bad)) throw e; errors[f] = e.code; }
  }
  return { patch: patch as Patch, errors };
}
/** Keeps make, model and body coherent with the catalogue. */
export function normaliseVehicle<T extends Pick<Listing, "category" | "make" | "model" | "modelName" | "body">>(l: T): T {
  const cat = l.category as Category, make = findMake(cat, l.make);
  const known = make && l.model !== OTHER ? findModel(cat, l.make, l.model) : undefined;
  return {
    ...l, make: make ? l.make : "", model: known ? known.slug : make && l.model === OTHER ? OTHER : "",
    modelName: known ? known.name : make && l.model === OTHER ? l.modelName : "", body: (BODIES[cat] ?? []).includes(l.body) ? l.body : "",
  };
}
/** Professionals cannot contract out of the legal guarantee (RDL 1/2007). */
const NO_WARRANTY = /\bsin (ningun[ao]? )?garantia|\bno (se )?(da|dan|ofrece|incluye|tiene) garantia|vendid[oa] (como|tal) (esta|cual)|se vende (como|tal cual) ?esta|\b(no|without) warranty|sold as seen|без гарантии/;

export function validateListing(l: Listing, photoCount: number, isDealer: boolean): Errors {
  const e: Errors = {};
  const need = (f: FieldName, ok: unknown) => { if (!ok) e[f] ??= "required"; };
  const now = new Date();
  need("make", l.make); need("model", l.model); if (l.model === OTHER && l.make) need("modelName", l.modelName);
  need("year", l.year); need("km", l.km >= 0); need("fuel", l.fuel); need("transmission", l.transmission); need("body", l.body);
  need("province", l.province); need("city", l.city); need("price", l.price);
  if (l.year && (l.year > now.getFullYear() ? l.condition === "used" : l.year === now.getFullYear() && l.condition === "used" && (l.month ?? 1) > now.getMonth() + 1)) e.year ??= "future";
  if (!l.description) e.description = "required"; else if (l.description.length < 30) e.description = "short";
  if (l.condition !== "used" && !isDealer) e.condition = "dealerOnly";
  // RD 837/2002: consumption and CO2 in the advertising of new cars
  if (l.condition === "new") {
    if (l.consumption == null) e.consumption = "newData";
    if (l.co2 == null) e.co2 = "newData";
    if (l.fuel === "electrico" && l.rangeKm == null) e.rangeKm = "newData";
  }
  if (isDealer) {
    if (l.condition === "used" && (l.warrantyMonths ?? 0) < 12) e.warrantyMonths = "warranty";
    if (NO_WARRANTY.test(l.description.normalize("NFD").replace(/[\u0301\u0303]/g, "").normalize("NFC").toLowerCase())) e.description ??= "noWarranty";
  }
  if (l.showPhone && !l.phone) e.phone = "required";
  if (photoCount < 1) e.photos = "photo";
  return e;
}
export const isMaterial = (a: Listing, b: Patch) => MATERIAL.some((f) => f in b && (a[f] ?? null) !== (b[f] ?? null));
/** An active ad past its date is already invisible to buyers: treat it as expired everywhere in the account. */
export const effectiveStatus = (l: Pick<Listing, "status" | "expiresAt">) => (l.status === "active" && !(l.expiresAt && l.expiresAt > new Date()) ? "expired" : l.status);
export const RENEW_WINDOW_DAYS = 7;
export const canRenew = (l: Pick<Listing, "status" | "expiresAt">) => {
  const s = effectiveStatus(l);
  return s === "expired" || (s === "active" && +l.expiresAt! - Date.now() < RENEW_WINDOW_DAYS * 864e5) || (s === "paused" && !!l.expiresAt && l.expiresAt <= new Date());
};
