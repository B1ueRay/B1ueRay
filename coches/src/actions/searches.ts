"use server";
import { and, eq, ne, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import type { ActionState } from "@/components/ui";
import { db, schema } from "@/db";
import { account } from "@/i18n/account";
import { common } from "@/i18n/common";
import { isLocale } from "@/i18n";
import { getLocale } from "@/i18n/server";
import { rateLimit } from "@/lib/rate-limit";
import { filtersToPath, pathToFilters } from "@/lib/search";
import { currentUser } from "@/lib/session";

const S = schema.savedSearches, MAX = 50;
const own = (userId: string, id: number) => and(eq(S.id, Number.isSafeInteger(id) ? id : 0), eq(S.userId, userId));

/** Saves a search page. Email alerts are off unless the person ticked the box (`alerts` = true). */
export async function saveSearch(path: string, name: string, alerts = false): Promise<ActionState> {
  const [u, l] = await Promise.all([currentUser(), getLocale()]), c = common[l], t = account[l].searches;
  if (!u) return { error: c.loginNeeded };
  if (!(await rateLimit(`search:${u.id}`, 60, 3600))) return { error: c.tooMany };
  if (typeof path !== "string" || path.length > 600 || typeof name !== "string") return { error: t.bad };
  const seg = path.split("/")[1], f = pathToFilters(isLocale(seg) ? path.slice(3) : path);
  if (!f) return { error: t.bad };
  const canonical = filtersToPath({ ...f, page: 1 }), title = name.replace(/\s+/g, " ").trim().slice(0, 80) || canonical.slice(1, 81);
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(S).where(and(eq(S.userId, u.id), ne(S.path, canonical)));
  if (n >= MAX) return { error: t.full(MAX) };
  const [r] = await db.insert(S).values({ userId: u.id, path: canonical, name: title, alerts: alerts === true }).onConflictDoUpdate({ target: [S.userId, S.path], set: { name: title, alerts: alerts === true, lastCheckedAt: new Date() } }).returning({ id: S.id });
  revalidatePath("/cuenta/busquedas");
  return { ok: true, data: { id: r.id } };
}
export async function setSearchAlerts(id: number, on: boolean): Promise<ActionState> {
  const u = await currentUser();
  if (!u) return { error: common[await getLocale()].loginNeeded };
  // Start from now: turning it on must not send everything published while it was off
  await db.update(S).set({ alerts: on === true, ...(on === true ? { lastCheckedAt: new Date() } : {}) }).where(own(u.id, id));
  revalidatePath("/cuenta/busquedas");
  return { ok: true };
}
export async function deleteSearch(id: number): Promise<ActionState> {
  const u = await currentUser();
  if (!u) return { error: common[await getLocale()].loginNeeded };
  await db.delete(S).where(own(u.id, id));
  revalidatePath("/cuenta/busquedas");
  return { ok: true };
}
