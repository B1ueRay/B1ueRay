import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import Stripe from "stripe";
import { and, count, desc, eq, gt, inArray, isNotNull, isNull, lt } from "drizzle-orm";
import { db, schema } from "@/db";
import type { User } from "@/db/schema";
import { isLocale, localePath, type Locale } from "@/i18n";
import { payMail } from "@/i18n/pay";
import { BRAND, isDemo } from "./brand";
import { sendEmail } from "./email";
import { day, eurCents, listingTitle } from "./format";
import { audit, notify } from "./notify";
import { activePlan, findProduct, PLAN_LIMITS, vatOf, type Product } from "./products";

const O = schema.orders, L = schema.listings, D = schema.dealers, A = schema.adCampaigns;
const DAY = 86_400_000;
export type Order = typeof O.$inferSelect;
type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type ListingRow = typeof L.$inferSelect;

/* ---------- Provider ---------- */
/** Stripe needs both keys: without the webhook secret a paid order could never be fulfilled, so selling stays off. */
export function paymentProvider(): "stripe" | "demo" | null {
  if (process.env.STRIPE_SECRET_KEY) return process.env.STRIPE_WEBHOOK_SECRET ? "stripe" : null;
  return isDemo() ? "demo" : null;
}
let client: Stripe | null = null;
export const stripe = () => (client ??= new Stripe(process.env.STRIPE_SECRET_KEY!));

/* ---------- Signed links for people who cannot log in ---------- */
const secret = () => process.env.BETTER_AUTH_SECRET || "development-only-secret-not-for-production";
export const signId = (kind: "withdraw" | "appeal", id: number) => createHmac("sha256", secret()).update(`${kind}:${id}`).digest("base64url");
export function checkSignature(kind: "withdraw" | "appeal", id: number, sig: string | undefined) {
  const a = Buffer.from(signId(kind, id)), b = Buffer.from(sig || "");
  return a.length === b.length && timingSafeEqual(a, b);
}
export const absUrl = (l: Locale, path: string) => BRAND.url + localePath(l, path);
export const localeOf = (u: { locale: string } | null | undefined): Locale => (isLocale(u?.locale) ? u.locale : "es");
const getUser = (id: string | null) => (id ? db.query.user.findFirst({ where: eq(schema.user.id, id) }) : Promise.resolve(undefined));

/* ---------- Orders ---------- */
export type OrderError = "disabled" | "product" | "listing" | "dealer" | "campaign" | "consent" | "provider";
/** A private person promoting their own ad is a consumer. Dealers and advertisers buy for their business. */
export const isConsumerOrder = (o: Pick<Order, "product" | "dealerId" | "provider">) => findProduct(o.product)?.kind === "listing" && !o.dealerId && o.provider !== "plan";

export async function createOrder(i: { user: User; productId: string; listingId?: number; campaignId?: number; consent: boolean; locale: Locale }): Promise<{ url: string } | { error: OrderError }> {
  const provider = paymentProvider(), p = findProduct(i.productId);
  if (!provider) return { error: "disabled" };
  if (!p) return { error: "product" };
  const dealer = await db.query.dealers.findFirst({ where: eq(D.ownerId, i.user.id) });
  let listingId: number | null = null, campaignId: number | null = null, title = "";
  if (p.kind === "listing") {
    const [l] = i.listingId ? await db.select().from(L).where(and(eq(L.id, i.listingId), eq(L.sellerId, i.user.id), eq(L.status, "active"), gt(L.expiresAt, new Date()))) : [];
    if (!l) return { error: "listing" };
    listingId = l.id; title = listingTitle(l);
  } else if (p.kind === "dealer") {
    if (dealer?.status !== "verified") return { error: "dealer" };
    title = dealer.name;
  } else {
    const [c] = i.campaignId ? await db.select().from(A).where(and(eq(A.id, i.campaignId), eq(A.ownerId, i.user.id))) : [];
    if (!c || c.status === "rejected") return { error: "campaign" };
    campaignId = c.id; title = c.title;
  }
  const consumer = p.kind === "listing" && !dealer;
  if (consumer && !i.consent) return { error: "consent" };
  const [o] = await db.insert(O).values({
    userId: i.user.id, product: p.id, listingId, campaignId, dealerId: p.kind === "ads" ? null : dealer?.id ?? null,
    amountCents: p.cents, vatCents: vatOf(p.cents), provider, immediateConsentAt: i.consent ? new Date() : null,
  }).returning();
  if (provider === "demo") return { url: localePath(i.locale, `/pago/demo/${o.id}`) };
  try {
    const metadata = { orderId: String(o.id) };
    const s = await stripe().checkout.sessions.create({
      mode: "payment", locale: i.locale, customer_email: i.user.email, client_reference_id: String(o.id), metadata, payment_intent_data: { metadata, description: `${BRAND.name}: ${p.name[i.locale]}` },
      line_items: [{ quantity: 1, price_data: { currency: "eur", unit_amount: p.cents, tax_behavior: "inclusive", product_data: { name: `${p.name[i.locale]}: ${title}`.slice(0, 200), description: p.text[i.locale] } } }],
      success_url: absUrl(i.locale, `/pago/ok?pedido=${o.id}`), cancel_url: absUrl(i.locale, `/pago/cancelado?pedido=${o.id}`),
      expires_at: Math.floor(Date.now() / 1000) + 3600,
    }, { idempotencyKey: `checkout-${o.id}-${o.createdAt.getTime()}` });
    if (!s.url) throw new Error("Stripe returned no URL");
    await db.update(O).set({ providerRef: s.id }).where(eq(O.id, o.id));
    return { url: s.url };
  } catch (e) {
    console.error("checkout failed", o.id, e);
    await db.update(O).set({ status: "failed" }).where(and(eq(O.id, o.id), eq(O.status, "pending")));
    return { error: "provider" };
  }
}

/* ---------- Fulfilment ---------- */
const later = (end: Date | null, days: number, now: Date) => new Date(Math.max(now.getTime(), end?.getTime() ?? 0) + days * DAY);

async function applyEffects(tx: Tx, o: Order, p: Product, now: Date) {
  if (p.kind === "listing" && o.listingId) {
    const [l] = await tx.select().from(L).where(eq(L.id, o.listingId)).for("update");
    if (!l) return;
    const e = p.effects ?? [];
    await tx.update(L).set({
      ...(e.includes("bump") && { bumpedAt: now }), ...(e.includes("highlight") && { highlightUntil: later(l.highlightUntil, p.days, now) }),
      ...(e.includes("top") && { topUntil: later(l.topUntil, p.days, now) }), ...(e.includes("home") && { homeUntil: later(l.homeUntil, p.days, now) }),
    }).where(eq(L.id, l.id));
  }
  if (p.kind === "dealer" && o.dealerId && p.plan) {
    const [d] = await tx.select().from(D).where(eq(D.id, o.dealerId)).for("update");
    if (!d) return;
    const cur = activePlan(d);
    let until = later(cur === p.plan ? d.planUntil : null, p.days, now);
    if (cur !== "free" && cur !== p.plan) { // changing plan: days left are converted by price
      const old = findProduct(`plan-${cur}`);
      if (old) until = new Date(until.getTime() + (d.planUntil!.getTime() - now.getTime()) * (old.cents / p.cents));
    }
    await tx.update(D).set({ plan: p.plan, planUntil: until }).where(eq(D.id, d.id));
  }
  if (p.kind === "ads" && o.campaignId) {
    const [c] = await tx.select().from(A).where(eq(A.id, o.campaignId)).for("update");
    if (!c) return;
    const running = c.status === "active" || c.status === "paused";
    await tx.update(A).set({ impressionsBought: c.impressionsBought + (p.impressions ?? 0), ...(running ? { endsAt: later(c.endsAt, p.days, now) } : { status: "pending", startsAt: null, endsAt: null }) }).where(eq(A.id, c.id));
  }
}
/** Exactly once: only the call that flips the row to `paid` applies the effects. */
export async function fulfilOrder(id: number, paid: { amountCents: number; currency: string }): Promise<boolean> {
  if (paid.currency.toLowerCase() !== "eur") return false;
  const now = new Date();
  const o = await db.transaction(async (tx) => {
    // `failed` is accepted too: money that arrives late must still be honoured
    const [row] = await tx.update(O).set({ status: "paid", paidAt: now }).where(and(eq(O.id, id), inArray(O.status, ["pending", "failed"]), eq(O.amountCents, paid.amountCents))).returning();
    const p = row && findProduct(row.product);
    if (!row) return null;
    if (p) await applyEffects(tx, row, p, now);
    return row;
  });
  if (!o) return false;
  await audit(null, "order.paid", `order:${o.id}`, { product: o.product, cents: o.amountCents, provider: o.provider });
  const u = await getUser(o.userId), p = findProduct(o.product);
  if (u && p) {
    const l = localeOf(u), t = payMail[l];
    const mail = t.paid({
      n: o.id, product: p.name[l], amount: eurCents(l, o.amountCents), vat: eurCents(l, o.vatCents), days: p.days, date: stamp(l, now), url: absUrl(l, "/cuenta/compras"), brand: BRAND.name,
      extra: [o.provider === "demo" && t.demo, p.kind === "ads" && t.adsReview, isConsumerOrder(o) && t.withdrawInfo(day(l, withdrawalDeadline(now)), absUrl(l, `/desistir/confirmar?pedido=${o.id}&f=${signId("withdraw", o.id)}`))].filter(Boolean).join("\n\n"),
    });
    await sendEmail(u.email, mail.subject, mail.text);
    await notify(u.id, "payment", { title: p.name[l], product: o.product, amount: o.amountCents, order: o.id, status: "paid" }, "/cuenta/compras");
  }
  return true;
}
export const stamp = (l: Locale, d: Date) => new Intl.DateTimeFormat({ es: "es-ES", en: "en-GB", ru: "ru-RU" }[l], { dateStyle: "long", timeStyle: "long", timeZone: "Europe/Madrid" }).format(d);

/** Plans with included top ads: each use is a zero-cost order, so there is one history of effects. */
export async function includedTops(d: { id: number; plan: string; planUntil: Date | null }) {
  const total = PLAN_LIMITS[activePlan(d)].top;
  const [{ n }] = await db.select({ n: count() }).from(O).where(and(eq(O.dealerId, d.id), eq(O.provider, "plan"), gt(O.paidAt, new Date(Date.now() - 30 * DAY))));
  return { total, left: Math.max(0, total - n) };
}
export async function applyIncludedTop(user: User, listingId: number): Promise<"ok" | "none" | "listing"> {
  return db.transaction(async (tx) => {
    const [d] = await tx.select().from(D).where(and(eq(D.ownerId, user.id), eq(D.status, "verified"))).for("update");
    if (!d) return "none";
    const now = new Date(), limit = PLAN_LIMITS[activePlan(d)].top;
    const [{ n }] = await tx.select({ n: count() }).from(O).where(and(eq(O.dealerId, d.id), eq(O.provider, "plan"), gt(O.paidAt, new Date(now.getTime() - 30 * DAY))));
    if (n >= limit) return "none";
    const [l] = await tx.select({ id: L.id }).from(L).where(and(eq(L.id, listingId), eq(L.sellerId, user.id), eq(L.status, "active"), gt(L.expiresAt, now)));
    if (!l) return "listing";
    const [o] = await tx.insert(O).values({ userId: user.id, product: "destacado", listingId, dealerId: d.id, amountCents: 0, vatCents: 0, status: "paid", provider: "plan", paidAt: now }).returning();
    await applyEffects(tx, o, findProduct("destacado")!, now);
    return "ok";
  });
}

/* ---------- Withdrawal and refunds ---------- */
/** End of the 14th calendar day after the contract day, Spanish time (rounded in the buyer's favour in summer). */
export function withdrawalDeadline(paidAt: Date) {
  const [y, m, d] = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid" }).format(paidAt).split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + 15) - 3_600_000 - 1);
}
const ENDS = { top: "topUntil", highlight: "highlightUntil", home: "homeUntil" } as const;
const timed = (p: Product) => (p.effects ?? []).filter((e): e is keyof typeof ENDS => e !== "bump");
/**
 * Unused time of an order. Purchases stack, so the unused part is what is left on the ad, capped at what this order added.
 * If the ad no longer exists we count from the payment.
 */
export function unusedMs(o: Pick<Order, "paidAt">, p: Product, l: ListingRow | null, now = new Date()) {
  const total = p.days * DAY;
  const left = l ? Math.max(0, ...timed(p).map((e) => (l[ENDS[e]]?.getTime() ?? 0) - now.getTime())) : (o.paidAt?.getTime() ?? 0) + total - now.getTime();
  return Math.min(total, Math.max(0, left));
}
export type WithdrawalState = { state: "ok" | "done" | "expired" | "used" | "business" | "unpaid"; deadline?: Date; refundCents?: number; unusedDays?: number; days?: number };
/** refund = price x unused time / contracted time, rounded up. Without consent to start at once nothing can be charged: full refund. */
export function withdrawal(o: Order, l: ListingRow | null, now = new Date()): WithdrawalState {
  const p = findProduct(o.product);
  if (o.withdrawnAt || o.refundCents != null || o.status === "refunded") return { state: "done" };
  if (o.status !== "paid" || !o.paidAt || !p) return { state: "unpaid" };
  if (!isConsumerOrder(o)) return { state: "business" };
  const deadline = withdrawalDeadline(o.paidAt);
  if (now > deadline) return { state: "expired", deadline };
  const unused = unusedMs(o, p, l, now), total = p.days * DAY;
  if (o.immediateConsentAt && unused === 0) return { state: "used", deadline };
  return { state: "ok", deadline, days: p.days, unusedDays: unused / DAY, refundCents: o.immediateConsentAt ? Math.min(o.amountCents, Math.ceil((o.amountCents * unused) / total)) : o.amountCents };
}
async function endEffects(tx: Tx, o: Order, now: Date) {
  const p = findProduct(o.product);
  if (!p) return;
  if (p.kind === "listing" && o.listingId) {
    const [l] = await tx.select().from(L).where(eq(L.id, o.listingId)).for("update");
    if (!l) return;
    const cut = unusedMs(o, p, l, now), set: Partial<ListingRow> = {};
    for (const e of timed(p)) { const end = l[ENDS[e]]; if (end) { const t = end.getTime() - cut; set[ENDS[e]] = t > now.getTime() ? new Date(t) : null; } }
    if (Object.keys(set).length) await tx.update(L).set(set).where(eq(L.id, l.id));
  } else if (p.kind === "dealer" && o.dealerId) {
    const [d] = await tx.select().from(D).where(eq(D.id, o.dealerId)).for("update");
    if (!d?.planUntil || d.plan !== p.plan) return;
    const t = d.planUntil.getTime() - Math.min(p.days * DAY, Math.max(0, d.planUntil.getTime() - now.getTime()));
    await tx.update(D).set(t > now.getTime() ? { planUntil: new Date(t) } : { plan: "free", planUntil: null }).where(eq(D.id, d.id));
  } else if (p.kind === "ads" && o.campaignId) {
    const [c] = await tx.select().from(A).where(eq(A.id, o.campaignId)).for("update");
    if (!c) return;
    const bought = Math.max(c.impressions, c.impressionsBought - (p.impressions ?? 0));
    await tx.update(A).set({ impressionsBought: bought, ...(bought <= c.impressions && ["active", "paused", "pending"].includes(c.status) && { status: c.status === "pending" ? "draft" : "ended" }) }).where(eq(A.id, c.id));
  }
}
/**
 * Withdrawal is valid the moment it is declared: it is recorded with its amount, the service stops and the receipt goes out.
 * The order becomes `refunded` only when the money movement is confirmed (see settleRefund, retried by the cron job).
 */
export async function withdrawOrder(id: number, userId: string | null): Promise<WithdrawalState & { settled?: boolean }> {
  const now = new Date();
  const r = await db.transaction(async (tx) => {
    const [o] = await tx.select().from(O).where(and(eq(O.id, id), userId ? eq(O.userId, userId) : undefined)).for("update");
    if (!o) return { s: { state: "unpaid" } as WithdrawalState };
    const [l] = o.listingId ? await tx.select().from(L).where(eq(L.id, o.listingId)) : [];
    const s = withdrawal(o, l ?? null, now);
    if (s.state !== "ok") return { s };
    await tx.update(O).set({ withdrawnAt: now, refundCents: s.refundCents }).where(eq(O.id, id));
    await endEffects(tx, o, now);
    return { s, o };
  });
  if (!r.o) return r.s;
  await audit(userId, "order.withdrawn", `order:${id}`, { refundCents: r.s.refundCents });
  const settled = await settleRefund(id);
  const u = await getUser(r.o.userId), p = findProduct(r.o.product);
  if (u && p) {
    const l = localeOf(u), t = payMail[l];
    const mail = t.withdrawn({ n: id, product: p.name[l], when: stamp(l, now), name: u.name, amount: eurCents(l, r.s.refundCents!), brand: BRAND.name, extra: r.o.provider === "demo" ? t.demo : "" });
    await sendEmail(u.email, mail.subject, mail.text);
    await notify(u.id, "payment", { title: p.name[l], product: r.o.product, amount: r.s.refundCents!, order: id, status: "withdrawn" }, "/cuenta/compras");
  }
  return { ...r.s, settled };
}
/** Back office: full refund, the service ends. */
export async function refundOrder(actorId: string, id: number, reason: string): Promise<{ ok: boolean; settled?: boolean }> {
  const now = new Date();
  const o = await db.transaction(async (tx) => {
    const [row] = await tx.update(O).set({ refundCents: O.amountCents }).where(and(eq(O.id, id), eq(O.status, "paid"), isNull(O.refundCents), gt(O.amountCents, 0))).returning();
    if (row) await endEffects(tx, row, now);
    return row;
  });
  if (!o) return { ok: false };
  await audit(actorId, "order.refund", `order:${id}`, { cents: o.amountCents, reason });
  const settled = await settleRefund(id), u = await getUser(o.userId), p = findProduct(o.product);
  if (u && p) {
    const l = localeOf(u), t = payMail[l], mail = t.refunded({ n: id, product: p.name[l], amount: eurCents(l, o.amountCents), reason, brand: BRAND.name, extra: o.provider === "demo" ? t.demo : "" });
    await sendEmail(u.email, mail.subject, mail.text);
    await notify(u.id, "payment", { title: p.name[l], product: o.product, amount: o.amountCents, order: id, status: "refunded" }, "/cuenta/compras");
  }
  return { ok: true, settled };
}
/** Moves the money for an order whose refundCents is set. Safe to repeat: looks for an existing refund first. */
export async function settleRefund(id: number): Promise<boolean> {
  const o = await db.query.orders.findFirst({ where: eq(O.id, id) });
  if (!o) return false;
  if (o.status === "refunded") return true;
  if (o.status !== "paid" || o.refundCents == null) return false;
  if (o.provider === "stripe" && o.refundCents > 0) {
    try {
      const s = stripe(), ses = await s.checkout.sessions.retrieve(o.providerRef!);
      const pi = typeof ses.payment_intent === "string" ? ses.payment_intent : ses.payment_intent?.id;
      if (!pi) throw new Error("No payment intent");
      const prev = (await s.refunds.list({ payment_intent: pi, limit: 100 })).data;
      const dead = prev.filter((r) => r.status === "failed" || r.status === "canceled").length;
      const r = prev.find((x) => x.metadata?.orderId === String(id) && x.status !== "failed" && x.status !== "canceled")
        ?? await s.refunds.create({ payment_intent: pi, amount: o.refundCents, reason: "requested_by_customer", metadata: { orderId: String(id) } }, { idempotencyKey: `refund-${id}-${pi}-${dead}` });
      if (r.status !== "succeeded") return false;
    } catch (e) { console.error("refund failed", id, e); return false; }
  }
  await db.update(O).set({ status: "refunded" }).where(and(eq(O.id, id), eq(O.status, "paid"), isNotNull(O.refundCents)));
  return true;
}
export const unsettledRefunds = (n = 50) => db.select({ id: O.id }).from(O).where(and(eq(O.status, "paid"), isNotNull(O.refundCents))).orderBy(desc(O.id)).limit(n);

/* ---------- Stripe events ---------- */
/** Every branch is idempotent: Stripe repeats and reorders events. */
export async function handleStripeEvent(e: Stripe.Event): Promise<string> {
  if (e.type === "checkout.session.completed" || e.type === "checkout.session.async_payment_succeeded") {
    const s = e.data.object, id = Number(s.metadata?.orderId);
    if (e.type === "checkout.session.completed" && s.payment_status !== "paid") return "awaiting payment";
    const o = Number.isSafeInteger(id) ? await db.query.orders.findFirst({ where: and(eq(O.id, id), eq(O.provider, "stripe")) }) : undefined;
    if (!o || o.providerRef !== s.id) return "unknown order";
    if (s.amount_total !== o.amountCents || s.currency !== "eur") {
      await audit(null, "order.mismatch", `order:${id}`, { expected: o.amountCents, got: s.amount_total, currency: s.currency });
      return "amount mismatch";
    }
    return (await fulfilOrder(id, { amountCents: s.amount_total, currency: s.currency })) ? "fulfilled" : "already done";
  }
  if (e.type === "checkout.session.async_payment_failed" || e.type === "checkout.session.expired") {
    await db.update(O).set({ status: "failed" }).where(and(eq(O.providerRef, e.data.object.id), eq(O.status, "pending")));
    return "failed";
  }
  if (e.type === "charge.refunded") {
    const c = e.data.object, id = Number(c.metadata?.orderId);
    if (!Number.isSafeInteger(id)) return "unknown order";
    return db.transaction(async (tx) => {
      const [o] = await tx.select().from(O).where(and(eq(O.id, id), eq(O.provider, "stripe"))).for("update");
      if (!o || (o.status === "refunded" && (o.refundCents ?? 0) >= c.amount_refunded)) return "already done";
      const ours = o.status === "paid" && o.refundCents != null;
      if (ours && c.amount_refunded < o.refundCents!) return "partial";
      // Refund made by hand in the Stripe dashboard: a full one also ends the service
      if (!ours && o.status === "paid" && c.amount_refunded >= o.amountCents) await endEffects(tx, o, new Date());
      await tx.update(O).set({ status: "refunded", refundCents: c.amount_refunded }).where(eq(O.id, id));
      return "refunded";
    });
  }
  return "ignored";
}
/** Stripe closes unpaid sessions after an hour; this only tidies the list. */
export async function failStaleOrders() {
  return (await db.update(O).set({ status: "failed" }).where(and(eq(O.status, "pending"), lt(O.createdAt, new Date(Date.now() - 7 * DAY)))).returning({ id: O.id })).length;
}
