import { getFile } from "@/lib/storage";
/** Only public folders: listing photos, logos, ads. DGT reports ("r/") are served by staff-only routes. */
export async function GET(_: Request, ctx: { params: Promise<{ key: string[] }> }) {
  const key = (await ctx.params).key.join("/");
  if (!/^(p|logo|ad)\/[A-Za-z0-9_-]+\.webp$/.test(key)) return new Response("Not found", { status: 404 });
  const f = await getFile(key);
  if (!f) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(f), { headers: { "content-type": "image/webp", "cache-control": "public, max-age=31536000, immutable" } });
}
