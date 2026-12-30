import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { audit } from "@/lib/notify";
import { requireStaff } from "@/lib/session";
import { getFile } from "@/lib/storage";
export const dynamic = "force-dynamic";
/** DGT reports hold personal data: staff only, every view is logged. */
export async function GET(_: Request, ctx: { params: Promise<{ id: string }> }) {
  const u = await requireStaff(), id = Number((await ctx.params).id);
  const l = Number.isSafeInteger(id) && id > 0 && id < 2 ** 31 ? await db.query.listings.findFirst({ where: eq(schema.listings.id, id), columns: { reportKey: true } }) : null;
  const f = l?.reportKey ? await getFile(l.reportKey) : null;
  if (!f) return new Response("Not found", { status: 404 });
  await audit(u.id, "dgt.viewed", `listing:${id}`);
  return new Response(new Uint8Array(f), { headers: { "content-type": "application/pdf", "content-disposition": `inline; filename="informe-${id}.pdf"`, "cache-control": "private, no-store", "x-content-type-options": "nosniff" } });
}
