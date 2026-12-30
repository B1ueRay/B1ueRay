import { and, desc, eq, gt, isNotNull, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { AdSlot } from "@/components/ad-slot";
import { HeroSearch } from "@/components/browse/filters";
import { CarArt } from "@/components/car-art";
import { ListingCard } from "@/components/listing-card";
import { JsonLd } from "@/components/ui";
import { BODIES, CATALOG, findMake, POPULAR_MAKES } from "@/data/catalog";
import { provinceName } from "@/data/provinces";
import { Link } from "@/i18n/client";
import { alternates, getLocale } from "@/i18n/server";
import { browse } from "@/i18n/browse";
import { label, labels } from "@/i18n/labels";
import { BRAND } from "@/lib/brand";
import { num } from "@/lib/format";
import { hydrate } from "@/lib/listings";
import { favSet } from "@/lib/user-data";
import { headers } from "next/headers";

export const generateMetadata = async () => ({ alternates: await alternates("/") });
export default async function Home() {
  const l = await getLocale(), t = browse[l], L = schema.listings, now = new Date();
  const live = and(eq(L.status, "active"), gt(L.expiresAt, now)), n = sql<number>`count(*)::int`;
  const [prov, [{ total }], latest, home, fav, h] = await Promise.all([
    db.select({ p: L.province, n }).from(L).where(and(live, eq(L.category, "coches"))).groupBy(L.province).orderBy(desc(n)).limit(6),
    db.select({ total: n }).from(L).where(and(live, eq(L.category, "coches"))),
    db.select().from(L).where(live).orderBy(sql`${L.publishedAt} desc nulls last`, desc(L.id)).limit(8).then(hydrate),
    db.select().from(L).where(and(live, isNotNull(L.homeUntil), gt(L.homeUntil, now))).orderBy(sql`random()`).limit(4).then(hydrate), favSet(), headers(),
  ]);
  const how = t.how as unknown as [string, string][];
  return (
    <>
      <JsonLd nonce={h.get("x-nonce") ?? undefined} data={{ "@context": "https://schema.org", "@type": "WebSite", name: BRAND.name, url: BRAND.url }} />
      <section className="wrap pt-5 sm:pt-8">
        <div className="sign"><div className="sign-in grid gap-6 lg:grid-cols-[1.7fr_1fr] lg:gap-10">
          <div className="grid content-start gap-5"><h1 className="max-w-[18ch] text-[clamp(1.9rem,1.2rem+2.8vw,3.4rem)] font-black leading-[1.02]">{t.h1}</h1><HeroSearch makes={CATALOG} total={total} /></div>
          {prov.length > 0 && <div className="border-white/40 max-lg:border-t-2 max-lg:pt-4 lg:border-l-2 lg:pl-8"><h2 className="mb-2 text-base font-bold">{t.signTitle}</h2>
            <ul>{prov.map((x) => <li key={x.p}><Link href={`/coches?provincia=${x.p}`} className="flex min-h-11 items-baseline justify-between gap-4 text-[clamp(1.3rem,1.1rem+.7vw,1.7rem)] font-bold hover:underline"><span className="truncate">{provinceName(x.p)}</span><span className="font-black">{num(l, x.n)}</span></Link></li>)}</ul></div>}
        </div></div>
        {/* The two posts holding the sign */}
        <div aria-hidden className="mx-auto flex h-7 w-3/5 justify-between"><i className="w-3 bg-[#9aa5b1]" /><i className="w-3 bg-[#9aa5b1]" /></div>
      </section>
      <div className="border-t-[10px] border-[#3a424d]"><div className="wrap grid gap-12 pt-10">
        <section><h2 className="mb-4">{t.byBody}</h2><ul className="grid grid-cols-3 gap-2 sm:grid-cols-5 lg:grid-cols-9">{BODIES.coches.map((b) => <li key={b}><Link href={`/coches?carroceria=${b}`} className="grid h-full justify-items-center gap-1 rounded-box px-1 py-3 text-center text-sm font-bold hover:bg-paper"><CarArt body={b} color="#0a4a9e" className="w-full max-w-24" />{label(labels[l].body, b)}</Link></li>)}</ul></section>
        {home.length > 0 && <section><div className="mb-4 flex items-baseline gap-3"><h2>{t.featured}</h2><span className="tag tag-obra">{t.featuredNote}</span></div><div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{home.map((x) => <ListingCard key={x.id} l={x} locale={l} fav={fav.has(x.id)} />)}</div></section>}
        {latest.length > 0 && <section><div className="mb-4 flex items-baseline justify-between"><h2>{t.latest}</h2><Link href="/coches?orden=recientes" className="font-bold text-via underline underline-offset-3">{t.seeAll}</Link></div><div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{latest.map((x) => <ListingCard key={x.id} l={x} locale={l} fav={fav.has(x.id)} />)}</div></section>}
        <AdSlot placement="home" />
        <section className="grid items-center gap-6 rounded-box bg-obra p-6 sm:grid-cols-[1fr_auto] sm:p-8"><div><h2 className="text-[clamp(1.5rem,1.2rem+1.4vw,2.2rem)] font-black">{t.sellTitle}</h2><p className="mt-2 max-w-[56ch] text-lg">{t.sellText}</p></div><Link href="/tasacion" className="btn bg-ink text-white hover:bg-black">{t.sellCta}</Link></section>
        <section><h2 className="mb-4">{t.byMake}</h2><ul className="grid grid-cols-2 gap-x-6 sm:grid-cols-3 lg:grid-cols-4">{POPULAR_MAKES.map((m) => <li key={m}><Link href={`/coches/${m}`} className="flex min-h-11 items-center border-b border-line text-lg font-bold hover:text-via">{findMake("coches", m)?.name}</Link></li>)}</ul></section>
        <section><h2 className="mb-4">{t.howTitle}</h2><dl className="grid gap-6 md:grid-cols-3">{how.map(([a, b], i) => <div key={a}><dt className="text-lg font-extrabold"><Link href={["/como-calculamos-el-precio", "/herramientas/transferencia", "/herramientas/contrato"][i]} className="text-via underline underline-offset-3">{a}</Link></dt><dd className="mt-1">{b}</dd></div>)}</dl></section>
      </div></div>
    </>
  );
}
