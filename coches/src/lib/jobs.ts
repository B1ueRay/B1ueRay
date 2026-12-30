import "server-only";
import { and, asc, count, desc, eq, gt, inArray, isNotNull, isNull, lt, lte, ne, notExists, or, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { emailText } from "./email-text";
import { sendEmail } from "./email";
import { eur, listingPath, listingTitle } from "./format";
import { removeImage } from "./images";
import { refreshDerived, where } from "./listings";
import { tell } from "./moderation";
import { notify } from "./notify";
import { absUrl, failStaleOrders, localeOf, settleRefund, unsettledRefunds } from "./payments";
import { activePlan, PLAN_LIMITS } from "./products";
import { pathToFilters } from "./search";
import { deleteFile } from "./storage";

const L = schema.listings, U = schema.user, S = schema.savedSearches, A = schema.adCampaigns, D = schema.dealers, K = schema.rateLimits;
const DAY = 86_400_000;
const ago = (days: number) => new Date(Date.now() - days * DAY);
/** Retention in days. Keep in step with the privacy policy. */
export const RETENTION = { outbox: 30, notifications: 180, audit: 730, drafts: 90, session: 0 } as const;
const BATCH = 200;
/** A search is checked at most this often, so a busy market does not become a flood of emails. */
const ALERT_EVERY_MS = 3_600_000;

/** One-time marker, atomic across instances. Lives in rate_limits, which is cleaned by date. */
async function claim(key: string, days: number) {
  return (await db.insert(K).values({ key, count: 1, resetAt: new Date(Date.now() + days * DAY) }).onConflictDoNothing().returning({ key: K.key })).length > 0;
}

async function expireAds() {
  const now = new Date();
  const rows = await db.update(L).set({ status: "expired" }).where(and(eq(L.status, "active"), inArray(L.id, db.select({ id: L.id }).from(L).where(and(eq(L.status, "active"), lte(L.expiresAt, now))).limit(500)))).returning();
  for (const l of rows) await notify(l.sellerId, "listing_status", { title: listingTitle(l), status: "expired", listingId: l.id }, "/cuenta");
  return rows.length;
}
async function remindExpiring() {
  const key = sql`'expiring:' || ${L.id} || ':' || floor(extract(epoch from ${L.expiresAt}))::bigint`;
  const rows = await db.select({ l: L, u: U, key: sql<string>`${key}` }).from(L).innerJoin(U, eq(U.id, L.sellerId)).where(and(
    eq(L.status, "active"), gt(L.expiresAt, new Date()), lte(L.expiresAt, new Date(Date.now() + 3 * DAY)), isNull(U.blockedAt), notExists(db.select({ x: K.key }).from(K).where(sql`${K.key} = ${key}`)),
  )).orderBy(asc(L.expiresAt)).limit(BATCH);
  let n = 0;
  for (const { l, u, key: k } of rows) {
    if (!(await claim(k, 10))) continue;
    const loc = localeOf(u), title = listingTitle(l), m = emailText(loc).expiring(title, absUrl(loc, "/cuenta"));
    await sendEmail(u.email, m.subject, m.text);
    await notify(u.id, "listing_status", { title, status: "expiring", listingId: l.id }, "/cuenta");
    n++;
  }
  return n;
}
async function searchAlerts() {
  const cutoff = new Date(Date.now() - ALERT_EVERY_MS);
  const due = await db.select({ s: S, u: U }).from(S).innerJoin(U, eq(U.id, S.userId)).where(and(eq(S.alerts, true), lt(S.lastCheckedAt, cutoff), isNull(U.blockedAt))).orderBy(asc(S.lastCheckedAt)).limit(BATCH);
  let sent = 0;
  for (const { s, u } of due) {
    const now = new Date();
    // Moving the date is the claim: a second run finds nothing to do
    const [mine] = await db.update(S).set({ lastCheckedAt: now }).where(and(eq(S.id, s.id), lt(S.lastCheckedAt, cutoff))).returning({ id: S.id });
    const f = mine && pathToFilters(s.path);
    if (!f) continue;
    const w = and(where(f), gt(L.publishedAt, s.lastCheckedAt), lte(L.publishedAt, now), ne(L.sellerId, u.id));
    const [rows, [{ n }]] = await Promise.all([db.select().from(L).where(w).orderBy(desc(L.publishedAt)).limit(10), db.select({ n: count() }).from(L).where(w)]);
    if (!n) continue;
    const loc = localeOf(u);
    await notify(u.id, "search_match", { title: s.name, count: n }, s.path);
    if (u.emailAlerts) {
      const list = rows.map((l) => `${listingTitle(l)} (${l.year}), ${eur(loc, l.price)}\n${absUrl(loc, listingPath(l))}`).join("\n\n"), m = emailText(loc).matches(s.name, list, absUrl(loc, s.path));
      await sendEmail(u.email, m.subject, m.text);
    }
    sent++;
  }
  return sent;
}
async function endCampaigns() {
  const rows = await db.update(A).set({ status: "ended" }).where(and(inArray(A.status, ["active", "paused"]), or(lte(A.endsAt, new Date()), sql`${A.impressions} >= ${A.impressionsBought}`))).returning();
  for (const c of rows) if (c.ownerId) await tell(c.ownerId, "ad_ended", c.title, "/cuenta/publicidad");
  return rows.length;
}
/** When a plan ends, the newest ads within the free limit stay up and the rest are paused, never deleted. */
async function endPlans() {
  const soon = await db.select().from(D).where(and(ne(D.plan, "free"), gt(D.planUntil, new Date()), lte(D.planUntil, new Date(Date.now() + 3 * DAY)))).limit(BATCH);
  for (const d of soon) if (await claim(`plan:${d.id}:${d.planUntil!.getTime()}`, 10)) await tell(d.ownerId, "plan_expiring", d.name, "/cuenta/concesionario");
  const over = await db.select().from(D).where(and(ne(D.plan, "free"), lte(D.planUntil, new Date()))).limit(BATCH);
  let n = 0;
  for (const d of over) {
    const done = await db.transaction(async (tx) => {
      const [x] = await tx.select().from(D).where(eq(D.id, d.id)).for("update");
      if (!x || x.plan === "free" || activePlan(x) !== "free") return false;
      await tx.update(D).set({ plan: "free", planUntil: null }).where(eq(D.id, d.id));
      const keep = await tx.select({ id: L.id }).from(L).where(and(eq(L.sellerId, d.ownerId), eq(L.status, "active"))).orderBy(sql`${L.publishedAt} desc nulls last`).limit(PLAN_LIMITS.free.ads);
      await tx.update(L).set({ status: "paused" }).where(and(eq(L.sellerId, d.ownerId), eq(L.status, "active"), sql`${L.id} not in (${sql.join([sql`-1`, ...keep.map((k) => sql`${k.id}`)], sql`, `)})`));
      return true;
    });
    if (done) { n++; await tell(d.ownerId, "plan_ended", d.name, "/cuenta/concesionario"); }
  }
  return n;
}
async function retryRefunds() {
  let n = 0;
  for (const o of await unsettledRefunds()) if (await settleRefund(o.id)) n++;
  return n;
}
/** Walks the live ads in id order, one batch per run; the cursor is stored between runs. */
async function recomputePrices() {
  const key = "cursor:prices", [c] = await db.select().from(K).where(eq(K.key, key));
  const rows = await db.select({ id: L.id }).from(L).where(and(eq(L.status, "active"), gt(L.id, c?.count ?? 0))).orderBy(asc(L.id)).limit(BATCH);
  for (const r of rows) await refreshDerived(r.id);
  const next = rows.length === BATCH ? rows[rows.length - 1].id : 0, resetAt = new Date(Date.now() + 3650 * DAY);
  await db.insert(K).values({ key, count: next, resetAt }).onConflictDoUpdate({ target: K.key, set: { count: next, resetAt } });
  return rows.length;
}
async function cleanUp() {
  const N = schema.notifications, X = schema.outbox, G = schema.auditLog;
  await db.delete(K).where(lt(K.resetAt, new Date()));
  await db.delete(schema.session).where(lt(schema.session.expiresAt, new Date()));
  await db.delete(schema.verification).where(lt(schema.verification.expiresAt, ago(1)));
  const [a, b, c] = await Promise.all([
    db.delete(X).where(inArray(X.id, db.select({ id: X.id }).from(X).where(lt(X.createdAt, ago(RETENTION.outbox))).limit(5000))).returning({ id: X.id }),
    db.delete(N).where(inArray(N.id, db.select({ id: N.id }).from(N).where(lt(N.createdAt, ago(RETENTION.notifications))).limit(5000))).returning({ id: N.id }),
    db.delete(G).where(inArray(G.id, db.select({ id: G.id }).from(G).where(lt(G.createdAt, ago(RETENTION.audit))).limit(5000))).returning({ id: G.id }),
  ]);
  return a.length + b.length + c.length;
}
async function dropOldDrafts() {
  const old = and(eq(L.status, "draft"), lt(L.updatedAt, ago(RETENTION.drafts)));
  const rows = await db.select({ id: L.id }).from(L).where(old).limit(50);
  let n = 0;
  for (const { id } of rows) {
    const photos = await db.select({ key: schema.photos.key }).from(schema.photos).where(eq(schema.photos.listingId, id));
    // Deleting would take buyers' chats with it: ads that ever had one are kept
    const [gone] = await db.delete(L).where(and(eq(L.id, id), old, notExists(db.select({ id: schema.conversations.id }).from(schema.conversations).where(eq(schema.conversations.listingId, id))))).returning({ report: L.reportKey });
    if (!gone) continue;
    await Promise.allSettled([...photos.map((p) => removeImage(p.key)), ...(gone.report ? [deleteFile(gone.report)] : [])]);
    n++;
  }
  return n;
}
/** Files of DGT reports that a moderator already checked are not needed any more. */
async function dropCheckedReports() {
  const rows = await db.select({ id: L.id, key: L.reportKey }).from(L).where(and(isNotNull(L.reportKey), inArray(L.reportStatus, ["verified", "rejected"]), lt(L.updatedAt, ago(30)))).limit(50);
  for (const r of rows) { await deleteFile(r.key!).catch(() => {}); await db.update(L).set({ reportKey: null }).where(and(eq(L.id, r.id), eq(L.reportKey, r.key!))); }
  return rows.length;
}

const JOBS = { expireAds, remindExpiring, searchAlerts, endCampaigns, endPlans, retryRefunds, failStaleOrders, recomputePrices, dropOldDrafts, dropCheckedReports, cleanUp };
/** Every job is safe to repeat and bounded. One failing does not stop the others. */
export async function runJobs() {
  const done: Record<string, number> = {}, failed: string[] = [];
  for (const [name, job] of Object.entries(JOBS)) {
    try { done[name] = await job(); } catch (e) { console.error("job failed", name, e); failed.push(name); }
  }
  return { ok: !failed.length, done, failed };
}
