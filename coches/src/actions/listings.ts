"use server";
import { and, eq, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import type { ActionState } from "@/components/ui";
import { CATEGORIES } from "@/data/catalog";
import { db, schema } from "@/db";
import { common } from "@/i18n/common";
import { publish } from "@/i18n/publish";
import { getLocale, lp } from "@/i18n/server";
import * as core from "@/lib/listing-core";
import { parsePatch, type Errors } from "@/lib/listing-rules";
import { estimate } from "@/lib/listings";
import { rateLimit } from "@/lib/rate-limit";
import { currentUser } from "@/lib/session";

const idOk = (id: unknown): id is number => Number.isSafeInteger(id) && (id as number) > 0 && (id as number) < 2 ** 31;
async function texts() { const l = await getLocale(); return { c: common[l], t: publish[l] }; }
const fieldTexts = (t: Awaited<ReturnType<typeof texts>>["t"], e: Errors) => Object.fromEntries(Object.entries(e).map(([k, v]) => [k, t.err[v]]));
async function reply(r: core.Result): Promise<ActionState> {
  if (r.ok) { revalidatePath("/", "layout"); return { ok: true, data: { status: r.status } }; }
  const { t } = await texts();
  return { error: r.code === "quota" ? t.fail.quota(r.limit ?? 0) : t.fail[r.code], fields: r.errors && fieldTexts(t, r.errors) };
}
/** Session, id and rate limit, the same for every listing action. */
async function guard(id: unknown, key: string, max: number, seconds = 3600): Promise<{ userId: string; id: number } | { stop: ActionState }> {
  const [u, { c, t }] = await Promise.all([currentUser(), texts()]);
  if (!u) return { stop: { error: c.loginNeeded } };
  if (!idOk(id)) return { stop: { error: t.fail.notFound } };
  if (!(await rateLimit(`${key}:${u.id}`, max, seconds))) return { stop: { error: c.tooMany } };
  return { userId: u.id, id };
}

/** Form action: creates the draft and opens the editor. */
export async function startListing(_: ActionState, form: FormData): Promise<ActionState> {
  const u = await currentUser(), { c, t } = await texts();
  if (!u) redirect(await lp("/entrar?volver=/publicar"));
  const cat = z.enum(CATEGORIES).safeParse(form.get("category"));
  if (!cat.success) return { error: t.err.choice };
  if (!(await rateLimit(`draft:${u.id}`, 40, 3600))) return { error: c.tooMany };
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(schema.listings).where(and(eq(schema.listings.sellerId, u.id), eq(schema.listings.status, "draft")));
  if (n >= 50) return { error: t.fail.drafts };
  redirect(await lp(`/publicar/${await core.createDraft(u.id, cat.data)}`));
}
/** Saves the fields sent. Valid fields of a draft are kept even when others fail. */
export async function saveListing(id: number, input: Record<string, unknown>): Promise<ActionState> {
  const g = await guard(id, "save", 1500);
  if ("stop" in g) return g.stop;
  const { patch, errors } = parsePatch(input), bad = Object.keys(errors).length > 0, { t } = await texts();
  const l = await db.query.listings.findFirst({ where: core.mine(g.userId, g.id), columns: { status: true } });
  const loose = l?.status === "draft" || l?.status === "rejected";
  if (bad && !loose) return { error: t.fail.invalid, fields: fieldTexts(t, errors) };
  const r = await core.saveListing(g.userId, g.id, patch);
  if (!r.ok) return reply(r);
  if (!loose) revalidatePath("/", "layout");
  return { ok: true, data: { status: r.status }, fields: bad ? fieldTexts(t, errors) : undefined };
}
export async function submitListing(id: number): Promise<ActionState> {
  const g = await guard(id, "submit", 60);
  return "stop" in g ? g.stop : reply(await core.submitListing(g.userId, g.id));
}
export async function moveListing(id: number, move: core.Move): Promise<ActionState> {
  const g = await guard(id, "move", 300);
  if ("stop" in g) return g.stop;
  const m = z.enum(["pause", "resume", "sold", "renew", "withdraw"]).safeParse(move);
  return m.success ? reply(await core.moveListing(g.userId, g.id, m.data)) : { error: (await texts()).t.fail.state };
}
export async function deleteListing(id: number): Promise<ActionState> {
  const g = await guard(id, "move", 300);
  return "stop" in g ? g.stop : reply(await core.deleteListing(g.userId, g.id));
}
const Car = z.object({ category: z.enum(CATEGORIES), make: z.string().min(1).max(60), model: z.string().min(1).max(60), year: z.number().int().min(1900).max(2100), km: z.number().int().min(0).max(2_000_000), fuel: z.string().max(20).optional(), excludeId: z.number().int().optional() });
/** Live market reference for the price step. Null when the sample is too small or the model is free text. */
export async function marketFor(car: z.infer<typeof Car>): Promise<{ price: number; low: number; high: number; sample: number } | null> {
  const u = await currentUser(), p = Car.safeParse(car);
  if (!u || !p.success || p.data.model === "otro" || !(await rateLimit(`market:${u.id}`, 400, 3600))) return null;
  return estimate(p.data);
}
