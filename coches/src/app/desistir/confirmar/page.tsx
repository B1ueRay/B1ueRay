import type { Metadata } from "next";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { getLocale } from "@/i18n/server";
import { Link } from "@/i18n/client";
import { pay } from "@/i18n/pay";
import { confirmWithdrawal } from "@/actions/payments";
import { ActionForm } from "@/components/pay/form";
import { Empty } from "@/components/ui";
import { day, eurCents, num } from "@/lib/format";
import { checkSignature, withdrawal } from "@/lib/payments";
import { findProduct } from "@/lib/products";
import { requireUser } from "@/lib/session";
export const metadata: Metadata = { robots: { index: false }, referrer: "no-referrer" };
export default async function Page({ searchParams }: { searchParams: Promise<{ pedido?: string; f?: string }> }) {
  const l = await getLocale(), t = pay[l], sp = await searchParams, id = Number(sp.pedido), valid = Number.isSafeInteger(id) && id > 0 && id < 2 ** 31;
  const signed = valid && !!sp.f && checkSignature("withdraw", id, sp.f), u = signed || sp.f ? null : await requireUser();
  const [r] = valid && (signed || u) ? await db.select({ o: schema.orders, listing: schema.listings }).from(schema.orders).leftJoin(schema.listings, eq(schema.listings.id, schema.orders.listingId)).where(and(eq(schema.orders.id, id), u ? eq(schema.orders.userId, u.id) : undefined)) : [];
  if (!r) return <div className="wrap max-w-2xl py-8"><Empty title={t.badLink} text={t.badLinkText}><Link href="/desistir" className="btn btn-main">{t.wdTitle}</Link></Empty></div>;
  const { o, listing } = r, w = withdrawal(o, listing), name = findProduct(o.product)?.name[l] ?? o.product;
  const why = { expired: `${w.deadline ? t.withdrawGone(day(l, w.deadline)) : ""} ${t.wdAfter}`, used: t.withdrawUsed, business: t.wdPro, unpaid: t.failText, done: "", ok: "" }[w.state];
  return (
    <div className="wrap max-w-2xl py-8">
      {w.state === "done" ? (
        <div className="panel grid justify-items-start gap-4" role="status"><h1>{o.withdrawnAt ? t.dnTitle : t.status.refunded}</h1><p>{o.withdrawnAt ? t.dnText(eurCents(l, o.refundCents ?? 0)) : t.refundOf(eurCents(l, o.refundCents ?? 0))}</p>{o.status !== "refunded" && <p className="note">{t.dnPending}</p>}{o.provider === "demo" && <p className="note note-obra">{t.demoNote}</p>}{u && <Link href="/cuenta/compras" className="btn btn-main">{t.toOrders}</Link>}</div>
      ) : w.state === "ok" ? (
        <div className="panel grid gap-4">
          <h1>{t.cfTitle}</h1><p>{t.cfText(name, o.id)}</p>
          <p className="text-xl font-extrabold">{t.cfRefund(eurCents(l, w.refundCents!))}</p>
          <p>{t.cfUnused(num(l, w.unusedDays!), w.days!)} {t.wdFormula}.</p><p>{t.cfEnd} {t.wdMethod}</p>
          <ActionForm action={confirmWithdrawal} submit={t.cfBtn} footer={<Link href={u ? "/cuenta/compras" : "/desistir"} className="btn btn-text">{t.cfBack}</Link>}><input type="hidden" name="order" value={o.id} />{signed && <input type="hidden" name="sig" value={sp.f} />}</ActionForm>
        </div>
      ) : <Empty title={t.wdTitle} text={why}><Link href="/contacto" className="btn btn-main">{t.contact}</Link></Empty>}
    </div>
  );
}
