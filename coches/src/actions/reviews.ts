"use server";
import { and, eq, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { ActionState } from "@/components/ui";
import { CATEGORIES, findModel } from "@/data/catalog";
import { db, schema } from "@/db";
import { chat } from "@/i18n/chat";
import { common } from "@/i18n/common";
import { getLocale } from "@/i18n/server";
import { getConversation, twoWay } from "@/lib/chat-core";
import { listingTitle } from "@/lib/format";
import { notify } from "@/lib/notify";
import { rateLimit } from "@/lib/rate-limit";
import { REVIEW_DAYS, dayInSpain } from "@/lib/review-rules";
import { currentUser } from "@/lib/session";

async function begin(key: string, max: number) {
  const [u, l] = await Promise.all([currentUser(), getLocale()]), c = common[l], t = chat[l];
  return { u, c, t, stop: !u ? c.loginNeeded : !(await rateLimit(`${key}:${u.id}`, max, 86400)) ? c.tooMany : null };
}
const score = z.coerce.number().int().min(1).max(5);
const obj = (f: FormData) => Object.fromEntries([...f].filter(([, v]) => typeof v === "string"));

/** Form fields: conversationId, rating 1-5, body, experienceDate (YYYY-MM-DD). */
export async function createSellerReview(_: ActionState, form: FormData): Promise<ActionState> {
  const { u, c, t, stop } = await begin("review", 20);
  if (stop || !u) return { error: stop! };
  const f = t.reviewFail, p = z.object({ conversationId: z.coerce.number().int(), rating: score, body: z.string().trim().min(20).max(1500), experienceDate: z.iso.date() }).safeParse(obj(form));
  const fields: Record<string, string> = {};
  if (!p.success) for (const i of p.error.issues) { const k = String(i.path[0]); fields[k] = k === "rating" ? f.rating : k === "body" ? f.body : f.date; }
  const date = p.data?.experienceDate;
  if (date && (date > dayInSpain() || date < dayInSpain(REVIEW_DAYS))) fields.experienceDate = f.date;
  if (!p.success || Object.keys(fields).length) return { error: c.invalid, fields };
  const conv = await getConversation(u.id, p.data.conversationId);
  if (!conv) return { error: t.fail.notFound };
  if (conv.buyerId !== u.id) return { error: f.buyer };
  if (!(await twoWay(conv.id))) return { error: f.both };
  const made = await db.insert(schema.sellerReviews).values({ sellerId: conv.sellerId, authorId: u.id, conversationId: conv.id, rating: p.data.rating, body: p.data.body, experienceDate: p.data.experienceDate }).onConflictDoNothing().returning({ id: schema.sellerReviews.id });
  if (!made.length) return { error: f.once };
  const l = await db.query.listings.findFirst({ where: eq(schema.listings.id, conv.listingId) });
  await notify(conv.sellerId, "review", { title: l ? listingTitle(l) : "", rating: p.data.rating, reviewId: made[0].id }, `/cuenta/mensajes/${conv.id}`);
  revalidatePath("/", "layout");
  return { ok: true, data: { id: made[0].id } };
}
/** The seller answers once. Form fields: reviewId, reply. */
export async function replySellerReview(_: ActionState, form: FormData): Promise<ActionState> {
  const { u, c, t, stop } = await begin("review", 20);
  if (stop || !u) return { error: stop! };
  const p = z.object({ reviewId: z.coerce.number().int().min(1).max(2 ** 31 - 1), reply: z.string().trim().min(2).max(1000) }).safeParse(obj(form)), R = schema.sellerReviews;
  if (!p.success) return { error: c.invalid, fields: { reply: t.reviewFail.reply } };
  const [r] = await db.update(R).set({ reply: p.data.reply }).where(and(eq(R.id, p.data.reviewId), eq(R.sellerId, u.id), isNull(R.reply))).returning();
  if (!r) return { error: t.reviewFail.replied };
  await notify(r.authorId, "review", { reviewId: r.id, reply: 1 }, `/cuenta/mensajes/${r.conversationId}`);
  revalidatePath("/", "layout");
  return { ok: true };
}
/** Owner's opinion about a model, published after moderation. Form fields as in the schema: make, model, year, rating, comfort, reliability, costs, title, pros, cons, body. */
export async function createModelReview(_: ActionState, form: FormData): Promise<ActionState> {
  const { u, c, t, stop } = await begin("model-review", 10);
  if (stop || !u) return { error: stop! };
  const f = t.reviewFail, say: Record<string, string> = { make: f.model, model: f.model, year: f.year, title: f.title, pros: f.text, cons: f.text, body: f.long };
  const p = z.object({
    make: z.string(), model: z.string(), year: z.coerce.number().int().min(1950).max(new Date().getFullYear() + 1), rating: score, comfort: score, reliability: score, costs: score,
    title: z.string().trim().min(5).max(100), pros: z.string().trim().min(10).max(1000), cons: z.string().trim().min(10).max(1000), body: z.string().trim().max(4000).default(""),
  }).safeParse(obj(form));
  if (!p.success) return { error: c.invalid, fields: Object.fromEntries(p.error.issues.map((i) => [String(i.path[0]), say[String(i.path[0])] ?? f.rating])) };
  const { make, model, year } = p.data, R = schema.modelReviews;
  if (!CATEGORIES.some((k) => findModel(k, make, model))) return { error: c.invalid, fields: { model: f.model } };
  const [dup] = await db.select({ id: R.id }).from(R).where(and(eq(R.authorId, u.id), eq(R.make, make), eq(R.model, model), eq(R.year, year))).limit(1);
  if (dup) return { error: f.dup };
  const [r] = await db.insert(R).values({ ...p.data, authorId: u.id, status: "pending" }).returning({ id: R.id });
  return { ok: true, data: { id: r.id } };
}
