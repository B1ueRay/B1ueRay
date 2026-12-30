import { createHash, timingSafeEqual } from "node:crypto";
import { runJobs } from "@/lib/jobs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;
const hash = (s: string) => createHash("sha256").update(s).digest();
/** Call it every 10 to 60 minutes: curl -X POST -H "Authorization: Bearer $CRON_SECRET" …/api/cron */
export async function POST(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return new Response("Not found", { status: 404 });
  if (!timingSafeEqual(hash(req.headers.get("authorization") ?? ""), hash(`Bearer ${secret}`))) return new Response("Unauthorized", { status: 401 });
  const r = await runJobs();
  return Response.json(r, { status: r.ok ? 200 : 500 });
}
