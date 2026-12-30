import "server-only";
import { and, eq, gt, isNull, lt, or, sql } from "drizzle-orm";
import { db, schema } from "@/db";
/** Contextual only: placement + province/make being viewed. No user data involved. Counts one impression. */
export async function pickAd(placement: "home" | "results" | "listing", ctx: { province?: string; make?: string } = {}) {
  const a = schema.adCampaigns;
  const [ad] = await db.select().from(a).where(and(
    eq(a.status, "active"), eq(a.placement, placement), lt(a.impressions, a.impressionsBought), or(isNull(a.endsAt), gt(a.endsAt, new Date())), or(isNull(a.startsAt), lt(a.startsAt, new Date())),
    ctx.province ? or(isNull(a.province), eq(a.province, ctx.province)) : isNull(a.province), ctx.make ? or(isNull(a.make), eq(a.make, ctx.make)) : isNull(a.make),
  )).orderBy(sql`random()`).limit(1);
  if (ad) await db.update(a).set({ impressions: sql`${a.impressions} + 1` }).where(eq(a.id, ad.id));
  return ad ?? null;
}
