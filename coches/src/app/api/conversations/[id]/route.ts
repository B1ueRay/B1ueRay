import { getConversation, markRead, thread } from "@/lib/chat-core";
import { currentUser } from "@/lib/session";
/** Polled by the open thread: new messages after ?after=, offer states and the block flag. Opening it counts as reading. */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const u = await currentUser(), h = { "cache-control": "no-store" };
  if (!u) return Response.json({ error: "login" }, { status: 401, headers: h });
  // Reading marks messages as read, so requests started by another site are refused
  if (req.headers.get("sec-fetch-site") === "cross-site") return Response.json({ error: "origin" }, { status: 403, headers: h });
  const raw = new URL(req.url).searchParams.get("after") ?? "0", c = await getConversation(u.id, Number((await ctx.params).id));
  if (!c || !/^\d{1,9}$/.test(raw)) return Response.json({ error: "notFound" }, { status: 404, headers: h });
  const data = await thread(u.id, c.id, Number(raw)), read = await markRead(u.id, c);
  return Response.json({ ...data, blocked: c.blockedBy === u.id ? "me" : c.blockedBy ? "other" : null, read }, { headers: h });
}
