import "server-only";
import { and, asc, between, desc, eq, gt, gte, ilike, inArray, isNotNull, isNull, lte, ne, sql, type SQL } from "drizzle-orm";
import { db, schema } from "@/db";
import type { Listing } from "@/db/schema";
import { normalize } from "./slug";
import { listingTitle } from "./format";
import { dealOf, marketPrice } from "./pricing";
import { tokens, type Filters } from "./search";
import { provinceName } from "@/data/provinces";

const L = schema.listings;
export const PAGE_SIZE = 20;
export const LISTING_DAYS = 60;
export type CardListing = Listing & { photos: { key: string; width: number; height: number }[]; dealer: { name: string; slug: string; status: string } | null };

export function where(f: Filters): SQL {
  const c: (SQL | undefined)[] = [
    eq(L.status, "active"), gt(L.expiresAt, new Date()), eq(L.category, f.category),
    f.make ? eq(L.make, f.make) : undefined, f.model ? eq(L.model, f.model) : undefined, f.province ? eq(L.province, f.province) : undefined,
    f.priceMin ? gte(L.price, f.priceMin) : undefined, f.priceMax ? lte(L.price, f.priceMax) : undefined,
    f.yearMin ? gte(L.year, f.yearMin) : undefined, f.yearMax ? lte(L.year, f.yearMax) : undefined,
    f.kmMax ? lte(L.km, f.kmMax) : undefined, f.cvMin ? gte(L.powerCv, f.cvMin) : undefined,
    f.fuel.length ? inArray(L.fuel, f.fuel) : undefined, f.transmission ? eq(L.transmission, f.transmission) : undefined,
    f.body.length ? inArray(L.body, f.body) : undefined, f.badge.length ? inArray(L.badge, f.badge) : undefined,
    f.seller === "particular" ? isNull(L.dealerId) : f.seller === "profesional" ? isNotNull(L.dealerId) : undefined,
    f.condition ? eq(L.condition, f.condition) : undefined, f.color ? eq(L.color, f.color) : undefined, f.seatsMin ? gte(L.seats, f.seatsMin) : undefined,
    f.deal ? inArray(L.deal, ["great", "good"]) : undefined, f.verified ? eq(L.reportStatus, "verified") : undefined, f.noRepair ? eq(L.needsRepair, false) : undefined,
    f.vat ? eq(L.vatDeductible, true) : undefined, f.exchange ? eq(L.exchange, true) : undefined, f.warranty ? gt(L.warrantyMonths, 0) : undefined,
    ...(f.q ? tokens(f.q).map((t) => ilike(L.searchText, `%${t.replace(/[\\%_]/g, "\\$&")}%`)) : []),
  ];
  return and(...c)!;
}
/** Loads photos and dealers for rows, preserving order. */
export async function hydrate(rows: Listing[]): Promise<CardListing[]> {
  if (!rows.length) return [];
  const ids = rows.map((r) => r.id), dIds = [...new Set(rows.map((r) => r.dealerId).filter((x): x is number => !!x))];
  const [ph, ds] = await Promise.all([
    db.select().from(schema.photos).where(inArray(schema.photos.listingId, ids)).orderBy(asc(schema.photos.position), asc(schema.photos.id)),
    dIds.length ? db.select({ id: schema.dealers.id, name: schema.dealers.name, slug: schema.dealers.slug, status: schema.dealers.status }).from(schema.dealers).where(inArray(schema.dealers.id, dIds)) : [],
  ]);
  return rows.map((r) => ({ ...r, photos: ph.filter((p) => p.listingId === r.id), dealer: ds.find((d) => d.id === r.dealerId) ?? null }));
}
/**
 * Default order: paid "top" ads first (always labelled "Patrocinado"), then most recently renewed.
 * With any explicit sort, payment has no effect. This is what /como-ordenamos promises.
 */
export async function searchListings(f: Filters) {
  const order: Record<Filters["sort"], SQL[]> = {
    relevancia: [sql`(${L.topUntil} is not null and ${L.topUntil} > now()) desc`, sql`${L.bumpedAt} desc nulls last`, desc(L.id)],
    recientes: [sql`${L.publishedAt} desc nulls last`, desc(L.id)], precio: [asc(L.price), desc(L.id)], precio_desc: [desc(L.price), desc(L.id)],
    km: [asc(L.km), desc(L.id)], anio: [desc(L.year), desc(L.id)], oferta: [sql`(${L.price}::float / nullif(${L.marketPrice}, 0)) asc nulls last`, desc(L.id)],
  };
  const w = where(f);
  const [rows, [{ n }]] = await Promise.all([
    db.select().from(L).where(w).orderBy(...order[f.sort]).limit(PAGE_SIZE).offset((f.page - 1) * PAGE_SIZE),
    db.select({ n: sql<number>`count(*)::int` }).from(L).where(w),
  ]);
  return { items: await hydrate(rows), total: n, pages: Math.max(1, Math.ceil(n / PAGE_SIZE)) };
}
export async function countListings(f: Filters) {
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(L).where(where(f));
  return n;
}
export async function getListing(id: number): Promise<CardListing | null> {
  if (!Number.isSafeInteger(id) || id < 1 || id > 2147483647) return null;
  const [r] = await db.select().from(L).where(eq(L.id, id));
  return r ? (await hydrate([r]))[0] : null;
}
export const isLive = (l: Pick<Listing, "status" | "expiresAt">) => l.status === "active" && !!l.expiresAt && l.expiresAt > new Date();

export async function estimate(car: { category: string; make: string; model: string; year: number; km: number; fuel?: string; excludeId?: number }) {
  const base = and(eq(L.status, "active"), eq(L.category, car.category), eq(L.make, car.make), eq(L.model, car.model), eq(L.needsRepair, false),
    between(L.year, car.year - 3, car.year + 3), car.excludeId ? ne(L.id, car.excludeId) : undefined);
  const rows = await db.select({ price: L.price, year: L.year, km: L.km, fuel: L.fuel }).from(L).where(base).limit(300);
  const same = car.fuel ? rows.filter((r) => r.fuel === car.fuel) : [];
  return marketPrice(car, same.length >= 5 ? same : rows);
}
/** Recomputes derived columns after create, edit or status change. */
export async function refreshDerived(id: number) {
  const l = await getListing(id);
  if (!l) return null;
  const m = l.needsRepair ? null : await estimate({ ...l, excludeId: l.id });
  const set = {
    searchText: normalize([listingTitle(l), l.year, l.fuel, l.body, provinceName(l.province), l.city, l.dealer?.name].filter(Boolean).join(" ")),
    marketPrice: m?.price ?? null, marketSample: m?.sample ?? null, deal: m ? dealOf(l.price, m.price) : null,
  };
  await db.update(L).set(set).where(eq(L.id, id));
  return { ...l, ...set };
}
