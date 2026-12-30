import "server-only";
import { and, count, eq, isNotNull, min } from "drizzle-orm";
import { db, schema } from "@/db";
/** Work waiting for a person, per area. */
export async function pending() {
  const { listings: L, dealers: D, reports: P, decisions: R, modelReviews: M, adCampaigns: A, orders: O } = schema;
  const one = async (q: Promise<{ n: number; t: Date | null }[]>) => (await q)[0];
  const [listings, dgt, dealers, reports, appeals, reviews, ads, refunds] = await Promise.all([
    one(db.select({ n: count(), t: min(L.updatedAt) }).from(L).where(eq(L.status, "pending"))), one(db.select({ n: count(), t: min(L.updatedAt) }).from(L).where(and(eq(L.reportStatus, "pending"), isNotNull(L.reportKey)))),
    one(db.select({ n: count(), t: min(D.createdAt) }).from(D).where(eq(D.status, "pending"))), one(db.select({ n: count(), t: min(P.createdAt) }).from(P).where(eq(P.status, "open"))),
    one(db.select({ n: count(), t: min(R.appealAt) }).from(R).where(eq(R.appealStatus, "open"))), one(db.select({ n: count(), t: min(M.createdAt) }).from(M).where(eq(M.status, "pending"))),
    one(db.select({ n: count(), t: min(A.createdAt) }).from(A).where(eq(A.status, "pending"))), one(db.select({ n: count(), t: min(O.paidAt) }).from(O).where(and(eq(O.status, "paid"), isNotNull(O.refundCents)))),
  ]);
  return { listings, dgt, dealers, reports, appeals, reviews, ads, refunds };
}
