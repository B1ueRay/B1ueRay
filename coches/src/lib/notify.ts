import "server-only";
import { db, schema } from "@/db";
import { push } from "./push";
export type NotificationKind = "message" | "offer" | "price_drop" | "search_match" | "listing_status" | "review" | "payment" | "system";
export async function notify(userId: string, kind: NotificationKind, data: Record<string, string | number>, href?: string) {
  await db.insert(schema.notifications).values({ userId, kind, data, href });
  // Not awaited: a slow push service must not hold up the action that caused the notice
  push(userId, kind, data, href).catch((e) => console.error("push failed", e instanceof Error ? e.message : e));
}
export async function audit(actorId: string | null, action: string, target: string, data: Record<string, unknown> = {}) {
  await db.insert(schema.auditLog).values({ actorId, action, target, data });
}
