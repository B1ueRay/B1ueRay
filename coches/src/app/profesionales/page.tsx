import type { Metadata } from "next";
import { Check } from "lucide-react";
import { dealerDict } from "@/i18n/dealer";
import { Link } from "@/i18n/client";
import { alternates, getLocale } from "@/i18n/server";
import { eurCents } from "@/lib/format";
import { netOf, PLAN_LIMITS, PRODUCTS } from "@/lib/products";
import { currentUser, myDealer } from "@/lib/session";
export async function generateMetadata(): Promise<Metadata> { const t = dealerDict[await getLocale()].pro; return { title: t.title, description: t.intro, alternates: await alternates("/profesionales") }; }
export default async function Page() {
  const l = await getLocale(), t = dealerDict[l].pro, u = await currentUser(), d = u && (await myDealer(u.id));
  const plans = [{ id: "free", name: t.free, net: t.freePrice, gross: "" }, ...PRODUCTS.filter((p) => p.kind === "dealer").map((p) => ({ id: p.plan!, name: p.name[l], net: eurCents(l, netOf(p.cents)), gross: eurCents(l, p.cents) }))];
  return (
    <div className="wrap grid gap-10 py-8">
      <section className="sign"><div className="sign-in grid gap-4"><h1>{t.title}</h1><p className="max-w-[60ch] text-lg">{t.intro}</p><Link href="/cuenta/concesionario" className="btn btn-obra justify-self-start">{d ? t.mine : t.cta}</Link></div></section>
      <section><h2 className="mb-4">{t.plans}</h2>
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{plans.map((p) => { const k = PLAN_LIMITS[p.id]; return (
          <li key={p.id} className="panel flex flex-col gap-3">
            <h3 className="text-xl">{p.name}</h3>
            <p><strong className="text-3xl font-black">{p.net}</strong>{p.gross && <span className="font-bold"> {t.plusVat}</span>}<span className="block text-mute">{p.gross ? `${t.vat(p.gross)}, ${t.per}` : "\u00a0"}</span></p>
            <ul className="grid gap-2">{[t.ads(k.ads), k.top ? t.top(k.top) : t.noTop, ...(k.csv ? [t.csv] : [])].map((x) => <li key={x} className="flex gap-2"><Check size={20} aria-hidden className="mt-0.5 flex-none text-ok" />{x}</li>)}</ul>
            <Link href={p.gross ? `/cuenta/concesionario?plan=${p.id}#plan` : "/cuenta/concesionario"} className={`btn mt-auto ${p.gross ? "btn-obra" : "btn-line"}`}>{p.gross ? t.choose(p.name) : d ? t.mine : t.cta}</Link>
          </li>); })}</ul>
      </section>
      <div className="grid gap-8 md:grid-cols-2">
        <section><h2 className="mb-3">{t.howTitle}</h2><ol className="grid list-decimal gap-2 pl-5">{t.how.map((x) => <li key={x}>{x}</li>)}</ol></section>
        <section><h2 className="mb-3">{t.allTitle}</h2><ul className="grid gap-2">{t.all.map((x) => <li key={x} className="flex gap-2"><Check size={20} aria-hidden className="mt-0.5 flex-none text-ok" />{x}</li>)}</ul></section>
        <section><h2 className="mb-3">{t.endTitle}</h2><p>{t.end}</p></section>
        <section><h2 className="mb-3">{t.rankTitle}</h2><p>{t.rank} <Link href="/como-ordenamos" className="underline">{t.rankLink}</Link>.</p></section>
      </div>
      <p><Link href="/legal/condiciones-profesionales" className="underline">{t.terms}</Link></p>
    </div>
  );
}
