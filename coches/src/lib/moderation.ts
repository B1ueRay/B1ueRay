import "server-only";
import { and, count, eq, gt, gte, inArray, isNotNull, isNull, ne, or, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import type { Listing, User } from "@/db/schema";
import { label } from "@/i18n/labels";
import { GROUNDS, notices, reportsDict, reportsMail, type Ground, type Target } from "@/i18n/reports";
import { BRAND } from "./brand";
import { sendEmail } from "./email";
import { emailText } from "./email-text";
import { listingPath, listingTitle } from "./format";
import { LISTING_DAYS, refreshDerived } from "./listings";
import { audit, notify } from "./notify";
import { absUrl, localeOf, signId } from "./payments";
import { suspiciouslyCheap } from "./pricing";
import { findProduct } from "./products";
import { normalize } from "./slug";

/** Back-office operations. Callers must have passed requireStaff(); these functions check state and rank. */
const L = schema.listings, U = schema.user, R = schema.decisions;
const DAY = 86_400_000;
/** In-app notice with a ready sentence, in the owner's language. */
export async function tell(userId: string, code: keyof (typeof notices)["es"], title: string, href: string) {
  const u = await db.query.user.findFirst({ where: eq(U.id, userId), columns: { locale: true } });
  if (u) await notify(userId, "system", { title: notices[localeOf(u)][code](title), status: code }, href);
}
type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
export type Outcome = "ok" | "gone" | "rank" | "self" | "other";
export type Actor = Pick<User, "id" | "role">;
export type Decision = typeof R.$inferSelect;
export const isGround = (s: unknown): s is Ground => (GROUNDS as readonly unknown[]).includes(s);

/* ---------- Tax id ---------- */
const DNI = "TRWAGMYFPDXBNJZSQVHLCKE", CTRL = "JABCDEFGHI";
export const cleanNif = (s: string) => s.toUpperCase().replace(/[\s.\-/]/g, "").replace(/^ES(?=.{9}$)/, "");
/** Checks the control character of a DNI, NIE or company NIF (CIF). It proves the number is well formed, not who owns it. */
export function isValidNif(input: string): boolean {
  const s = cleanNif(input);
  const p = /^([XYZ]?)(\d{7,8})([A-Z])$/.exec(s);
  if (p && s.length === 9) return DNI[Number((p[1] ? "XYZ".indexOf(p[1]) : "") + p[2]) % 23] === p[3];
  const c = /^([ABCDEFGHJKLMNPQRSUVW])(\d{7})([0-9A-J])$/.exec(s);
  if (!c) return false;
  const sum = [...c[2]].reduce((a, ch, i) => { const n = Number(ch) * (i % 2 ? 1 : 2); return a + (n > 9 ? n - 9 : n); }, 0);
  const k = (10 - (sum % 10)) % 10, digit = c[3] === String(k), letter = c[3] === CTRL[k];
  return /[PQRSNWKLM]/.test(c[1]) ? letter : /[ABEH]/.test(c[1]) ? digit : digit || letter;
}

/* ---------- Signals for the reviewer ---------- */
export type Flag = { code: "vin" | "plate" | "cheap" | "newAccount" | "words" | "phone" | "trader" | "email" | "contact"; info?: string };
const SCAM = /western union|moneygram|paysafe|criptomoneda|bitcoin|(por|pago) adelantado|adelanto|senal por|bizum|transferencia (previa|urgente)|estoy (en el extranjero|fuera de espana)|transportista|empresa de transporte|enviamos el coche|solo whatsapp|western|escrow|deposito previo|wire transfer|advance payment|shipping (company|agent)|i am abroad|предоплат|задаток|нахожусь за границей|транспортн\S+ компани/g;
export async function listingFlags(l: Listing, seller: Pick<User, "createdAt" | "emailVerified">): Promise<Flag[]> {
  const out: Flag[] = [], alive = inArray(L.status, ["active", "pending", "paused", "sold"]);
  const ids = async (w: ReturnType<typeof eq>) => (await db.select({ id: L.id }).from(L).where(and(w, ne(L.id, l.id), alive)).limit(5)).map((r) => `#${r.id}`).join(", ");
  const [vin, plate, phone, [{ n }]] = await Promise.all([
    l.vin ? ids(eq(L.vin, l.vin)) : "", l.plate ? ids(eq(L.plate, l.plate)) : "",
    l.phone ? db.selectDistinct({ s: L.sellerId }).from(L).where(and(eq(L.phone, l.phone), ne(L.sellerId, l.sellerId))).limit(5).then((r) => (r.length ? String(r.length) : "")) : "",
    db.select({ n: count() }).from(L).where(and(eq(L.sellerId, l.sellerId), gt(L.createdAt, new Date(Date.now() - 365 * DAY)), ne(L.status, "draft"))),
  ]);
  if (vin) out.push({ code: "vin", info: vin });
  if (plate) out.push({ code: "plate", info: plate });
  if (suspiciouslyCheap(l.price, l.marketPrice)) out.push({ code: "cheap" });
  const words = [...new Set(normalize(`${l.version} ${l.description}`).match(SCAM) ?? [])];
  if (words.length) out.push({ code: "words", info: words.join(", ") });
  if (/(https?:|www\.|@[a-z0-9.-]+\.[a-z]{2}|(?:\+?34)?[\s.-]?[6789]\d{2}[\s.-]?\d{3}[\s.-]?\d{3}\b)/i.test(l.description)) out.push({ code: "contact" });
  if (phone) out.push({ code: "phone", info: phone });
  if (seller.createdAt.getTime() > Date.now() - 7 * DAY) out.push({ code: "newAccount" });
  if (!seller.emailVerified) out.push({ code: "email" });
  if (!l.dealerId && n > 5) out.push({ code: "trader", info: String(n) });
  return out;
}

/* ---------- Statements of reasons ---------- */
type NewDecision = { userId: string | null; targetType: string; targetId: string; action: string; ground: Ground; facts: string; moderatorId: string; title: string };
const insertDecision = async (tx: Tx, { title: _t, ...d }: NewDecision) => (await tx.insert(R).values({ ...d, automated: false }).returning({ id: R.id }))[0].id;
export const appealUrl = (l: "es" | "en" | "ru", id: number) => absUrl(l, `/denunciar/reclamar?d=${id}&f=${signId("appeal", id)}`);
/** The link in the email is signed because a blocked person cannot log in, and still has the right to appeal. */
async function announce(id: number, d: NewDecision) {
  await audit(d.moderatorId, `decision.${d.action}`, `${d.targetType}:${d.targetId}`, { decision: id, ground: d.ground });
  const u = d.userId ? await db.query.user.findFirst({ where: eq(U.id, d.userId) }) : null;
  if (!u) return;
  const l = localeOf(u), g = label(reportsDict[l].grounds, d.ground), m = emailText(l).decision(d.title, d.facts, g, appealUrl(l, id));
  await sendEmail(u.email, m.subject, m.text);
  await tell(u.id, d.action as "removed", d.title, "/cuenta/decisiones");
}
/** Text the owner sees next to the ad, in their language. */
const reasonText = async (userId: string, ground: Ground, facts: string) => {
  const u = await db.query.user.findFirst({ where: eq(U.id, userId), columns: { locale: true } });
  return `${label(reportsDict[localeOf(u)].grounds, ground)}. ${facts}`;
};

/* ---------- Listings ---------- */
export async function approveListing(actor: Actor, id: number): Promise<Outcome> {
  const now = new Date();
  const [l] = await db.update(L).set({
    status: "active", statusReason: null, updatedAt: now,
    // An edited ad keeps its dates: editing must not work as a free bump
    publishedAt: sql`coalesce(${L.publishedAt}, now())`, bumpedAt: sql`coalesce(${L.bumpedAt}, now())`,
    expiresAt: sql`case when ${L.publishedAt} is not null and ${L.expiresAt} > now() then ${L.expiresAt} else now() + ${`${LISTING_DAYS} days`}::interval end`,
  }).where(and(eq(L.id, id), eq(L.status, "pending"))).returning();
  if (!l) return "gone";
  await refreshDerived(id);
  await audit(actor.id, "listing.approved", `listing:${id}`);
  await liveMail(l);
  return "ok";
}
async function liveMail(l: Listing) {
  const u = await db.query.user.findFirst({ where: eq(U.id, l.sellerId) });
  if (!u) return;
  const loc = localeOf(u), title = listingTitle(l), m = emailText(loc).approved(title, absUrl(loc, listingPath(l)));
  await sendEmail(u.email, m.subject, m.text);
  await notify(u.id, "listing_status", { title, status: "active", listingId: l.id }, listingPath(l));
}
export async function restrictListing(actor: Actor, id: number, ground: Ground, facts: string): Promise<Outcome> {
  const l0 = await db.query.listings.findFirst({ where: eq(L.id, id) });
  if (!l0) return "gone";
  const reason = await reasonText(l0.sellerId, ground, facts);
  const r = await db.transaction(async (tx) => {
    const [l] = await tx.select().from(L).where(eq(L.id, id)).for("update");
    if (!l || ["removed", "rejected", "draft"].includes(l.status)) return null;
    const action = l.status === "pending" ? "rejected" : "removed";
    await tx.update(L).set({ status: action, statusReason: reason, updatedAt: new Date() }).where(eq(L.id, id));
    const d: NewDecision = { userId: l.sellerId, targetType: "listing", targetId: String(id), action, ground, facts, moderatorId: actor.id, title: listingTitle(l) };
    return { d, id: await insertDecision(tx, d) };
  });
  if (!r) return "gone";
  await announce(r.id, r.d);
  return "ok";
}
export async function reviewReport(actor: Actor, id: number, verdict: "verified" | "rejected", date: string | null): Promise<Outcome> {
  const [l] = await db.update(L).set({ reportStatus: verdict, reportDate: verdict === "verified" ? date : null }).where(and(eq(L.id, id), eq(L.reportStatus, "pending"), isNotNull(L.reportKey))).returning();
  if (!l) return "gone";
  await audit(actor.id, `dgt.${verdict}`, `listing:${id}`, { date });
  await tell(l.sellerId, `report_${verdict}`, listingTitle(l), "/cuenta");
  return "ok";
}

/* ---------- Users ---------- */
const BLOCKED = "blocked";
export async function blockUser(actor: Actor, userId: string, ground: Ground, facts: string): Promise<Outcome> {
  if (userId === actor.id) return "self";
  const r = await db.transaction(async (tx) => {
    const [u] = await tx.select().from(U).where(eq(U.id, userId)).for("update");
    if (!u || u.blockedAt) return "gone" as const;
    if (u.role !== "user" && actor.role !== "admin") return "rank" as const;
    await tx.update(U).set({ blockedAt: new Date(), blockedReason: facts, ...(u.role !== "user" && { role: "user" }) }).where(eq(U.id, userId));
    await tx.delete(schema.session).where(eq(schema.session.userId, userId));
    await tx.update(L).set({ status: "removed", statusReason: BLOCKED }).where(and(eq(L.sellerId, userId), inArray(L.status, ["active", "pending", "paused"])));
    await tx.update(schema.adCampaigns).set({ status: "paused" }).where(and(eq(schema.adCampaigns.ownerId, userId), eq(schema.adCampaigns.status, "active")));
    const d: NewDecision = { userId, targetType: "user", targetId: userId, action: "blocked", ground, facts, moderatorId: actor.id, title: u.name };
    return { d, id: await insertDecision(tx, d) };
  });
  if (typeof r === "string") return r;
  await announce(r.id, r.d);
  return "ok";
}
export async function unblockUser(actor: Actor, userId: string): Promise<Outcome> {
  const u = await db.transaction(async (tx) => {
    const [row] = await tx.update(U).set({ blockedAt: null, blockedReason: null }).where(and(eq(U.id, userId), isNotNull(U.blockedAt))).returning();
    // The owner decides which ads go back up, within their plan limits
    if (row) await tx.update(L).set({ status: sql`case when ${L.publishedAt} is null then 'draft' else 'paused' end`, statusReason: null }).where(and(eq(L.sellerId, userId), eq(L.status, "removed"), eq(L.statusReason, BLOCKED)));
    return row;
  });
  if (!u) return "gone";
  await audit(actor.id, "user.unblocked", `user:${userId}`);
  const l = localeOf(u), m = reportsMail[l].unblocked(absUrl(l, "/cuenta"), BRAND.name);
  await sendEmail(u.email, m.subject, m.text);
  return "ok";
}
export async function setRole(actor: Actor, userId: string, role: "user" | "moderator" | "admin"): Promise<Outcome> {
  if (actor.role !== "admin") return "rank";
  if (userId === actor.id) return "self";
  const r = await db.transaction(async (tx) => {
    const [u] = await tx.select().from(U).where(and(eq(U.id, userId), isNull(U.blockedAt))).for("update");
    if (!u || u.role === role) return null;
    await tx.update(U).set({ role }).where(eq(U.id, userId));
    return u.role;
  });
  if (!r) return "gone";
  await audit(actor.id, "user.role", `user:${userId}`, { from: r, to: role });
  return "ok";
}

/* ---------- Dealers ---------- */
export async function verifyDealer(actor: Actor, id: number): Promise<Outcome> {
  const D = schema.dealers;
  const [d] = await db.update(D).set({ status: "verified", statusReason: null }).where(and(eq(D.id, id), ne(D.status, "verified"))).returning();
  if (!d) return "gone";
  await audit(actor.id, "dealer.verified", `dealer:${id}`, { nif: d.nif });
  const u = await db.query.user.findFirst({ where: eq(U.id, d.ownerId) });
  if (u) {
    const l = localeOf(u), m = reportsMail[l].dealerOk(d.name, absUrl(l, `/concesionario/${d.slug}`), BRAND.name);
    await sendEmail(u.email, m.subject, m.text);
    await tell(u.id, "dealer_verified", d.name, "/cuenta/concesionario");
  }
  return "ok";
}
export async function restrictDealer(actor: Actor, id: number, ground: Ground, facts: string): Promise<Outcome> {
  const D = schema.dealers;
  const r = await db.transaction(async (tx) => {
    const [x] = await tx.select().from(D).where(eq(D.id, id)).for("update");
    if (!x || x.status === "rejected" || x.status === "suspended") return null;
    const action = x.status === "pending" ? "rejected" : "suspended";
    await tx.update(D).set({ status: action, statusReason: facts }).where(eq(D.id, id));
    await tx.update(L).set({ status: "paused" }).where(and(eq(L.sellerId, x.ownerId), eq(L.status, "active")));
    await tx.update(L).set({ status: "draft" }).where(and(eq(L.sellerId, x.ownerId), eq(L.status, "pending")));
    const d: NewDecision = { userId: x.ownerId, targetType: "dealer", targetId: String(id), action, ground, facts, moderatorId: actor.id, title: x.name };
    return { d, id: await insertDecision(tx, d) };
  });
  if (!r) return "gone";
  await announce(r.id, r.d);
  return "ok";
}

/* ---------- Advertising ---------- */
export async function approveAd(actor: Actor, id: number): Promise<Outcome> {
  const A = schema.adCampaigns, O = schema.orders, now = new Date();
  const c = await db.transaction(async (tx) => {
    const [x] = await tx.select().from(A).where(and(eq(A.id, id), eq(A.status, "pending"))).for("update");
    if (!x || x.impressionsBought <= x.impressions) return null;
    const paid = await tx.select({ product: O.product }).from(O).where(and(eq(O.campaignId, id), eq(O.status, "paid"), isNull(O.refundCents)));
    const days = Math.max(1, ...paid.map((o) => findProduct(o.product)?.days ?? 30));
    // A campaign re-approved after an edit keeps its remaining time
    const endsAt = x.endsAt && x.endsAt > now ? x.endsAt : new Date(now.getTime() + days * DAY);
    const [u] = await tx.update(A).set({ status: "active", statusReason: null, startsAt: x.startsAt ?? now, endsAt }).where(eq(A.id, id)).returning();
    return u;
  });
  if (!c) return "gone";
  await audit(actor.id, "ad.approved", `ad:${id}`);
  const u = c.ownerId ? await db.query.user.findFirst({ where: eq(U.id, c.ownerId) }) : null;
  if (u) {
    const l = localeOf(u), m = reportsMail[l].adOk(c.title, absUrl(l, "/cuenta/publicidad"), BRAND.name);
    await sendEmail(u.email, m.subject, m.text);
    await tell(u.id, "ad_active", c.title, "/cuenta/publicidad");
  }
  return "ok";
}

/* ---------- Any reported content ---------- */
export const HIDDEN_MESSAGE = "[Mensaje retirado / Message removed / Сообщение удалено]";
export async function restrictTarget(actor: Actor, type: string, id: string, ground: Ground, facts: string): Promise<Outcome> {
  if (type === "user") return blockUser(actor, id, ground, facts);
  const n = Number(id);
  if (!Number.isSafeInteger(n) || n < 1 || n > 2147483647) return "gone";
  if (type === "listing") return restrictListing(actor, n, ground, facts);
  if (type === "dealer") return restrictDealer(actor, n, ground, facts);
  const r = await db.transaction(async (tx) => {
    let d: NewDecision | null = null;
    const base = { targetType: type, targetId: id, ground, facts, moderatorId: actor.id };
    if (type === "review") {
      const S = schema.sellerReviews, [x] = await tx.update(S).set({ hiddenAt: new Date() }).where(and(eq(S.id, n), isNull(S.hiddenAt))).returning();
      if (x) d = { ...base, userId: x.authorId, action: "hidden", title: x.body.slice(0, 60) };
    } else if (type === "model_review") {
      const M = schema.modelReviews, [prev] = await tx.select().from(M).where(eq(M.id, n)).for("update");
      if (prev && prev.status !== "rejected") { await tx.update(M).set({ status: "rejected" }).where(eq(M.id, n)); d = { ...base, userId: prev.authorId, action: prev.status === "pending" ? "rejected" : "hidden", title: prev.title }; }
    } else if (type === "message") {
      const M = schema.messages, [x] = await tx.update(M).set({ body: HIDDEN_MESSAGE }).where(and(eq(M.id, n), ne(M.body, HIDDEN_MESSAGE))).returning();
      if (x) d = { ...base, userId: x.senderId, action: "removed", title: `#${n}` };
    } else if (type === "ad") {
      const A = schema.adCampaigns, [x] = await tx.update(A).set({ status: "rejected", statusReason: facts }).where(and(eq(A.id, n), inArray(A.status, ["pending", "active", "paused"]))).returning();
      if (x) d = { ...base, userId: x.ownerId, action: x.startsAt ? "removed" : "rejected", title: x.title };
    }
    return d && { d, id: await insertDecision(tx, d) };
  });
  if (!r) return "gone";
  await announce(r.id, r.d);
  return "ok";
}
export async function approveModelReview(actor: Actor, id: number): Promise<Outcome> {
  const M = schema.modelReviews, [m] = await db.update(M).set({ status: "active" }).where(and(eq(M.id, id), eq(M.status, "pending"))).returning();
  if (!m) return "gone";
  await audit(actor.id, "model_review.approved", `model_review:${id}`);
  await tell(m.authorId, "review_active", m.title, `/opiniones/${m.make}/${m.model}`);
  return "ok";
}

/* ---------- Reports (DSA art. 16) ---------- */
export async function resolveReport(actor: Actor, id: number, i: { restrict: boolean; ground?: Ground; facts?: string; answer: string }): Promise<Outcome> {
  const P = schema.reports, r = await db.query.reports.findFirst({ where: and(eq(P.id, id), eq(P.status, "open")) });
  if (!r) return "gone";
  if (i.restrict) {
    const o = await restrictTarget(actor, r.targetType, r.targetId, i.ground!, i.facts!);
    if (o !== "ok") return o;
  }
  const [done] = await db.update(P).set({ status: i.restrict ? "actioned" : "dismissed", resolution: i.answer, resolvedAt: new Date() }).where(and(eq(P.id, id), eq(P.status, "open"))).returning();
  if (!done) return "gone";
  await audit(actor.id, `report.${done.status}`, `report:${id}`, { target: `${r.targetType}:${r.targetId}` });
  const u = r.reporterId ? await db.query.user.findFirst({ where: eq(U.id, r.reporterId) }) : null, to = u?.email ?? r.reporterEmail;
  if (to) { const m = reportsMail[localeOf(u)].result(id, i.restrict, i.answer, BRAND.name); await sendEmail(to, m.subject, m.text); }
  return "ok";
}

/* ---------- Appeals (DSA art. 20) ---------- */
export function appealDeadline(d: Pick<Decision, "createdAt">) { const e = new Date(d.createdAt); e.setMonth(e.getMonth() + 6); return e; }
export const canAppeal = (d: Decision) => !d.appealStatus && appealDeadline(d) > new Date();
export async function submitAppeal(id: number, userId: string | null, text: string): Promise<Outcome> {
  const d = await db.query.decisions.findFirst({ where: and(eq(R.id, id), userId ? eq(R.userId, userId) : undefined) });
  if (!d || !canAppeal(d)) return "gone";
  const [r] = await db.update(R).set({ appeal: text, appealAt: new Date(), appealStatus: "open" }).where(and(eq(R.id, id), isNull(R.appealStatus))).returning();
  if (!r) return "gone";
  await audit(userId, "appeal.open", `decision:${id}`);
  return "ok";
}
/** Someone other than the first moderator decides, whenever there is someone else. */
export async function otherReviewerNeeded(actor: Actor, d: Pick<Decision, "moderatorId">) {
  if (d.moderatorId !== actor.id) return false;
  const [{ n }] = await db.select({ n: count() }).from(U).where(and(inArray(U.role, ["moderator", "admin"]), isNull(U.blockedAt), ne(U.id, actor.id)));
  return n > 0;
}
export async function resolveAppeal(actor: Actor, id: number, reverse: boolean, answer: string): Promise<Outcome> {
  const d = await db.query.decisions.findFirst({ where: and(eq(R.id, id), eq(R.appealStatus, "open")) });
  if (!d) return "gone";
  if (await otherReviewerNeeded(actor, d)) return "other";
  const [r] = await db.update(R).set({ appealStatus: reverse ? "reversed" : "upheld", appealResponse: answer }).where(and(eq(R.id, id), eq(R.appealStatus, "open"))).returning();
  if (!r) return "gone";
  if (reverse) await undo(actor, d);
  await audit(actor.id, `appeal.${r.appealStatus}`, `decision:${id}`);
  const u = d.userId ? await db.query.user.findFirst({ where: eq(U.id, d.userId) }) : null;
  if (u) {
    const l = localeOf(u), t = reportsDict[l], m = reportsMail[l].appeal(`${label(t.target, d.targetType)}, ${label(t.action, d.action).toLowerCase()}`, reverse, answer, BRAND.name);
    await sendEmail(u.email, m.subject, m.text);
    await tell(u.id, reverse ? "appeal_reversed" : "appeal_upheld", label(t.target, d.targetType), "/cuenta/decisiones");
  }
  return "ok";
}
async function undo(actor: Actor, d: Decision) {
  const n = Number(d.targetId);
  if (d.targetType === "user") await unblockUser(actor, d.targetId);
  if (d.targetType === "dealer") await db.update(schema.dealers).set({ status: d.action === "suspended" ? "verified" : "pending", statusReason: null }).where(and(eq(schema.dealers.id, n), eq(schema.dealers.status, d.action)));
  if (d.targetType === "listing") {
    // Only while the ad is still in the state this decision left it in (the owner may have edited or deleted it)
    const [l] = await db.update(L).set({ status: "pending", statusReason: null }).where(and(eq(L.id, n), eq(L.status, d.action), or(isNull(L.statusReason), sql`${L.statusReason} not in ('owner', ${BLOCKED})`))).returning({ id: L.id });
    if (l) await approveListing(actor, n);
  }
  if (d.targetType === "review") await db.update(schema.sellerReviews).set({ hiddenAt: null }).where(eq(schema.sellerReviews.id, n));
  if (d.targetType === "model_review") await db.update(schema.modelReviews).set({ status: "active" }).where(and(eq(schema.modelReviews.id, n), eq(schema.modelReviews.status, "rejected")));
  if (d.targetType === "ad") await db.update(schema.adCampaigns).set({ status: "pending", statusReason: null }).where(and(eq(schema.adCampaigns.id, n), eq(schema.adCampaigns.status, "rejected")));
}

/* ---------- What a report or decision points at ---------- */
export type TargetInfo = { title: string; text?: string; href?: string; adminHref?: string; ownerId: string | null; ownerName?: string };
/** `viewerId`: a private message is only described to someone who took part in that conversation. */
export async function describeTarget(type: string, id: string, viewerId?: string | null): Promise<TargetInfo | null> {
  if (type === "user") {
    const u = id.length < 80 ? await db.query.user.findFirst({ where: eq(U.id, id) }) : null;
    return u ? { title: u.name, ownerId: u.id, ownerName: u.name, adminHref: `/admin/usuarios/${u.id}` } : null;
  }
  const n = Number(id);
  if (!/^\d{1,9}$/.test(id) || !n) return null;
  const name = async (uid: string | null) => (uid ? (await db.query.user.findFirst({ where: eq(U.id, uid), columns: { name: true } }))?.name : undefined);
  if (type === "listing") { const l = await db.query.listings.findFirst({ where: eq(L.id, n) }); return l && l.make ? { title: listingTitle(l), text: l.description, href: listingPath(l), adminHref: `/admin/anuncios/${n}`, ownerId: l.sellerId, ownerName: await name(l.sellerId) } : null; }
  if (type === "review") { const r = await db.query.sellerReviews.findFirst({ where: eq(schema.sellerReviews.id, n) }); return r ? { title: `${r.rating}/5`, text: r.body, ownerId: r.authorId, ownerName: await name(r.authorId) } : null; }
  if (type === "model_review") { const r = await db.query.modelReviews.findFirst({ where: eq(schema.modelReviews.id, n) }); return r ? { title: r.title, text: [r.pros, r.cons, r.body].filter(Boolean).join("\n"), href: `/opiniones/${r.make}/${r.model}`, ownerId: r.authorId, ownerName: await name(r.authorId) } : null; }
  if (type === "ad") { const a = await db.query.adCampaigns.findFirst({ where: eq(schema.adCampaigns.id, n) }); return a ? { title: a.title, text: `${a.body}\n${a.url}`, adminHref: "/admin/publicidad", ownerId: a.ownerId, ownerName: a.advertiser } : null; }
  if (type === "dealer") { const d = await db.query.dealers.findFirst({ where: eq(schema.dealers.id, n) }); return d ? { title: d.name, href: `/concesionario/${d.slug}`, adminHref: "/admin/concesionarios", ownerId: d.ownerId, ownerName: d.legalName } : null; }
  if (type === "message") {
    const M = schema.messages, C = schema.conversations;
    const [m] = await db.select({ body: M.body, sender: M.senderId, buyer: C.buyerId, seller: C.sellerId }).from(M).innerJoin(C, eq(C.id, M.conversationId)).where(eq(M.id, n));
    if (!m || !viewerId || (viewerId !== m.buyer && viewerId !== m.seller)) return null;
    return { title: `#${n}`, text: m.body, ownerId: m.sender, ownerName: await name(m.sender) };
  }
  return null;
}
export const recentDecisions = (userId: string) => db.select({ n: count() }).from(R).where(and(eq(R.userId, userId), gte(R.createdAt, new Date(Date.now() - 365 * DAY)), or(isNull(R.appealStatus), ne(R.appealStatus, "reversed")))).then((r) => r[0].n);
