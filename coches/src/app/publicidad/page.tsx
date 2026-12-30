import type { Metadata } from "next";
import { dealerDict } from "@/i18n/dealer";
import { pay } from "@/i18n/pay";
import { Link } from "@/i18n/client";
import { alternates, getLocale } from "@/i18n/server";
import { eurCents } from "@/lib/format";
import { netOf, PRODUCTS } from "@/lib/products";
export async function generateMetadata(): Promise<Metadata> { const t = dealerDict[await getLocale()].ads; return { title: t.title, description: t.intro, alternates: await alternates("/publicidad") }; }
export default async function Page() {
  const l = await getLocale(), t = dealerDict[l].ads, p0 = dealerDict[l].pro;
  return (
    <div className="wrap grid gap-10 py-8">
      <section className="grid gap-4"><h1>{t.title}</h1><p className="max-w-[60ch] text-lg">{t.intro}</p><Link href="/cuenta/publicidad/nueva" className="btn btn-obra justify-self-start">{t.cta}</Link></section>
      <section><h2 className="mb-3">{t.where}</h2><dl className="grid gap-4 md:grid-cols-3">{(["home", "results", "listing"] as const).map((k) => <div key={k} className="panel"><dt className="text-lg font-extrabold">{t.places[k]}</dt><dd>{t.placesText[k]}</dd></div>)}</dl></section>
      <section><h2 className="mb-3">{t.prices}</h2><ul className="grid gap-4 md:grid-cols-2">{PRODUCTS.filter((p) => p.kind === "ads").map((p) => (
        <li key={p.id} className="panel grid gap-1"><h3 className="text-xl">{p.name[l]}</h3><p>{p.text[l]}</p><p className="mt-2"><strong className="text-3xl font-black">{eurCents(l, netOf(p.cents))}</strong> <span className="font-bold">{p0.plusVat}</span><span className="block text-mute">{p0.vat(eurCents(l, p.cents))}. {t.cpm(eurCents(l, Math.round((netOf(p.cents) / p.impressions!) * 1000)))}</span></p></li>))}</ul><p className="mt-3 text-mute">{pay[l].noRenew}</p></section>
      <div className="grid gap-8 md:grid-cols-2">
        <section><h2 className="mb-3">{t.formatTitle}</h2><ul className="grid list-disc gap-2 pl-5">{t.format.map((x) => <li key={x}>{x}</li>)}</ul></section>
        <section><h2 className="mb-3">{t.rulesTitle}</h2><ul className="grid list-disc gap-2 pl-5">{t.rules.map((x) => <li key={x}>{x}</li>)}</ul></section>
      </div>
      <p><Link href="/legal/condiciones-profesionales" className="underline">{t.pro}</Link></p>
    </div>
  );
}
