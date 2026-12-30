"use server";
import { and, eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { refresh } from "next/cache";
import { z } from "zod";
import type { ActionState } from "@/components/ui";
import { db, schema } from "@/db";
import { getLocale, lp } from "@/i18n/server";
import { common } from "@/i18n/common";
import { pay, payMail } from "@/i18n/pay";
import { BRAND } from "@/lib/brand";
import { sendEmail } from "@/lib/email";
import { absUrl, applyIncludedTop, checkSignature, createOrder, fulfilOrder, isConsumerOrder, localeOf, paymentProvider, signId, withdrawOrder } from "@/lib/payments";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { currentUser } from "@/lib/session";

const id = z.coerce.number().int().positive().max(2147483647);
const O = schema.orders;

export async function startCheckout(_: ActionState, fd: FormData): Promise<ActionState> {
  const l = await getLocale(), u = await currentUser(), t = pay[l].err;
  if (!u) return { error: common[l].loginNeeded };
  const p = z.object({ product: z.string().max(40), listing: id.optional(), campaign: id.optional() }).safeParse({ product: fd.get("product"), listing: fd.get("listing") ?? undefined, campaign: fd.get("campaign") ?? undefined });
  if (!p.success) return { error: t.product };
  if (!(await rateLimit(`checkout:${u.id}`, 20, 3600))) return { error: common[l].tooMany };
  const r = await createOrder({ user: u, productId: p.data.product, listingId: p.data.listing, campaignId: p.data.campaign, consent: fd.get("consent") === "1", locale: l });
  if ("error" in r) return r.error === "consent" ? { fields: { consent: pay[l].consentMissing } } : { error: t[r.error] };
  redirect(r.url);
}
/** Demo mode only: pretends the bank said yes. */
export async function payDemo(_: ActionState, fd: FormData): Promise<ActionState> {
  const l = await getLocale(), u = await currentUser(), n = id.safeParse(fd.get("order"));
  if (!u || !n.success || paymentProvider() !== "demo") return { error: pay[l].err.disabled };
  const o = await db.query.orders.findFirst({ where: and(eq(O.id, n.data), eq(O.userId, u.id), eq(O.provider, "demo")) });
  if (!o) return { error: pay[l].err.product };
  await fulfilOrder(o.id, { amountCents: o.amountCents, currency: "eur" });
  redirect(await lp(`/pago/ok?pedido=${o.id}`));
}
/** Always answers the same, so it does not reveal who bought what. */
export async function requestWithdrawal(_: ActionState, fd: FormData): Promise<ActionState> {
  const l = await getLocale(), t = pay[l];
  const p = z.object({ order: id, email: z.email().max(200) }).safeParse({ order: fd.get("order"), email: String(fd.get("email") ?? "").trim() });
  if (!p.success) return { fields: Object.fromEntries(p.error.issues.map((i) => [String(i.path[0]), common[l].invalid])) };
  const email = p.data.email.toLowerCase();
  if (!(await rateLimit(`withdraw-ip:${await clientIp()}`, 60, 3600)) || !(await rateLimit(`withdraw:${email}`, 5, 3600))) return { error: common[l].tooMany };
  const [r] = await db.select({ o: O, u: schema.user }).from(O).innerJoin(schema.user, eq(schema.user.id, O.userId)).where(and(eq(O.id, p.data.order), eq(schema.user.email, email)));
  if (r && isConsumerOrder(r.o)) {
    const ul = localeOf(r.u), m = payMail[ul].wdLink(r.o.id, absUrl(ul, `/desistir/confirmar?pedido=${r.o.id}&f=${signId("withdraw", r.o.id)}`), BRAND.name);
    await sendEmail(r.u.email, m.subject, m.text);
  }
  return { ok: true, data: { sent: t.wdSent } };
}
export async function confirmWithdrawal(_: ActionState, fd: FormData): Promise<ActionState> {
  const l = await getLocale(), n = id.safeParse(fd.get("order")), sig = String(fd.get("sig") ?? "");
  if (!n.success) return { error: common[l].error };
  const signed = !!sig && checkSignature("withdraw", n.data, sig), u = signed ? null : await currentUser();
  if (!signed && !u) return { error: common[l].loginNeeded };
  const r = await withdrawOrder(n.data, signed ? null : u!.id);
  if (r.state !== "ok" && r.state !== "done") { refresh(); return { error: common[l].error }; }
  redirect(await lp(`/desistir/confirmar?pedido=${n.data}${signed ? `&f=${sig}` : ""}`));
}
export async function spendIncludedTop(_: ActionState, fd: FormData): Promise<ActionState> {
  const l = await getLocale(), u = await currentUser(), n = id.safeParse(fd.get("listing"));
  if (!u || !n.success) return { error: common[l].loginNeeded };
  const r = await applyIncludedTop(u, n.data);
  refresh();
  return r === "ok" ? { ok: true } : { error: r === "listing" ? pay[l].err.listing : common[l].error };
}
