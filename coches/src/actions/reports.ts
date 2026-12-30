"use server";
import { eq } from "drizzle-orm";
import { refresh } from "next/cache";
import { z } from "zod";
import type { ActionState } from "@/components/ui";
import { db, schema } from "@/db";
import { common } from "@/i18n/common";
import { label } from "@/i18n/labels";
import { REASONS, reportsDict, reportsMail, TARGETS } from "@/i18n/reports";
import { getLocale } from "@/i18n/server";
import { BRAND } from "@/lib/brand";
import { sendEmail } from "@/lib/email";
import { describeTarget, submitAppeal } from "@/lib/moderation";
import { checkSignature } from "@/lib/payments";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { currentUser } from "@/lib/session";

/** Turns a pasted link into a target. */
async function fromUrl(raw: string): Promise<{ type: string; id: string } | null> {
  if (!URL.canParse(raw, BRAND.url)) return null;
  const path = new URL(raw, BRAND.url).pathname.replace(/^\/(en|ru)(?=\/)/, "");
  const ad = /^\/anuncio\/.*?-?(\d{1,9})$/.exec(path), dealer = /^\/concesionario\/([a-z0-9-]{1,80})$/.exec(path);
  if (ad) return { type: "listing", id: ad[1] };
  if (dealer) { const d = await db.query.dealers.findFirst({ where: eq(schema.dealers.slug, dealer[1]), columns: { id: true } }); return d ? { type: "dealer", id: String(d.id) } : null; }
  return null;
}
export async function sendReport(_: ActionState, fd: FormData): Promise<ActionState> {
  const l = await getLocale(), u = await currentUser(), t = reportsDict[l], s = (k: string) => String(fd.get(k) ?? "").trim();
  const ip = await clientIp();
  // Without a trusted proxy every visitor shares one key, hence the higher ceiling
  if (!(await rateLimit(`report:${u?.id ?? ip}`, u ? 30 : ip === "direct" ? 300 : 20, 3600))) return { error: common[l].tooMany };
  const fields: Record<string, string> = {}, reason = s("reason"), details = s("details"), anonymous = reason === "child_abuse";
  if (!(REASONS as readonly string[]).includes(reason)) fields.reason = t.errReason;
  if (details.length < 20 || details.length > 5000) fields.details = t.errDetails;
  const name = u?.name ?? s("name").slice(0, 100), email = u?.email ?? s("email").toLowerCase();
  if (!u && !anonymous) { if (!name) fields.name = t.errName; if (!z.email().max(200).safeParse(email).success) fields.email = t.errEmail; }
  if (!u && anonymous && email && !z.email().max(200).safeParse(email).success) fields.email = t.errEmail;
  if (s("faith") !== "1") fields.faith = t.errFaith;
  let target = [...TARGETS, "dealer"].includes(s("type")) && s("id") ? { type: s("type"), id: s("id") } : null;
  if (!target) { target = await fromUrl(s("url")); if (!target) fields.url = t.urlErr; }
  if (Object.keys(fields).length) return { fields };
  const info = await describeTarget(target!.type, target!.id, u?.id);
  if (!info) return { error: target!.type === "message" && !u ? t.msgLogin : t.notFound };
  const [r] = await db.insert(schema.reports).values({ targetType: target!.type, targetId: target!.id, reason, details, reporterId: u?.id, reporterName: name || null, reporterEmail: email || null, goodFaith: true }).returning({ id: schema.reports.id });
  if (email && (await rateLimit(`report-mail:${email}`, 10, 86400))) { const m = reportsMail[l].receipt(r.id, `${label(t.target, target!.type)}: ${info.title}`, label(t.reasons, reason), BRAND.name); await sendEmail(email, m.subject, m.text); }
  return { ok: true, data: { n: r.id } };
}
/** Signed in, or through the signed link in the decision email (blocked people cannot sign in). */
export async function sendAppeal(_: ActionState, fd: FormData): Promise<ActionState> {
  const l = await getLocale(), t = reportsDict[l], id = Number(fd.get("decision")), sig = String(fd.get("sig") ?? ""), text = String(fd.get("appeal") ?? "").trim();
  if (!Number.isSafeInteger(id) || id < 1 || id > 2147483647) return { error: common[l].error };
  const signed = !!sig && checkSignature("appeal", id, sig), u = signed ? null : await currentUser();
  if (!signed && !u) return { error: common[l].loginNeeded };
  if (text.length < 20 || text.length > 5000) return { fields: { appeal: t.appealErr } };
  const r = await submitAppeal(id, signed ? null : u!.id, text);
  refresh();
  return r === "ok" ? { ok: true } : { error: t.appealClosed };
}
