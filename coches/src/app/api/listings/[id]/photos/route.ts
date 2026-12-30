import { and, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { schema } from "@/db";
import { MAX_UPLOAD, removeImage, saveImage } from "@/lib/images";
import { afterPhotoChange, photosOf, withListing } from "@/lib/listing-core";
import { MAX_PHOTOS } from "@/lib/listing-rules";
import { enter, fail, readUpload } from "../../_lib";

type Ctx = { params: Promise<{ id: string }> };
const P = schema.photos, L = schema.listings;

/** One photo per request, so each one has its own progress and its own error. */
export async function POST(req: Request, ctx: Ctx) {
  const g = await enter(req, (await ctx.params).id, "photo", 300);
  if (g instanceof Response) return g;
  // Cheap check before decoding the image; repeated under lock below
  const room = await withListing(g.userId, g.id, async (tx) => (await tx.select({ id: P.id }).from(P).where(eq(P.listingId, g.id))).length < MAX_PHOTOS);
  if (room === null) return fail("notFound", 404);
  if (!room) return fail("many", 409);
  const file = await readUpload(req, MAX_UPLOAD);
  if (typeof file === "string") return file === "tooBig" ? fail("tooBig", 413) : fail("type", 400);
  let img;
  try { img = await saveImage(file); } catch { return fail("type", 415); }
  const out = await withListing(g.userId, g.id, async (tx, l) => {
    const [{ n, last }] = await tx.select({ n: sql<number>`count(*)::int`, last: sql<number>`coalesce(max(${P.position}), -1)::int` }).from(P).where(eq(P.listingId, g.id));
    if (n >= MAX_PHOTOS) return "many" as const;
    const [photo] = await tx.insert(P).values({ listingId: g.id, ...img, position: last + 1 }).returning();
    const status = afterPhotoChange(l);
    await tx.update(L).set({ status, updatedAt: new Date() }).where(eq(L.id, g.id));
    return { photo, status };
  });
  if (!out || out === "many") { await removeImage(img.key); return out ? fail("many", 409) : fail("notFound", 404); }
  return Response.json(out, { status: 201 });
}

const Order = z.object({ order: z.array(z.number().int().positive()).min(1).max(MAX_PHOTOS) });
/** New order: the ids of all the photos of the ad. The first one is the cover. */
export async function PATCH(req: Request, ctx: Ctx) {
  const g = await enter(req, (await ctx.params).id, "photo-edit", 1000);
  if (g instanceof Response) return g;
  const body = Order.safeParse(await req.json().catch(() => null));
  if (!body.success) return fail("invalid", 400);
  const order = [...new Set(body.data.order)];
  const ok = await withListing(g.userId, g.id, async (tx) => {
    const have = await tx.select({ id: P.id }).from(P).where(eq(P.listingId, g.id));
    if (have.length !== order.length || !have.every((p) => order.includes(p.id))) return false;
    await tx.update(P).set({ position: sql`array_position(${sql.raw(`array[${order.join(",")}]::int[]`)}, ${P.id}) - 1` }).where(and(eq(P.listingId, g.id), inArray(P.id, order)));
    return true;
  });
  if (ok === null) return fail("notFound", 404);
  return ok ? Response.json({ photos: await photosOf(g.id) }) : fail("invalid", 409);
}
