import { and, eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
export async function GET(_: Request, ctx: { params: Promise<{ id: string }> }) {
  const id = Number((await ctx.params).id), a = schema.adCampaigns;
  const [ad] = Number.isSafeInteger(id) && id > 0 && id < 2 ** 31 ? await db.update(a).set({ clicks: sql`${a.clicks} + 1` }).where(and(eq(a.id, id), eq(a.status, "active"))).returning({ url: a.url }) : [];
  if (!ad || !/^https:\/\//.test(ad.url)) return new Response("Not found", { status: 404 });
  return new Response(null, { status: 302, headers: { location: ad.url, "cache-control": "no-store", "x-robots-tag": "noindex" } });
}
