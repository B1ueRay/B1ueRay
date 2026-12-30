import { eq } from "drizzle-orm";
import { schema } from "@/db";
import { withListing } from "@/lib/listing-core";
import { deleteFile, putFile } from "@/lib/storage";
import { enter, fail, newKey, readUpload } from "../../_lib";

const MAX_PDF = 5 * 1024 * 1024;
/** DGT report for staff review. Stored under r/, which /media never serves. */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const g = await enter(req, (await ctx.params).id, "report", 20);
  if (g instanceof Response) return g;
  if ((await withListing(g.userId, g.id, async () => true)) === null) return fail("notFound", 404);
  const file = await readUpload(req, MAX_PDF);
  if (typeof file === "string" || file.subarray(0, 5).toString("latin1") !== "%PDF-") return fail("pdf", 415);
  const key = newKey("r", "pdf"), L = schema.listings;
  await putFile(key, file, "application/pdf");
  const old = await withListing(g.userId, g.id, async (tx, l) => {
    await tx.update(L).set({ reportKey: key, reportStatus: "pending", reportDate: null, updatedAt: new Date() }).where(eq(L.id, g.id));
    return { key: l.reportKey };
  });
  if (!old) { await deleteFile(key); return fail("notFound", 404); }
  if (old.key) await deleteFile(old.key).catch(() => {});
  return Response.json({ status: "pending" }, { status: 201 });
}
