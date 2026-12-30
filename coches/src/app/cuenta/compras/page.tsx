import type { Metadata } from "next";
import { count, desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { getLocale } from "@/i18n/server";
import { Link } from "@/i18n/client";
import { pay } from "@/i18n/pay";
import { Empty } from "@/components/ui";
import { OrderCard } from "@/components/pay/order-card";
import { Pager, pageOf } from "@/components/admin/pager";
import { requireUser } from "@/lib/session";
export const generateMetadata = async (): Promise<Metadata> => ({ title: pay[await getLocale()].ordersTitle, robots: { index: false } });
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const u = await requireUser(), l = await getLocale(), t = pay[l], sp = await searchParams, page = pageOf(sp), O = schema.orders, size = 20;
  const [rows, [{ n }]] = await Promise.all([
    db.select({ o: O, listing: schema.listings }).from(O).leftJoin(schema.listings, eq(schema.listings.id, O.listingId)).where(eq(O.userId, u.id)).orderBy(desc(O.id)).limit(size).offset((page - 1) * size),
    db.select({ n: count() }).from(O).where(eq(O.userId, u.id)),
  ]);
  return (
    <div className="grid max-w-3xl gap-5">
      <h1>{t.ordersTitle}</h1>
      {rows.length ? <ul className="grid gap-3">{rows.map((r) => <OrderCard key={r.o.id} o={r.o} listing={r.listing} locale={l} />)}</ul> : <Empty title={t.ordersEmpty} text={t.ordersEmptyText}><Link href="/cuenta/promocionar" className="btn btn-main">{t.promoTitle}</Link></Empty>}
      <Pager path="/cuenta/compras" sp={sp} total={n} size={size} />
      {!!rows.length && <p className="hint">{t.notInvoice} <Link href="/contacto" className="underline">{t.contact}</Link>. <Link href="/desistir" className="underline">{t.wdTitle}</Link>.</p>}
    </div>
  );
}
