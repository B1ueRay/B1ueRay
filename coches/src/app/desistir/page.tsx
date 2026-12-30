import type { Metadata } from "next";
import { and, desc, eq, gt } from "drizzle-orm";
import { db, schema } from "@/db";
import { alternates, getLocale } from "@/i18n/server";
import { Link } from "@/i18n/client";
import { pay } from "@/i18n/pay";
import { requestWithdrawal } from "@/actions/payments";
import { ActionForm, TextField } from "@/components/pay/form";
import { OrderCard } from "@/components/pay/order-card";
import { withdrawal } from "@/lib/payments";
import { currentUser } from "@/lib/session";
export async function generateMetadata(): Promise<Metadata> { const t = pay[await getLocale()]; return { title: t.wdTitle, description: t.wdIntro, alternates: await alternates("/desistir") }; }
export default async function Page() {
  const l = await getLocale(), t = pay[l], u = await currentUser(), O = schema.orders;
  const mine = u ? (await db.select({ o: O, listing: schema.listings }).from(O).leftJoin(schema.listings, eq(schema.listings.id, O.listingId)).where(and(eq(O.userId, u.id), eq(O.status, "paid"), gt(O.paidAt, new Date(Date.now() - 16 * 864e5)))).orderBy(desc(O.id)).limit(50)).filter((r) => withdrawal(r.o, r.listing).state === "ok") : [];
  return (
    <div className="wrap grid gap-8 py-8 lg:grid-cols-[1fr_minmax(0,24rem)]">
      <div className="grid content-start gap-6">
        <div><h1>{t.wdTitle}</h1><p className="mt-3 max-w-[60ch] text-lg">{t.wdIntro}</p></div>
        {u ? <section className="grid gap-3"><h2>{t.wdYours}</h2>{mine.length ? <ul className="grid gap-3">{mine.map((r) => <OrderCard key={r.o.id} o={r.o} listing={r.listing} locale={l} />)}</ul> : <p className="text-mute">{t.wdNone} <Link href="/cuenta/compras" className="underline">{t.ordersTitle}</Link>.</p>}</section>
          : <p className="flex flex-wrap items-center gap-3"><Link href="/entrar?volver=%2Fdesistir" className="btn btn-main">{t.wdLogin}</Link><span className="text-mute">{t.wdLoginText}</span></p>}
        <section className="prose"><h2>{t.wdHowTitle}</h2><p>{t.wdHow}</p><p className="note font-bold">{t.wdFormula}</p><p>{t.wdExample}</p><p>{t.wdMethod}</p><p>{t.wdAfter}</p><p>{t.wdPro}</p></section>
      </div>
      <section className="panel grid content-start gap-4 self-start"><h2>{t.wdNoLogin}</h2><p>{t.wdNoLoginText}</p>
        <ActionForm action={requestWithdrawal} submit={t.wdSend} done={t.wdSent} hideOnDone><TextField name="order" label={t.wdOrderNo} inputMode="numeric" autoComplete="off" /><TextField name="email" type="email" label={t.wdEmail} autoComplete="email" defaultValue={u?.email} /></ActionForm>
      </section>
    </div>
  );
}
