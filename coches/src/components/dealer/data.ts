import "server-only";
import { and, count, eq, gt, inArray, isNull, sql } from "drizzle-orm";
import { db, schema } from "@/db";
/** Average and number of visible reviews, and live ads, per seller. */
export async function sellerFacts(ids: string[]) {
  const R = schema.sellerReviews, L = schema.listings, out = new Map<string, { avg: number; reviews: number; stock: number }>();
  if (!ids.length) return out;
  const [rev, st] = await Promise.all([
    db.select({ id: R.sellerId, avg: sql<number>`avg(${R.rating})::float`, n: count() }).from(R).where(and(inArray(R.sellerId, ids), isNull(R.hiddenAt))).groupBy(R.sellerId),
    db.select({ id: L.sellerId, n: count() }).from(L).where(and(inArray(L.sellerId, ids), eq(L.status, "active"), gt(L.expiresAt, new Date()))).groupBy(L.sellerId),
  ]);
  for (const id of ids) { const r = rev.find((x) => x.id === id); out.set(id, { avg: r?.avg ?? 0, reviews: r?.n ?? 0, stock: st.find((x) => x.id === id)?.n ?? 0 }); }
  return out;
}
