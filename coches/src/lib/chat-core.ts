import "server-only";
import { and, asc, desc, eq, gt, inArray, isNotNull, isNull, or, sql } from "drizzle-orm";
import { after } from "next/server";
import { db, schema } from "@/db";
import { localePath, type Locale } from "@/i18n";
import { BRAND } from "./brand";
import { sendEmail } from "./email";
import { emailText } from "./email-text";
import { listingTitle } from "./format";
import { isLive } from "./listings";
import { notify } from "./notify";
import type { Tx } from "./listing-core";

const C = schema.conversations, M = schema.messages, L = schema.listings;
export type ChatFail = "notFound" | "own" | "notLive" | "blocked" | "empty" | "amount" | "state";
export type ChatResult = { ok: true; id: number; message?: ChatMessage } | { ok: false; code: ChatFail };
/** open | accepted | declined | replaced (the buyer sent a newer offer) */
export type ChatMessage = { id: number; mine: boolean; kind: string; body: string; amount: number | null; status: string | null; at: string };
const no = (code: ChatFail): ChatResult => ({ ok: false, code });
type Conversation = typeof C.$inferSelect;
export const partOf = (userId: string) => or(eq(C.buyerId, userId), eq(C.sellerId, userId));
export const toMessage = (m: typeof M.$inferSelect, userId: string): ChatMessage => ({ id: m.id, mine: m.senderId === userId, kind: m.kind, body: m.body, amount: m.offerAmount, status: m.offerStatus, at: m.createdAt.toISOString() });
const MAX_OFFER = 9_999_999;

async function lock(tx: Tx, userId: string, id: number) {
  const [c] = await tx.select().from(C).where(and(eq(C.id, id), partOf(userId))).for("update");
  return c ?? null;
}
/** Adds a message with the conversation locked. `alert` is true when the other side had nothing unread from us. */
async function add(tx: Tx, c: Conversation, senderId: string, v: { body: string; offer?: number }) {
  const buyer = c.buyerId === senderId, readAt = buyer ? C.sellerReadAt : C.buyerReadAt;
  const [{ n }] = await tx.select({ n: sql<number>`count(*)::int` }).from(M).innerJoin(C, eq(C.id, M.conversationId))
    .where(and(eq(M.conversationId, c.id), eq(M.senderId, senderId), or(sql`${readAt} is null`, gt(M.createdAt, readAt))));
  if (v.offer) await tx.update(M).set({ offerStatus: "replaced" }).where(and(eq(M.conversationId, c.id), eq(M.offerStatus, "open")));
  // clock_timestamp(), not now(): messages are ordered by when they are written under the lock
  const [m] = await tx.insert(M).values({ conversationId: c.id, senderId, kind: v.offer ? "offer" : "text", body: v.body, offerAmount: v.offer ?? null, offerStatus: v.offer ? "open" : null, createdAt: sql`clock_timestamp()` as never }).returning();
  await tx.update(C).set({ lastMessageAt: m.createdAt }).where(eq(C.id, c.id));
  return { m, alert: n === 0 };
}
/** In-app notice for the first unread message and for every offer; one email per conversation until it is read. */
async function tell(c: Conversation, senderId: string, offer: number | undefined, first: boolean) {
  const to = c.buyerId === senderId ? c.sellerId : c.buyerId, href = `/cuenta/mensajes/${c.id}`;
  const [[l], [u]] = await Promise.all([db.select().from(L).where(eq(L.id, c.listingId)), db.select().from(schema.user).where(eq(schema.user.id, to))]);
  if (!l || !u || u.blockedAt) return;
  const title = listingTitle(l), loc = u.locale as Locale;
  if (first || offer) await notify(to, offer ? "offer" : "message", { title, conversationId: c.id, ...(offer ? { amount: offer } : {}) }, href);
  if (first && u.emailMessages) { const m = emailText(loc).message(title, BRAND.url + localePath(loc, href)); await sendEmail(u.email, m.subject, m.text); }
}

export async function startConversation(userId: string, listingId: number, body: string, offer?: number): Promise<ChatResult> {
  body = body.trim();
  if (!body && !offer) return no("empty");
  if (offer !== undefined && !(Number.isSafeInteger(offer) && offer > 0 && offer <= MAX_OFFER)) return no("amount");
  const [l] = await db.select().from(L).where(eq(L.id, listingId));
  if (!l || !isLive(l)) return no("notLive");
  if (l.sellerId === userId) return no("own");
  const out = await db.transaction(async (tx) => {
    // A block covers every conversation between the two people
    const [block] = await tx.select({ id: C.id }).from(C).where(and(isNotNull(C.blockedBy), or(and(eq(C.buyerId, userId), eq(C.sellerId, l.sellerId)), and(eq(C.buyerId, l.sellerId), eq(C.sellerId, userId))))).limit(1);
    if (block) return null;
    const made = await tx.insert(C).values({ listingId, buyerId: userId, sellerId: l.sellerId }).onConflictDoNothing().returning();
    const [c] = made.length ? made : await tx.select().from(C).where(and(eq(C.listingId, listingId), eq(C.buyerId, userId))).for("update");
    if (made.length) {
      const S = schema.listingStats;
      await tx.insert(S).values({ listingId, day: new Date().toISOString().slice(0, 10), chats: 1 }).onConflictDoUpdate({ target: [S.listingId, S.day], set: { chats: sql`${S.chats} + 1` } });
    }
    const first = body ? await add(tx, c, userId, { body }) : null, second = offer ? await add(tx, c, userId, { body: "", offer }) : null;
    return { c, alert: (first ?? second)!.alert };
  });
  if (!out) return no("blocked");
  after(() => tell(out.c, userId, offer, out.alert));
  return { ok: true, id: out.c.id };
}
export async function sendMessage(userId: string, id: number, v: { body?: string; offer?: number }): Promise<ChatResult> {
  const body = (v.body ?? "").trim(), { offer } = v;
  if (!body && offer === undefined) return no("empty");
  if (offer !== undefined && !(Number.isSafeInteger(offer) && offer > 0 && offer <= MAX_OFFER)) return no("amount");
  const out = await db.transaction(async (tx) => {
    const c = await lock(tx, userId, id);
    if (!c) return "notFound" as const;
    if (c.blockedBy) return "blocked" as const;
    if (offer) {
      if (c.buyerId !== userId) return "state" as const;
      const [l] = await tx.select().from(L).where(eq(L.id, c.listingId));
      if (!isLive(l)) return "notLive" as const;
    }
    return { c, ...(await add(tx, c, userId, { body, offer })) };
  });
  if (typeof out === "string") return no(out);
  after(() => tell(out.c, userId, offer, out.alert));
  return { ok: true, id, message: toMessage(out.m, userId) };
}
/** Only the seller answers, and only an offer still open. Accepting is a statement of interest, not a contract. */
export async function answerOffer(userId: string, messageId: number, accept: boolean): Promise<ChatResult> {
  const out = await db.transaction(async (tx) => {
    const [m] = await tx.select().from(M).where(eq(M.id, messageId));
    const c = m && (await lock(tx, userId, m.conversationId));
    if (!c || c.sellerId !== userId) return "notFound" as const;
    if (c.blockedBy) return "blocked" as const;
    const [done] = await tx.update(M).set({ offerStatus: accept ? "accepted" : "declined" }).where(and(eq(M.id, messageId), eq(M.offerStatus, "open"))).returning();
    return done ? { c, m: done } : ("state" as const);
  });
  if (typeof out === "string") return no(out);
  after(async () => {
    const [l] = await db.select().from(L).where(eq(L.id, out.c.listingId));
    if (l) await notify(out.c.buyerId, "offer", { title: listingTitle(l), conversationId: out.c.id, amount: out.m.offerAmount!, answer: accept ? "accepted" : "declined" }, `/cuenta/mensajes/${out.c.id}`);
  });
  return { ok: true, id: out.c.id };
}
export async function setBlock(userId: string, id: number, on: boolean): Promise<ChatResult> {
  return db.transaction(async (tx) => {
    const c = await lock(tx, userId, id);
    if (!c) return no("notFound");
    if (c.blockedBy && c.blockedBy !== userId) return no("blocked");
    await tx.update(C).set({ blockedBy: on ? userId : null }).where(eq(C.id, id));
    return { ok: true, id };
  });
}
/** Marks as read up to the newest message this query can see, so one that arrives meanwhile stays unread. True when something changed. */
export async function markRead(userId: string, c: Conversation) {
  const col = c.buyerId === userId ? { buyerReadAt: true } : { sellerReadAt: true }, field = "buyerReadAt" in col ? C.buyerReadAt : C.sellerReadAt;
  const newest = sql`(select max(${M.createdAt}) from ${M} where ${M.conversationId} = ${c.id} and ${M.senderId} <> ${userId})`;
  const done = await db.update(C).set({ ["buyerReadAt" in col ? "buyerReadAt" : "sellerReadAt"]: newest }).where(and(eq(C.id, c.id), sql`${newest} > coalesce(${field}, 'epoch'::timestamptz)`)).returning({ id: C.id });
  // The matching notices say nothing new once the thread is open
  const N = schema.notifications, seen = await db.update(N).set({ readAt: new Date() }).where(and(eq(N.userId, userId), isNull(N.readAt), eq(N.href, `/cuenta/mensajes/${c.id}`))).returning({ id: N.id });
  return done.length + seen.length > 0;
}
export async function getConversation(userId: string, id: number) {
  if (!Number.isSafeInteger(id) || id < 1 || id >= 2 ** 31) return null;
  const [c] = await db.select().from(C).where(and(eq(C.id, id), partOf(userId)));
  return c ?? null;
}
/** Messages after an id (or the last 100), plus the state of every offer, which can change later. */
export async function thread(userId: string, id: number, afterId = 0) {
  const rows = afterId ? await db.select().from(M).where(and(eq(M.conversationId, id), gt(M.id, afterId))).orderBy(asc(M.id)).limit(200)
    : (await db.select().from(M).where(eq(M.conversationId, id)).orderBy(desc(M.id)).limit(200)).reverse();
  const offers = await db.select({ id: M.id, status: M.offerStatus }).from(M).where(and(eq(M.conversationId, id), eq(M.kind, "offer")));
  return { messages: rows.map((m) => toMessage(m, userId)), offers };
}
/** Both sides have written: the condition for a verified review. */
export async function twoWay(id: number, tx: Pick<Tx, "select"> = db) {
  const [{ n }] = await tx.select({ n: sql<number>`count(distinct ${M.senderId})::int` }).from(M).where(eq(M.conversationId, id));
  return n > 1;
}
export async function inbox(userId: string, page: number, size = 30) {
  const rows = await db.select().from(C).where(partOf(userId)).orderBy(desc(C.lastMessageAt)).limit(size + 1).offset((page - 1) * size);
  const list = rows.slice(0, size), ids = list.map((c) => c.id);
  if (!ids.length) return { items: [], more: false };
  const others = [...new Set(list.map((c) => (c.buyerId === userId ? c.sellerId : c.buyerId)))], cars = [...new Set(list.map((c) => c.listingId))];
  const [last, people, listings, photos, dealers] = await Promise.all([
    db.selectDistinctOn([M.conversationId]).from(M).where(inArray(M.conversationId, ids)).orderBy(M.conversationId, desc(M.id)),
    db.select({ id: schema.user.id, name: schema.user.name }).from(schema.user).where(inArray(schema.user.id, others)),
    db.select().from(L).where(inArray(L.id, cars)),
    db.selectDistinctOn([schema.photos.listingId]).from(schema.photos).where(inArray(schema.photos.listingId, cars)).orderBy(schema.photos.listingId, schema.photos.position, schema.photos.id),
    db.select({ ownerId: schema.dealers.ownerId, name: schema.dealers.name }).from(schema.dealers).where(inArray(schema.dealers.ownerId, others)),
  ]);
  return {
    more: rows.length > size,
    items: list.map((c) => {
      const buyer = c.buyerId === userId, other = buyer ? c.sellerId : c.buyerId, m = last.find((x) => x.conversationId === c.id), read = buyer ? c.buyerReadAt : c.sellerReadAt;
      return {
        id: c.id, buyer, listing: listings.find((l) => l.id === c.listingId)!, photo: photos.find((p) => p.listingId === c.listingId)?.key, last: m ? toMessage(m, userId) : null,
        name: (buyer && dealers.find((d) => d.ownerId === other)?.name) || people.find((p) => p.id === other)?.name || "", unread: !!m && m.senderId !== userId && (!read || m.createdAt > read),
      };
    }),
  };
}
