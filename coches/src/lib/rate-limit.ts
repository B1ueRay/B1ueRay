import "server-only";
import { sql } from "drizzle-orm";
import { headers } from "next/headers";
import { db, schema } from "@/db";
/** Fixed window in Postgres, atomic across instances. Returns true when allowed. */
export async function rateLimit(key: string, max: number, seconds: number): Promise<boolean> {
  if (process.env.E2E === "true") return true;
  const r = schema.rateLimits;
  const reset = new Date(Date.now() + seconds * 1000);
  const [row] = await db.insert(r).values({ key, count: 1, resetAt: reset }).onConflictDoUpdate({
    target: r.key,
    set: { count: sql`case when ${r.resetAt} < now() then 1 else ${r.count} + 1 end`, resetAt: sql`case when ${r.resetAt} < now() then excluded.reset_at else ${r.resetAt} end` },
  }).returning({ count: r.count });
  return row.count <= max;
}
/** Set TRUST_PROXY=true only behind a proxy that overwrites x-forwarded-for. */
export async function clientIp() {
  if (process.env.TRUST_PROXY !== "true") return "direct";
  return (await headers()).get("x-forwarded-for")?.split(",")[0].trim() || "unknown";
}
