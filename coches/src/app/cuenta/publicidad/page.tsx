import type { Metadata } from "next";
import { count, desc, eq } from "drizzle-orm";
import { toggleCampaign } from "@/actions/ads";
import { Pager, pageOf } from "@/components/admin/pager";
import { AdPreview } from "@/components/dealer/ad-preview";
import { ActionForm } from "@/components/pay/form";
import { PayForm } from "@/components/pay/pay-form";
import { Empty } from "@/components/ui";
import { makeName } from "@/data/catalog";
import { provinceName } from "@/data/provinces";
import { db, schema } from "@/db";
import { INTL } from "@/i18n";
import { dealerDict } from "@/i18n/dealer";
import { label } from "@/i18n/labels";
import { pay } from "@/i18n/pay";
import { Link } from "@/i18n/client";
import { getLocale } from "@/i18n/server";
import { day, eurCents, num } from "@/lib/format";
import { paymentProvider } from "@/lib/payments";
import { netOf, PRODUCTS, vatOf } from "@/lib/products";
import { requireUser } from "@/lib/session";
export const generateMetadata = async (): Promise<Metadata> => ({ title: dealerDict[await getLocale()].camp.title });
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const u = await requireUser(), l = await getLocale(), t = dealerDict[l].camp, places = dealerDict[l].ads.places as Record<string, string>, sp = await searchParams, page = pageOf(sp), size = 10, A = schema.adCampaigns, provider = paymentProvider();
  const [rows, [{ n }]] = await Promise.all([db.select().from(A).where(eq(A.ownerId, u.id)).orderBy(desc(A.id)).limit(size).offset((page - 1) * size), db.select({ n: count() }).from(A).where(eq(A.ownerId, u.id))]);
  const options = PRODUCTS.filter((p) => p.kind === "ads").map((p) => ({ id: p.id, name: p.name[l], text: p.text[l], days: p.days, price: eurCents(l, p.cents), priceNote: pay[l].plusVat(eurCents(l, netOf(p.cents)), eurCents(l, vatOf(p.cents))) }));
  return (
    <div className="grid max-w-3xl gap-5">
      <div className="flex flex-wrap items-center gap-3"><h1 className="mr-auto">{t.title}</h1>{!!rows.length && <Link href="/cuenta/publicidad/nueva" className="btn btn-main">{t.new}</Link>}</div>
      {!rows.length && <Empty title={t.empty} text={t.emptyText}><Link href="/cuenta/publicidad/nueva" className="btn btn-main">{t.new}</Link></Empty>}
      {rows.map((c) => { const fresh = c.impressionsBought === 0, spent = !fresh && c.impressions >= c.impressionsBought; return (
        <article key={c.id} className="panel grid gap-4">
          <div className="flex flex-wrap items-center gap-2"><h2 className="mr-auto text-lg">{c.title}</h2><span className={`tag ${c.status === "active" ? "tag-ok" : c.status === "rejected" ? "tag-bad" : ""}`}>{label(t.status, c.status)}</span></div>
          {c.status === "rejected" && <p className="note note-bad"><strong>{t.reason}:</strong> {c.statusReason} <Link href="/cuenta/decisiones" className="underline">{dealerDict[l].acc.seeDecision}</Link></p>}
          <AdPreview c={c} locale={l} />
          <p className="text-mute">{[places[c.placement], c.make && makeName(c.make), c.province && provinceName(c.province), c.endsAt && t.until(day(l, c.endsAt))].filter(Boolean).join(", ")}. {spent && t.spent}</p>
          {!fresh && <dl className="grid grid-cols-3 gap-3"><div><dt className="text-sm text-mute">{t.impressions}</dt><dd className="text-lg font-black">{num(l, c.impressions)} <span className="text-base font-normal">/ {num(l, c.impressionsBought)}</span></dd></div><div><dt className="text-sm text-mute">{t.clicks}</dt><dd className="text-lg font-black">{num(l, c.clicks)}</dd></div><div><dt className="text-sm text-mute">{t.ctr}</dt><dd className="text-lg font-black">{c.impressions ? new Intl.NumberFormat(INTL[l], { style: "percent", maximumFractionDigits: 2 }).format(c.clicks / c.impressions) : "0 %"}</dd></div></dl>}
          <div className="flex flex-wrap gap-3"><Link href={`/cuenta/publicidad/${c.id}`} className="btn btn-line">{t.edit}</Link>{(c.status === "active" || c.status === "paused") && <ActionForm action={toggleCampaign} submit={c.status === "active" ? t.pause : t.resume} tone="btn-line" done=" "><input type="hidden" name="id" value={c.id} /><input type="hidden" name="to" value={c.status === "active" ? "paused" : "active"} /></ActionForm>}</div>
          {c.status !== "rejected" && <details open={fresh || sp.campana === String(c.id)}><summary className="py-2 font-bold text-via">{fresh ? t.buy : t.buyMore}</summary><div className="mt-2 grid gap-3"><p>{t.days}</p>{provider === "demo" && <p className="note note-obra">{pay[l].demoNote}</p>}<PayForm disabled={!provider} consumer={false} campaignId={c.id} options={options} /></div></details>}
        </article>); })}
      <Pager path="/cuenta/publicidad" sp={{ ...sp, campana: undefined }} total={n} size={size} />
    </div>
  );
}
