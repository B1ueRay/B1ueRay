"use server";
import { and, eq, ne } from "drizzle-orm";
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import type { ActionState } from "@/components/ui";
import { db, schema } from "@/db";
import { isLocale } from "@/i18n";
import { adminDict } from "@/i18n/admin";
import { common } from "@/i18n/common";
import type { Ground } from "@/i18n/reports";
import { getLocale, lp } from "@/i18n/server";
import * as mod from "@/lib/moderation";
import { audit } from "@/lib/notify";
import { refundOrder, settleRefund } from "@/lib/payments";
import { requireStaff } from "@/lib/session";
import { slugify } from "@/lib/slug";

/** Every action re-reads the actor's role from the database through requireStaff (404 for anyone else). */
const intId = z.coerce.number().int().positive().max(2147483647);
const num = (fd: FormData, k = "id") => { const r = intId.safeParse(fd.get(k)); return r.success ? r.data : 0; };
const str = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();
async function result(o: mod.Outcome): Promise<ActionState> {
  const l = await getLocale(), t = adminDict[l];
  refresh();
  return o === "ok" ? { ok: true } : { error: { gone: t.ls.gone, rank: t.dec.rank, self: t.dec.self, other: t.dec.other }[o] };
}
/** Ground and facts are compulsory for anything that restricts someone (DSA art. 17). */
async function reasons(fd: FormData): Promise<{ ground: Ground; facts: string } | { fields: Record<string, string> }> {
  const t = adminDict[await getLocale()].dec, ground = str(fd, "ground"), facts = str(fd, "facts"), fields: Record<string, string> = {};
  if (!mod.isGround(ground)) fields.ground = t.errGround;
  if (facts.length < 15 || facts.length > 3000) fields.facts = t.err;
  return Object.keys(fields).length ? { fields } : { ground: ground as Ground, facts };
}

export async function approveListing(_: ActionState, fd: FormData) { const a = await requireStaff(); return result(await mod.approveListing(a, num(fd))); }
/** One door for restricting listings, dealers, campaigns, reviews and accounts. */
export async function restrict(_: ActionState, fd: FormData): Promise<ActionState> {
  const a = await requireStaff(), r = await reasons(fd);
  if ("fields" in r) return r;
  return result(await mod.restrictTarget(a, str(fd, "type"), str(fd, "id"), r.ground, r.facts));
}
export async function reviewDgt(_: ActionState, fd: FormData): Promise<ActionState> {
  const a = await requireStaff(), ok = str(fd, "verdict") !== "rejected", date = str(fd, "date");
  if (ok && (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date)) || Date.parse(date) > Date.now() || Date.parse(date) < Date.now() - 366 * 864e5)) return { fields: { date: adminDict[await getLocale()].dgt.errDate } };
  return result(await mod.reviewReport(a, num(fd), ok ? "verified" : "rejected", ok ? date : null));
}
export async function verifyDealer(_: ActionState, fd: FormData) { const a = await requireStaff(); return result(await mod.verifyDealer(a, num(fd))); }
export async function approveAd(_: ActionState, fd: FormData) { const a = await requireStaff(); return result(await mod.approveAd(a, num(fd))); }
export async function approveReview(_: ActionState, fd: FormData) { const a = await requireStaff(); return result(await mod.approveModelReview(a, num(fd))); }
export async function resolveReport(_: ActionState, fd: FormData): Promise<ActionState> {
  const a = await requireStaff(), t = adminDict[await getLocale()].dec, act = str(fd, "outcome") === "act", answer = str(fd, "answer"), fields: Record<string, string> = {};
  if (answer.length < 15 || answer.length > 3000) fields.answer = t.err;
  const r = act ? await reasons(fd) : null;
  if (r && "fields" in r) Object.assign(fields, r.fields);
  if (Object.keys(fields).length) return { fields };
  return result(await mod.resolveReport(a, num(fd), { restrict: act, answer, ...(r && !("fields" in r) ? r : {}) }));
}
export async function resolveAppeal(_: ActionState, fd: FormData): Promise<ActionState> {
  const a = await requireStaff(), answer = str(fd, "answer");
  if (answer.length < 15 || answer.length > 3000) return { fields: { answer: adminDict[await getLocale()].dec.err } };
  return result(await mod.resolveAppeal(a, num(fd), str(fd, "outcome") === "reverse", answer));
}
export async function unblockUser(_: ActionState, fd: FormData) { const a = await requireStaff(); return result(await mod.unblockUser(a, str(fd, "id"))); }
export async function setRole(_: ActionState, fd: FormData): Promise<ActionState> {
  const a = await requireStaff("admin"), role = z.enum(["user", "moderator", "admin"]).safeParse(fd.get("role"));
  return role.success ? result(await mod.setRole(a, str(fd, "id"), role.data)) : { error: common[await getLocale()].error };
}
export async function refund(_: ActionState, fd: FormData): Promise<ActionState> {
  const a = await requireStaff("admin"), t = adminDict[await getLocale()], reason = str(fd, "reason");
  if (reason.length < 5 || reason.length > 500) return { fields: { reason: t.dec.err } };
  const r = await refundOrder(a.id, num(fd), reason);
  refresh();
  return !r.ok ? { error: t.ls.gone } : r.settled ? { ok: true } : { error: t.or.pending };
}
export async function retryRefund(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireStaff("admin");
  const ok = await settleRefund(num(fd));
  refresh();
  return ok ? { ok: true } : { error: adminDict[await getLocale()].or.pending };
}

const Article = z.object({ title: z.string().min(3).max(160), slug: z.string().max(120).regex(/^[a-z0-9-]*$/), locale: z.string().refine(isLocale), topic: z.enum(["comprar", "vender", "tramites", "problemas"]), excerpt: z.string().min(10).max(400), body: z.string().min(20).max(60_000) });
export async function saveArticle(_: ActionState, fd: FormData): Promise<ActionState> {
  const a = await requireStaff(), l = await getLocale(), G = schema.articles, id = num(fd);
  const p = Article.safeParse(Object.fromEntries(Object.keys(Article.shape).map((k) => [k, str(fd, k)])));
  if (!p.success) return { fields: Object.fromEntries(p.error.issues.map((i) => [String(i.path[0]), common[l].invalid])) };
  const v = { ...p.data, slug: p.data.slug || slugify(p.data.title).slice(0, 120), updatedAt: new Date() };
  if ((await db.select({ id: G.id }).from(G).where(and(eq(G.slug, v.slug), ne(G.id, id)))).length) return { fields: { slug: adminDict[l].ar.errSlug } };
  const [r] = id ? await db.update(G).set(v).where(eq(G.id, id)).returning({ id: G.id }) : await db.insert(G).values(v).onConflictDoNothing().returning({ id: G.id });
  if (!r) return { fields: { slug: adminDict[l].ar.errSlug } };
  await audit(a.id, id ? "article.saved" : "article.created", `article:${r.id}`);
  if (!id) redirect(await lp(`/admin/articulos/${r.id}`));
  refresh();
  return { ok: true };
}
export async function publishArticle(_: ActionState, fd: FormData): Promise<ActionState> {
  const a = await requireStaff(), on = str(fd, "to") === "on", id = num(fd);
  const [r] = await db.update(schema.articles).set({ publishedAt: on ? new Date() : null }).where(eq(schema.articles.id, id)).returning({ id: schema.articles.id });
  if (r) await audit(a.id, on ? "article.published" : "article.unpublished", `article:${id}`);
  return result(r ? "ok" : "gone");
}
export async function deleteArticle(_: ActionState, fd: FormData): Promise<ActionState> {
  const a = await requireStaff("admin"), [r] = await db.delete(schema.articles).where(eq(schema.articles.id, num(fd))).returning({ id: schema.articles.id, slug: schema.articles.slug });
  if (r) await audit(a.id, "article.deleted", `article:${r.id}`, { slug: r.slug });
  redirect(await lp("/admin/articulos"));
}
