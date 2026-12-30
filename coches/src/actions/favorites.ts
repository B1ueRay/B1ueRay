"use server";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { currentUser } from "@/lib/session";
import { isLive } from "@/lib/listings";
export async function toggleFavorite(listingId: number): Promise<{ on?: boolean; login?: boolean }> {
  const u = await currentUser();
  if (!u) return { login: true };
  if (!Number.isSafeInteger(listingId)) return { on: false };
  const f = schema.favorites, w = and(eq(f.userId, u.id), eq(f.listingId, listingId));
  const gone = await db.delete(f).where(w).returning();
  if (gone.length) return { on: false };
  const l = await db.query.listings.findFirst({ where: eq(schema.listings.id, listingId) });
  if (!l || !isLive(l)) return { on: false };
  await db.insert(f).values({ userId: u.id, listingId, priceWhenSaved: l.price }).onConflictDoNothing();
  return { on: true };
}
