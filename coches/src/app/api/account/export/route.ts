import { exportUser } from "@/lib/account-core";
import { rateLimit } from "@/lib/rate-limit";
import { currentUser } from "@/lib/session";
export async function GET() {
  const u = await currentUser();
  if (!u) return Response.json({ error: "login" }, { status: 401 });
  if (!(await rateLimit(`export:${u.id}`, 10, 3600))) return Response.json({ error: "tooMany" }, { status: 429 });
  return new Response(JSON.stringify(await exportUser(u.id), null, 2), { headers: { "content-type": "application/json; charset=utf-8", "content-disposition": `attachment; filename="datos-${new Date().toISOString().slice(0, 10)}.json"`, "cache-control": "no-store" } });
}
