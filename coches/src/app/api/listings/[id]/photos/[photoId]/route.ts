import { and, eq, ne } from "drizzle-orm";
import { z } from "zod";
import { schema } from "@/db";
import { removeImage } from "@/lib/images";
import { afterPhotoChange, dropFiles, withListing } from "@/lib/listing-core";
import { enter, fail, hideArea, toId } from "../../../_lib";

type Ctx = { params: Promise<{ id: string; photoId: string }> };
const P = schema.photos, L = schema.listings;

export async function DELETE(req: Request, ctx: Ctx) {
  const p = await ctx.params, g = await enter(req, p.id, "photo-edit", 1000), photoId = toId(p.photoId);
  if (g instanceof Response) return g;
  if (!photoId) return fail("notFound", 404);
  const out = await withListing(g.userId, g.id, async (tx, l) => {
    const status = afterPhotoChange(l);
    if (status === "pending" && !(await tx.select({ id: P.id }).from(P).where(and(eq(P.listingId, g.id), ne(P.id, photoId))).limit(1)).length) return "last" as const;
    const [gone] = await tx.delete(P).where(and(eq(P.id, photoId), eq(P.listingId, g.id))).returning({ key: P.key });
    if (!gone) return null;
    await tx.update(L).set({ status, updatedAt: new Date() }).where(eq(L.id, g.id));
    return { key: gone.key, status };
  });
  if (!out) return fail("notFound", 404);
  if (out === "last") return fail("last", 409);
  await dropFiles([out]);
  return Response.json({ status: out.status });
}

const unit = z.number().min(0).max(1);
const Area = z.object({ x: unit, y: unit, w: unit.min(0.005), h: unit.min(0.005) });
/** Hides a region (the number plate). The result has a new key and the original file is deleted. */
export async function POST(req: Request, ctx: Ctx) {
  const p = await ctx.params, g = await enter(req, p.id, "photo-hide", 200), photoId = toId(p.photoId);
  if (g instanceof Response) return g;
  const area = Area.safeParse(await req.json().catch(() => null));
  if (!photoId) return fail("notFound", 404);
  if (!area.success) return fail("invalid", 400);
  const old = await withListing(g.userId, g.id, async (tx) => (await tx.select().from(P).where(and(eq(P.id, photoId), eq(P.listingId, g.id))))[0] ?? null);
  if (!old) return fail("notFound", 404);
  let img;
  try { img = await hideArea(old.key, area.data); } catch { return fail("failed", 500); }
  // The key must still be the one we read: two edits at once would otherwise bring the plate back
  const photo = await withListing(g.userId, g.id, async (tx) => (await tx.update(P).set(img).where(and(eq(P.id, photoId), eq(P.listingId, g.id), eq(P.key, old.key))).returning())[0] ?? null);
  if (!photo) { await removeImage(img.key); return fail("invalid", 409); }
  await dropFiles([old]);
  return Response.json({ photo });
}
