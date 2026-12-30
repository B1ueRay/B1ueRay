"use server";
import { and, eq, inArray, isNull, ne } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import type { ActionState } from "@/components/ui";
import { isProvince } from "@/data/provinces";
import { db, schema } from "@/db";
import { isLocale } from "@/i18n";
import { account } from "@/i18n/account";
import { common } from "@/i18n/common";
import { getLocale, lp } from "@/i18n/server";
import { eraseUser } from "@/lib/account-core";
import { auth } from "@/lib/auth";
import { parsePhone } from "@/lib/listing-rules";
import { rateLimit } from "@/lib/rate-limit";
import { currentUser } from "@/lib/session";

async function begin(key: string, max: number, seconds: number) {
  const [u, l] = await Promise.all([currentUser(), getLocale()]), c = common[l];
  return { u, c, t: account[l].profile, stop: !u ? c.loginNeeded : !(await rateLimit(`${key}:${u.id}`, max, seconds)) ? c.tooMany : null };
}
const text = (f: FormData, k: string) => { const v = f.get(k); return typeof v === "string" ? v : ""; };

export async function saveProfile(_: ActionState, form: FormData): Promise<ActionState> {
  const { u, c, t, stop } = await begin("profile", 60, 3600);
  if (stop || !u) return { error: stop! };
  const fields: Record<string, string> = {}, name = text(form, "name").replace(/\s+/g, " ").trim(), province = text(form, "province"), locale = text(form, "locale");
  if (name.length < 2 || name.length > 60) fields.name = t.err.name;
  if (province && !isProvince(province)) fields.province = t.err.choice;
  if (!isLocale(locale)) fields.locale = t.err.choice;
  let phone: string | null = null;
  try { phone = parsePhone(text(form, "phone")); } catch { fields.phone = t.err.phone; }
  if (Object.keys(fields).length) return { error: c.invalid, fields };
  await db.update(schema.user).set({ name, phone, province: province || null, locale, emailMessages: form.has("emailMessages"), emailAlerts: form.has("emailAlerts"), marketingOptIn: form.has("marketingOptIn"), updatedAt: new Date() }).where(eq(schema.user.id, u.id));
  revalidatePath("/", "layout");
  return { ok: true, data: { locale } };
}
export async function changePassword(_: ActionState, form: FormData): Promise<ActionState> {
  const { u, c, t, stop } = await begin("password", 8, 900);
  if (stop || !u) return { error: stop! };
  const next = text(form, "next");
  if (next.length < 10 || next.length > 128) return { error: c.invalid, fields: { next: t.err.next } };
  const h = await headers(), here = await auth.api.getSession({ headers: h });
  // Other sessions are closed below: revokeOtherSessions would also replace this one, and the page rendered with this response would see no session
  try { await auth.api.changePassword({ body: { currentPassword: text(form, "current"), newPassword: next }, headers: h }); }
  catch { return { error: c.invalid, fields: { current: t.err.current } }; }
  await db.delete(schema.session).where(and(eq(schema.session.userId, u.id), here ? ne(schema.session.id, here.session.id) : undefined));
  return { ok: true };
}
/** Needs the password, or the account's email typed in full when there is no password. */
export async function deleteAccount(_: ActionState, form: FormData): Promise<ActionState> {
  const { u, c, t, stop } = await begin("password", 8, 900);
  if (stop || !u) return { error: stop! };
  const confirm = text(form, "confirm"), h = await headers();
  const pass = await db.query.account.findFirst({ where: and(eq(schema.account.userId, u.id), eq(schema.account.providerId, "credential")) });
  if (pass) { try { await auth.api.verifyPassword({ body: { password: confirm }, headers: h }); } catch { return { error: c.invalid, fields: { confirm: t.err.current } }; } }
  else if (confirm.trim().toLowerCase() !== u.email.toLowerCase()) return { error: c.invalid, fields: { confirm: t.err.confirm } };
  await eraseUser(u.id);
  // The sessions are already gone with the user: this only clears the cookie
  await auth.api.signOut({ headers: h }).catch(() => {});
  redirect(await lp("/"));
}
export async function markNotifications(ids?: number[]): Promise<ActionState> {
  const u = await currentUser(), N = schema.notifications;
  if (!u) return { error: common[await getLocale()].loginNeeded };
  const list = Array.isArray(ids) ? ids.filter((n) => Number.isSafeInteger(n) && n > 0 && n < 2 ** 31).slice(0, 200) : null;
  if (list && !list.length) return { ok: true };
  await db.update(N).set({ readAt: new Date() }).where(and(eq(N.userId, u.id), isNull(N.readAt), list ? inArray(N.id, list) : undefined));
  revalidatePath("/cuenta", "layout");
  return { ok: true };
}
export async function removeFavorite(listingId: number): Promise<ActionState> {
  const u = await currentUser(), F = schema.favorites;
  if (!u) return { error: common[await getLocale()].loginNeeded };
  if (Number.isSafeInteger(listingId)) await db.delete(F).where(and(eq(F.userId, u.id), eq(F.listingId, listingId)));
  revalidatePath("/cuenta/favoritos");
  return { ok: true };
}
export async function logout() {
  await auth.api.signOut({ headers: await headers() }).catch(() => {});
  redirect(await lp("/"));
}
