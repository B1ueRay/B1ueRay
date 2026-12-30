import "server-only";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { currentUser } from "./session";
/** Ids of the current user's favourites, for card hearts */
export async function favSet(): Promise<Set<number>> {
  const u = await currentUser();
  if (!u) return new Set();
  return new Set((await db.select({ id: schema.favorites.listingId }).from(schema.favorites).where(eq(schema.favorites.userId, u.id))).map((r) => r.id));
}
