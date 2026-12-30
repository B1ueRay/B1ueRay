import type { Metadata } from "next";
import { and, eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { db, schema } from "@/db";
import { getLocale } from "@/i18n/server";
import { Link } from "@/i18n/client";
import { pay } from "@/i18n/pay";
import { Poll } from "@/components/pay/poll";
import { eurCents } from "@/lib/format";
import { findProduct } from "@/lib/products";
import { requireUser } from "@/lib/session";
export const metadata: Metadata = { robots: { index: false } };
/** Only reports what the webhook recorded: opening this address never activates anything. */
export default async function Page({ searchParams }: { searchParams: Promise<{ pedido?: string }> }) {
  const u = await requireUser(), l = await getLocale(), t = pay[l], id = Number((await searchParams).pedido);
  const o = Number.isSafeInteger(id) && id > 0 && id < 2 ** 31 ? await db.query.orders.findFirst({ where: and(eq(schema.orders.id, id), eq(schema.orders.userId, u.id)) }) : null;
  if (!o) notFound();
  const p = findProduct(o.product), paid = o.status === "paid" || o.status === "refunded";
  const back = p?.kind === "ads" ? "/cuenta/publicidad" : p?.kind === "dealer" ? "/cuenta/concesionario" : `/cuenta/promocionar?anuncio=${o.listingId ?? ""}`;
  return (
    <div className="wrap max-w-xl py-8">
      <div className="panel grid justify-items-start gap-4">
        <h1>{paid ? t.okTitle : o.status === "failed" ? t.failTitle : t.okWait}</h1>
        <p>{t.order(o.id)}: {p?.name[l] ?? o.product}, {eurCents(l, o.amountCents)}</p>
        <p>{paid ? t.okText : o.status === "failed" ? t.failText : t.okWaitText}{paid && p?.kind === "ads" && ` ${t.okAds}`}</p>
        {o.provider === "demo" && <p className="note note-obra">{t.demoNote}</p>}
        <div className="flex flex-wrap gap-3">{o.status === "pending" && <Poll label={t.refresh} />}{o.status === "failed" && <Link href={back} className="btn btn-main">{t.retry}</Link>}<Link href="/cuenta/compras" className={paid ? "btn btn-main" : "btn btn-line"}>{t.toOrders}</Link></div>
      </div>
    </div>
  );
}
