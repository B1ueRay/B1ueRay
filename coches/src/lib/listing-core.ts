import "server-only";
import { and, eq, gt, inArray, min, ne, or, sql } from "drizzle-orm";
import { after } from "next/server";
import { db, schema, type DB } from "@/db";
import type { Dealer, Listing } from "@/db/schema";
import { localePath, type Locale } from "@/i18n";
import { BRAND } from "./brand";
import { sendEmail } from "./email";
import { emailText } from "./email-text";
import { eur, listingPath, listingTitle } from "./format";
import { removeImage } from "./images";
import { LISTING_DAYS, refreshDerived } from "./listings";
import { canRenew, effectiveStatus, isMaterial, normaliseVehicle, validateListing, type Errors, type Patch } from "./listing-rules";
import { notify } from "./notify";
import { suspiciouslyCheap } from "./pricing";
import { activePlan, FREE_ACTIVE_ADS, PLAN_LIMITS } from "./products";
import { deleteFile } from "./storage";

/** Seller operations on listings. Every function takes the acting user's id and checks ownership in SQL. */
const L = schema.listings;
export type Tx = Parameters<Parameters<DB["transaction"]>[0]>[0];
export type Fail = "notFound" | "state" | "quota" | "dealer" | "invalid";
export type Result = { ok: true; status: string } | { ok: false; code: Fail; errors?: Errors; limit?: number };
const no = (code: Fail, extra: { errors?: Errors; limit?: number } = {}): Result => ({ ok: false, code, ...extra });

export const adLimit = (d: Pick<Dealer, "plan" | "planUntil"> | null | undefined) => (d ? (PLAN_LIMITS[activePlan(d)] ?? PLAN_LIMITS.free).ads : FREE_ACTIVE_ADS);
const occupied = () => or(eq(L.status, "pending"), and(eq(L.status, "active"), gt(L.expiresAt, new Date())));
export async function adsUsed(userId: string, tx: Pick<Tx, "select"> = db, except = 0) {
  const [{ n }] = await tx.select({ n: sql<number>`count(*)::int` }).from(L).where(and(eq(L.sellerId, userId), occupied(), ne(L.id, except)));
  return n;
}
/** The row lock on the user makes simultaneous publishes queue, so the count below cannot be raced. */
async function lockSeller(tx: Tx, userId: string) {
  const [u] = await tx.select({ id: schema.user.id }).from(schema.user).where(eq(schema.user.id, userId)).for("update");
  if (!u) return null;
  const [dealer] = await tx.select().from(schema.dealers).where(eq(schema.dealers.ownerId, userId));
  return { dealer: dealer ?? null };
}
export const mine = (userId: string, id: number) => and(eq(L.id, id), eq(L.sellerId, userId));
async function lockListing(tx: Tx, userId: string, id: number) {
  const [l] = await tx.select().from(L).where(mine(userId, id)).for("update");
  return l ?? null;
}
const photoCount = async (tx: Tx, id: number) => (await tx.select({ n: sql<number>`count(*)::int` }).from(schema.photos).where(eq(schema.photos.listingId, id)))[0].n;
/** True when another live or pending ad uses the same VIN. The advisory lock serialises two sellers sending it at once. */
async function vinTaken(tx: Tx, vin: string | null, id: number) {
  if (!vin) return false;
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${vin}))`);
  const [r] = await tx.select({ id: L.id }).from(L).where(and(eq(L.vin, vin), ne(L.id, id), occupied())).limit(1);
  return !!r;
}
const blockedDealer = (d: Dealer | null) => d?.status === "suspended" || d?.status === "rejected";
const goLive = (days = LISTING_DAYS) => ({ expiresAt: new Date(Date.now() + days * 864e5) });

export async function createDraft(userId: string, category: string): Promise<number> {
  const [u, dealer] = await Promise.all([db.query.user.findFirst({ where: eq(schema.user.id, userId) }), db.query.dealers.findFirst({ where: eq(schema.dealers.ownerId, userId) })]);
  const [r] = await db.insert(L).values({
    sellerId: userId, dealerId: dealer?.id ?? null, category, make: "", model: "", modelName: "", year: 0, km: -1, price: 0, fuel: "", transmission: "", body: "",
    province: dealer?.province ?? u?.province ?? "", city: dealer?.city ?? "", phone: dealer?.phone ?? u?.phone ?? null, showPhone: !!(dealer?.phone ?? u?.phone), warrantyMonths: dealer ? 12 : null,
  }).returning({ id: L.id });
  return r.id;
}

/**
 * Saves seller edits. Drafts and rejected ads accept partial data. Published ads must stay complete;
 * a material change sends them back to review, and a paused or expired one back to draft.
 */
export async function saveListing(userId: string, id: number, patch: Patch): Promise<Result> {
  const out = await db.transaction(async (tx) => {
    const l = await lockListing(tx, userId, id);
    if (!l) return { r: no("notFound") };
    if (l.status === "sold" || l.status === "removed") return { r: no("state") };
    const status = effectiveStatus(l), loose = status === "draft" || status === "rejected";
    const next = normaliseVehicle({ ...l, ...patch });
    const [dealer] = await tx.select().from(schema.dealers).where(eq(schema.dealers.ownerId, userId));
    let to = l.status;
    if (!loose) {
      const errors = validateListing(next, await photoCount(tx, id), !!dealer);
      if (Object.keys(errors).length) return { r: no("invalid", { errors }) };
      if (next.vin && next.vin !== l.vin && (await vinTaken(tx, next.vin, id))) return { r: no("invalid", { errors: { vin: "vinTaken" } }) };
      const changed = isMaterial(l, next) || (next.price < l.price && suspiciouslyCheap(next.price, l.marketPrice));
      if (changed) to = status === "active" || status === "pending" ? "pending" : "draft";
    }
    const { category, make, model, modelName, body } = next;
    await tx.update(L).set({ ...patch, category, make, model, modelName, body, status: to, updatedAt: new Date() }).where(eq(L.id, id));
    let drop: number | null = null;
    if (!loose && next.price !== l.price) {
      // A real drop is below every earlier price: raising and lowering again must not trigger emails
      const [h] = await tx.select({ p: min(schema.priceHistory.price) }).from(schema.priceHistory).where(eq(schema.priceHistory.listingId, id));
      await tx.insert(schema.priceHistory).values({ listingId: id, price: next.price });
      if (to === "active" && next.price < Math.min(h.p ?? l.price, l.price)) drop = l.price;
    }
    return { r: { ok: true, status: to } as Result, drop, l: { ...next, status: to }, loose };
  });
  if (out.l && !out.loose) await refreshDerived(id);
  if (out.l && out.drop) { const { l, drop } = out; after(() => announceDrop(l, drop)); }
  return out.r;
}
async function announceDrop(l: Listing, from: number) {
  const f = schema.favorites, u = schema.user, title = listingTitle(l), path = listingPath(l);
  const fans = await db.select({ id: u.id, email: u.email, locale: u.locale, emailAlerts: u.emailAlerts }).from(f).innerJoin(u, eq(u.id, f.userId))
    .where(and(eq(f.listingId, l.id), ne(u.id, l.sellerId), sql`${u.blockedAt} is null`));
  for (const x of fans) {
    const loc = x.locale as Locale;
    await notify(x.id, "price_drop", { title, listingId: l.id, from, to: l.price }, path);
    if (!x.emailAlerts) continue;
    const m = emailText(loc).priceDrop(title, eur(loc, from), eur(loc, l.price), BRAND.url + localePath(loc, path));
    await sendEmail(x.email, m.subject, m.text);
  }
}

/** Draft or rejected → pending review. Complete data, a photo, a free slot and a VIN nobody else is using. */
export async function submitListing(userId: string, id: number): Promise<Result> {
  const r = await db.transaction(async (tx): Promise<Result> => {
    const s = await lockSeller(tx, userId), l = s && (await lockListing(tx, userId, id));
    if (!s || !l) return no("notFound");
    if (l.status !== "draft" && l.status !== "rejected") return no("state");
    if (blockedDealer(s.dealer)) return no("dealer");
    const errors = validateListing(normaliseVehicle(l), await photoCount(tx, id), !!s.dealer);
    if (Object.keys(errors).length) return no("invalid", { errors });
    if (await vinTaken(tx, l.vin, id)) return no("invalid", { errors: { vin: "vinTaken" } });
    const limit = adLimit(s.dealer);
    if ((await adsUsed(userId, tx, id)) >= limit) return no("quota", { limit });
    await tx.update(L).set({ status: "pending", statusReason: null, dealerId: s.dealer?.id ?? null, updatedAt: new Date() }).where(eq(L.id, id));
    const [last] = await tx.select({ p: schema.priceHistory.price }).from(schema.priceHistory).where(eq(schema.priceHistory.listingId, id)).orderBy(sql`${schema.priceHistory.id} desc`).limit(1);
    if (last?.p !== l.price) await tx.insert(schema.priceHistory).values({ listingId: id, price: l.price });
    return { ok: true, status: "pending" };
  });
  if (r.ok) await refreshDerived(id);
  return r;
}

export type Move = "pause" | "resume" | "sold" | "renew" | "withdraw";
export async function moveListing(userId: string, id: number, move: Move): Promise<Result> {
  const r = await db.transaction(async (tx): Promise<Result> => {
    const s = await lockSeller(tx, userId), l = s && (await lockListing(tx, userId, id));
    if (!s || !l) return no("notFound");
    const st = effectiveStatus(l), now = new Date(), stale = !(l.expiresAt && l.expiresAt > now);
    const set = async (v: Partial<Listing>): Promise<Result> => { await tx.update(L).set({ ...v, updatedAt: now }).where(eq(L.id, id)); return { ok: true, status: v.status ?? l.status }; };
    if (move === "pause") return st === "active" ? set({ status: "paused" }) : no("state");
    if (move === "withdraw") return st === "pending" ? set({ status: "draft" }) : no("state");
    if (move === "sold") return ["active", "paused", "expired"].includes(st) ? set({ status: "sold", soldAt: now }) : no("state");
    // resume and renew put the ad in front of buyers again
    if (move === "resume" ? st !== "paused" || stale : !canRenew(l)) return no("state");
    if (blockedDealer(s.dealer)) return no("dealer");
    const errors = validateListing(l, await photoCount(tx, id), !!s.dealer);
    if (Object.keys(errors).length) return no("invalid", { errors });
    if (await vinTaken(tx, l.vin, id)) return no("invalid", { errors: { vin: "vinTaken" } });
    const limit = adLimit(s.dealer);
    if ((await adsUsed(userId, tx, id)) >= limit) return no("quota", { limit });
    return set(move === "resume" ? { status: "active" } : { status: "active", bumpedAt: now, ...goLive() });
  });
  if (r.ok) await refreshDerived(id);
  return r;
}

/** Deletes stored files after their rows are gone. A key still used by another ad (sample ads share pictures) stays. */
export async function dropFiles(photos: { key: string }[], report?: string | null) {
  const keys = photos.map((p) => p.key), used = keys.length ? new Set((await db.select({ key: schema.photos.key }).from(schema.photos).where(inArray(schema.photos.key, keys))).map((r) => r.key)) : new Set();
  await Promise.allSettled([...keys.filter((k) => !used.has(k)).map((k) => removeImage(k)), ...(report ? [deleteFile(report)] : [])]);
}
/**
 * Without conversations the row goes away. With them it is emptied and marked "removed": deleting it would
 * erase the buyers' chats and let a seller wipe the reviews attached to them.
 */
export async function deleteListing(userId: string, id: number): Promise<Result> {
  const out = await db.transaction(async (tx) => {
    const l = await lockListing(tx, userId, id);
    if (!l) return { r: no("notFound") };
    if (l.status === "removed") return { r: no("state") };
    const photos = await tx.select({ key: schema.photos.key }).from(schema.photos).where(eq(schema.photos.listingId, id));
    const [chat] = await tx.select({ id: schema.conversations.id }).from(schema.conversations).where(eq(schema.conversations.listingId, id)).limit(1);
    if (chat) {
      await tx.delete(schema.photos).where(eq(schema.photos.listingId, id));
      await tx.update(L).set({ status: "removed", statusReason: OWNER_DELETED, vin: null, plate: null, phone: null, showPhone: false, reportKey: null, reportStatus: "none", reportDate: null, description: "", city: "", updatedAt: new Date() }).where(eq(L.id, id));
    } else await tx.delete(L).where(eq(L.id, id));
    return { r: { ok: true, status: "removed" } as Result, photos, report: l.reportKey };
  });
  if (out.photos) await dropFiles(out.photos, out.report);
  return out.r;
}
export const OWNER_DELETED = "owner";

/** Status after its photos change: published ads are reviewed again, paused and expired ones go back to draft. */
export const afterPhotoChange = (l: Listing) => { const s = effectiveStatus(l); return s === "active" || s === "pending" ? "pending" : s === "rejected" ? "rejected" : "draft"; };
export const editable = (l: Listing) => l.status !== "sold" && l.status !== "removed";
/** Runs `fn` with the listing row locked, for photo operations. */
export const withListing = <T>(userId: string, id: number, fn: (tx: Tx, l: Listing) => Promise<T>) =>
  db.transaction(async (tx) => { const l = await lockListing(tx, userId, id); return l && editable(l) ? fn(tx, l) : null; });
export const photosOf = (id: number) => db.select().from(schema.photos).where(eq(schema.photos.listingId, id)).orderBy(schema.photos.position, schema.photos.id);
