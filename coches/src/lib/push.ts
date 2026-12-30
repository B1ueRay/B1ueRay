import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { isLocale } from "@/i18n";
import { BRAND } from "./brand";
import { noticeText } from "./notice-text";
/** Push to the phone app through Expo's service, which hands it to Apple and Google. The text never includes what a person wrote. */
const T = schema.pushTokens, URL_ = process.env.EXPO_PUSH_URL || "https://exp.host/--/api/v2/push/send";
const valid = (t: string) => /^Expo(nent)?PushToken\[[\w-]{10,60}\]$/.test(t);
export async function rememberPhone(userId: string, token: string) {
  if (!valid(token)) return { error: "token" };
  await db.insert(T).values({ token, userId }).onConflictDoUpdate({ target: T.token, set: { userId, createdAt: new Date() } });
  return { ok: true };
}
export async function forgetPhone(userId: string, token: string) {
  await db.delete(T).where(and(eq(T.token, token), eq(T.userId, userId)));
  return { ok: true };
}
export async function push(userId: string, kind: string, data: Record<string, string | number>, href?: string) {
  const to = (await db.select({ t: T.token }).from(T).where(eq(T.userId, userId)).limit(20)).map((r) => r.t);
  if (!to.length) return;
  const u = await db.query.user.findFirst({ where: eq(schema.user.id, userId), columns: { locale: true, blockedAt: true } });
  if (!u || u.blockedAt) return;
  const body = noticeText(isLocale(u.locale) ? u.locale : "es", kind, data);
  const r = await fetch(URL_, {
    method: "POST", signal: AbortSignal.timeout(8000),
    headers: { "content-type": "application/json", ...(process.env.EXPO_ACCESS_TOKEN ? { authorization: `Bearer ${process.env.EXPO_ACCESS_TOKEN}` } : {}) },
    body: JSON.stringify(to.map((t) => ({ to: t, title: BRAND.name, body, sound: "default", channelId: "default", data: { href: href ?? "" } }))),
  });
  if (!r.ok) throw new Error(`Push service answered ${r.status}`);
  const tickets = ((await r.json()) as { data?: { status: string; details?: { error?: string } }[] }).data ?? [];
  const gone = to.filter((_, i) => tickets[i]?.details?.error === "DeviceNotRegistered");
  if (gone.length) await db.delete(T).where(inArray(T.token, gone));
}
