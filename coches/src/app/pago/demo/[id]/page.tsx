import type { Metadata } from "next";
import { and, eq } from "drizzle-orm";
import { notFound, redirect } from "next/navigation";
import { db, schema } from "@/db";
import { getLocale, lp } from "@/i18n/server";
import { Link } from "@/i18n/client";
import { pay } from "@/i18n/pay";
import { payDemo } from "@/actions/payments";
import { ActionForm } from "@/components/pay/form";
import { eurCents } from "@/lib/format";
import { paymentProvider } from "@/lib/payments";
import { findProduct } from "@/lib/products";
import { requireUser } from "@/lib/session";
export const metadata: Metadata = { robots: { index: false } };
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  if (paymentProvider() !== "demo") notFound();
  const u = await requireUser(), l = await getLocale(), t = pay[l], id = Number((await params).id);
  const o = Number.isSafeInteger(id) && id > 0 && id < 2 ** 31 ? await db.query.orders.findFirst({ where: and(eq(schema.orders.id, id), eq(schema.orders.userId, u.id), eq(schema.orders.provider, "demo")) }) : null;
  const p = o && findProduct(o.product);
  if (!o || !p) notFound();
  if (o.status !== "pending") redirect(await lp(`/pago/ok?pedido=${o.id}`));
  return (
    <div className="wrap max-w-xl py-8">
      <div className="panel grid gap-4">
        <h1>{t.demoTitle}</h1>
        <p className="note note-obra">{t.demoText}</p>
        <dl className="grid grid-cols-[1fr_auto] gap-2 border-y border-line py-3"><dt>{p.name[l]} ({t.days(p.days)})</dt><dd className="font-bold">{eurCents(l, o.amountCents)}</dd><dt className="text-mute">{t.vat}</dt><dd className="text-mute">{eurCents(l, o.vatCents)}</dd></dl>
        <ActionForm action={payDemo} submit={t.demoPay(eurCents(l, o.amountCents))} tone="btn-obra" footer={<Link href={`/pago/cancelado?pedido=${o.id}`} className="btn btn-text">{t.demoCancel}</Link>}><input type="hidden" name="order" value={o.id} /></ActionForm>
      </div>
    </div>
  );
}
