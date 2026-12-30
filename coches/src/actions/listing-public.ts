"use server";
import { and, eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { currentUser } from "@/lib/session";
import { isLive } from "@/lib/listings";
import { clientIp, rateLimit } from "@/lib/rate-limit";
const day = () => new Date().toISOString().slice(0, 10);
async function bump(id: number, field: "views" | "phoneViews") {
  const L = schema.listings, S = schema.listingStats;
  await db.update(L).set({ [field]: sql`${L[field]} + 1` }).where(eq(L.id, id));
  await db.insert(S).values({ listingId: id, day: day(), [field]: 1 }).onConflictDoUpdate({ target: [S.listingId, S.day], set: { [field]: sql`${S[field]} + 1` } });
}
async function live(id: number) {
  if (!Number.isSafeInteger(id) || id < 1 || id > 2147483647) return null;
  const l = await db.query.listings.findFirst({ where: and(eq(schema.listings.id, id)) });
  return l && isLive(l) ? l : null;
}
/** Called from the browser, so crawlers without JS are not counted. */
export async function countView(id: number) {
  const [l, u] = await Promise.all([live(id), currentUser()]);
  if (!l || l.sellerId === u?.id || !(await rateLimit(`view:${id}:${u?.id ?? (await clientIp())}`, 30, 3600))) return;
  await bump(id, "views");
}
export async function revealPhone(id: number): Promise<{ phone?: string; error?: "limit" | "none" }> {
  const [l, u] = await Promise.all([live(id), currentUser()]);
  if (!l || !l.showPhone || !l.phone) return { error: "none" };
  if (!(await rateLimit(`phone:${u?.id ?? (await clientIp())}`, u ? 40 : 200, 3600))) return { error: "limit" };
  if (l.sellerId !== u?.id) await bump(id, "phoneViews");
  return { phone: l.phone };
}
