import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound, permanentRedirect } from "next/navigation";
import { and, asc, eq, isNull, ne, sql } from "drizzle-orm";
import { BadgeCheck, Check, Star } from "lucide-react";
import { cache } from "react";
import { db, schema } from "@/db";
import { AdSlot } from "@/components/ad-slot";
import { CompareButton } from "@/components/compare";
import { FavButton } from "@/components/fav-button";
import { DealTag, ListingCard, specs } from "@/components/listing-card";
import { Contact, Gallery, Share, ViewCounter } from "@/components/listing/client";
import { BadgeChip, JsonLd } from "@/components/ui";
import { EQUIPMENT, makeName } from "@/data/catalog";
import { provinceName } from "@/data/provinces";
import { Link } from "@/i18n/client";
import { alternates, getLocale, lp } from "@/i18n/server";
import { common } from "@/i18n/common";
import { label, labels } from "@/i18n/labels";
import { listing } from "@/i18n/listing";
import { BRAND } from "@/lib/brand";
import { day, eur, listingPath, listingTitle, num } from "@/lib/format";
import { getListing, hydrate, isLive } from "@/lib/listings";
import { media } from "@/lib/media";
import { currentUser } from "@/lib/session";
import { favSet } from "@/lib/user-data";

type P = { params: Promise<{ slug: string }> };
const load = cache(async (slug: string) => {
  const id = Number(slug.match(/-?(\d+)$/)?.[1]), l = await getListing(id), u = await currentUser();
  if (!l) return null;
  const mine = u?.id === l.sellerId, staff = u?.role === "admin" || u?.role === "moderator";
  // Sold ads stay visible (without contact); drafts, rejected and removed ones only for owner and staff
  return isLive(l) || l.status === "sold" || mine || staff ? { l, u, mine } : null;
});
export async function generateMetadata({ params }: P): Promise<Metadata> {
  const x = await load((await params).slug), loc = await getLocale();
  if (!x) return {};
  const { l } = x, title = `${listingTitle(l)} ${l.year}, ${eur(loc, l.price)}`;
  return { title, description: `${specs(l, loc).join(", ")}. ${provinceName(l.province)}. ${l.description}`.slice(0, 160), alternates: await alternates(listingPath(l)), robots: isLive(l) ? undefined : { index: false }, openGraph: { title, images: l.photos[0] ? [{ url: media(l.photos[0].key, "l"), width: l.photos[0].width, height: l.photos[0].height }] : [] } };
}
export default async function ListingPage({ params }: P) {
  const { slug } = await params, x = await load(slug);
  if (!x) notFound();
  const { l, u, mine } = x, loc = await getLocale(), t = listing[loc], d = labels[loc], live = isLive(l);
  if (listingPath(l) !== `/anuncio/${slug}`) permanentRedirect(await lp(listingPath(l)));
  const L = schema.listings, R = schema.sellerReviews;
  const [hist, [rev], seller, dealer, rel, fav, h] = await Promise.all([
    db.select().from(schema.priceHistory).where(eq(schema.priceHistory.listingId, l.id)).orderBy(asc(schema.priceHistory.createdAt)).limit(30),
    db.select({ n: sql<number>`count(*)::int`, a: sql<number>`coalesce(avg(${R.rating}), 0)::float` }).from(R).where(and(eq(R.sellerId, l.sellerId), isNull(R.hiddenAt))),
    db.query.user.findFirst({ where: eq(schema.user.id, l.sellerId), columns: { name: true, createdAt: true } }),
    l.dealerId ? db.query.dealers.findFirst({ where: eq(schema.dealers.id, l.dealerId) }) : null,
    db.select().from(L).where(and(eq(L.status, "active"), sql`${L.expiresAt} > now()`, eq(L.category, l.category), ne(L.id, l.id), sql`(${L.model} = ${l.model} or ${L.body} = ${l.body})`)).orderBy(sql`(${L.model} = ${l.model} and ${L.make} = ${l.make}) desc`, sql`abs(${L.price} - ${l.price})`).limit(4).then(hydrate),
    favSet(), headers(),
  ]);
  const title = listingTitle(l), hp = loc === "en" ? "hp" : loc === "ru" ? "л.с." : "CV";
  const facts: [string, React.ReactNode][] = ([
    [t.f.year, l.month ? `${String(l.month).padStart(2, "0")}/${l.year}` : l.year], [t.f.km, `${num(loc, l.km)} km`], [t.f.fuel, label(d.fuel, l.fuel)], [t.f.transmission, label(d.transmission, l.transmission)], [t.f.body, label(d.body, l.body)],
    [t.f.power, l.powerCv && `${l.powerCv} ${hp} (${Math.round(l.powerCv * 0.7355)} kW)`], [t.f.displacement, l.displacement && `${num(loc, l.displacement)} cm³`], [t.f.drivetrain, label(d.drivetrain, l.drivetrain)], [t.f.doors, l.doors], [t.f.seats, l.seats], [t.f.color, label(d.color, l.color)],
    [t.f.badge, label(d.badge, l.badge)], [t.f.consumption, l.consumption != null && `${num(loc, l.consumption)} ${l.fuel === "electrico" ? "kWh" : "l"}/100 km`], [t.f.co2, l.co2 != null && `${l.co2} g/km`], [t.f.range, l.rangeKm && `${l.rangeKm} km`],
    [t.f.condition, label(d.condition, l.condition)], [t.f.itv, l.itvUntil && day(loc, l.itvUntil)], [t.f.owners, l.owners], [t.f.warranty, l.warrantyMonths && t.f.months(l.warrantyMonths)],
  ] as [string, React.ReactNode][]).filter(([, v]) => v !== null && v !== undefined && v !== false && v !== "" && v !== 0);
  const yes = [l.serviceBook && t.h.serviceBook, l.accidentFree && t.h.accidentFree, l.negotiable && t.h.negotiable, l.exchange && t.h.exchange, l.vatDeductible && t.h.vat, l.imported && t.h.imported].filter(Boolean) as string[];
  const m = l.marketPrice, diff = m ? l.price - m : 0, pos = m ? Math.min(96, Math.max(4, 50 + (diff / m) * 200)) : 50;
  const contact = (
    <div className="panel grid gap-4">
      <div><p className="text-4xl font-black leading-none">{eur(loc, l.price)}</p><p className="mt-2 flex flex-wrap items-center gap-2"><DealTag deal={l.deal} locale={loc} />{l.dealer && <span className="hint">{t.cash}, {common[loc].vatIncluded}</span>}</p></div>
      {mine ? <><p className="font-bold">{t.own}</p><Link href={`/publicar/${l.id}`} className="btn btn-main">{t.editAd}</Link></> : live ? <Contact id={l.id} hasPhone={l.showPhone && !!l.phone} loggedIn={!!u} /> : null}
      <div className="flex flex-wrap gap-2 border-t border-line pt-3">{live && <FavButton id={l.id} initial={fav.has(l.id)} text />}<Share title={title} />{live && <CompareButton id={l.id} />}</div>
    </div>);
  return (
    <div className="wrap py-6">
      {live && <ViewCounter id={l.id} />}
      {live && !l.isDemo && <JsonLd nonce={h.get("x-nonce") ?? undefined} data={{ "@context": "https://schema.org", "@type": l.category === "motos" ? "Motorcycle" : "Car", name: `${title} ${l.year}`, brand: { "@type": "Brand", name: makeName(l.make) }, model: l.modelName, vehicleModelDate: String(l.year), mileageFromOdometer: { "@type": "QuantitativeValue", value: l.km, unitCode: "KMT" }, fuelType: label(labels.es.fuel, l.fuel), color: label(labels.es.color, l.color) || undefined, image: l.photos.slice(0, 6).map((p) => new URL(media(p.key, "l"), BRAND.url).href), url: BRAND.url + listingPath(l), offers: { "@type": "Offer", price: l.price, priceCurrency: "EUR", availability: "https://schema.org/InStock", itemCondition: `https://schema.org/${l.condition === "new" ? "New" : "Used"}Condition` } }} />}
      <nav aria-label="Breadcrumb" className="mb-3 flex flex-wrap gap-x-2 text-mute"><Link className="underline underline-offset-3" href={`/${l.category}`}>{label(d.category, l.category)}</Link><span aria-hidden>/</span><Link className="underline underline-offset-3" href={`/${l.category}/${l.make}`}>{makeName(l.make)}</Link>{l.model !== "otro" && <><span aria-hidden>/</span><Link className="underline underline-offset-3" href={`/${l.category}/${l.make}/${l.model}`}>{l.modelName}</Link></>}</nav>
      {!live && <div className="note note-obra mb-4 flex flex-wrap items-center gap-4"><strong>{l.status === "sold" ? t.notLive.sold : `${t.notLive.other} (${label(d.status, l.status).toLowerCase()})`}</strong><Link className="underline" href={`/${l.category}/${l.make}`}>{t.seeSimilar}</Link></div>}
      {l.isDemo && <p className="note note-obra mb-4">{t.demoNote}</p>}
      <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
        <div className="grid min-w-0 content-start gap-8">
          <div className="grid gap-4"><Gallery photos={l.photos} title={title} /><div><h1>{title}</h1><p className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-lg">{specs(l, loc).map((s) => <span key={s}>{s}</span>)}<BadgeChip value={l.badge} title={label(d.badge, l.badge)} /></p><p className="text-mute">{[...new Set([l.city, provinceName(l.province)])].filter(Boolean).join(", ")}</p></div></div>
          <div className="lg:hidden">{contact}</div>
          <section><h2 className="mb-3">{t.data}</h2><dl className="grid gap-x-8 sm:grid-cols-2">{facts.map(([k, v]) => <div key={k} className="flex justify-between gap-4 border-b border-line py-2"><dt className="text-mute">{k}</dt><dd className="text-right font-bold">{v}</dd></div>)}</dl><p className="hint mt-2">{l.condition === "new" ? t.newCarNote : t.declared}</p></section>
          <section><h2 className="mb-3">{t.history}</h2>{l.needsRepair && <p className="note note-bad mb-3 font-bold">{t.h.needsRepair}</p>}<ul className="grid gap-1">{yes.map((s) => <li key={s} className="flex gap-2"><Check size={20} className="mt-0.5 flex-none text-ok" aria-hidden />{s}</li>)}{!l.itvUntil && l.condition === "used" && <li className="text-mute">{t.h.itvNone}</li>}</ul><p className={`note mt-3 ${l.reportStatus === "verified" ? "note-ok" : ""}`}>{l.reportStatus === "verified" && l.reportDate ? t.report(day(loc, l.reportDate)) : t.noReport}</p></section>
          {l.equipment.length > 0 && <section><h2 className="mb-3">{t.equipment}</h2><div className="grid gap-5 sm:grid-cols-2">{Object.entries(EQUIPMENT).map(([g, ks]) => { const on = ks.filter((k) => l.equipment.includes(k)); return on.length ? <div key={g}><h3 className="mb-1">{label(d.equipGroup, g)}</h3><ul>{on.map((k) => <li key={k}>{label(d.equip, k)}</li>)}</ul></div> : null; })}</div></section>}
          {l.description && <section><h2 className="mb-3">{t.description}</h2><p className="max-w-[72ch] whitespace-pre-line [overflow-wrap:anywhere]">{l.description}</p></section>}
          <section><h2 className="mb-3">{t.market}</h2>{m && l.marketSample ? <div className="panel"><p className="text-lg font-bold">{Math.abs(diff) < 50 ? t.equal : diff < 0 ? t.below(eur(loc, -diff)) : t.above(eur(loc, diff))}</p>
            <div className="relative my-6 grid h-3 grid-cols-[38%_8%_24%_30%]" aria-hidden><i className="rounded-l-full bg-ok" /><i className="bg-[#7cc4a1]" /><i className="bg-line" /><i className="rounded-r-full bg-[#e19a94]" /><span className="absolute -top-2 h-7 w-2 -translate-x-1/2 rounded border-2 border-white bg-ink" style={{ left: `${pos}%` }} /></div>
            <p>{t.marketText(l.marketSample, eur(loc, m))} <Link href="/como-calculamos-el-precio" className="text-via underline">{t.marketHow}</Link></p></div> : <p>{t.marketNone} <Link href="/como-calculamos-el-precio" className="text-via underline">{t.marketHow}</Link></p>}
            {hist.length > 1 && <div className="mt-4"><h3 className="mb-1">{t.priceHistory}</h3><ul className="max-w-sm">{hist.map((p) => <li key={p.id} className="flex justify-between border-b border-line py-1.5"><span>{day(loc, p.createdAt)}</span><strong>{eur(loc, p.price)}</strong></li>)}</ul></div>}</section>
          <section className="note"><h2 className="text-lg">{t.costs}</h2><p className="mt-2 flex flex-wrap gap-x-5 gap-y-2 font-bold text-via"><Link className="underline" href={`/herramientas/transferencia?provincia=${l.province}&precio=${l.price}&anio=${l.year}&combustible=${l.fuel}${l.displacement ? `&cc=${l.displacement}` : ""}&vendedor=${l.dealerId ? "profesional" : "particular"}`}>{t.costsLink}</Link><Link className="underline" href={`/herramientas/financiacion?precio=${l.price}`}>{t.financeLink}</Link><Link className="underline" href="/herramientas/contrato">{t.contractLink}</Link></p></section>
        </div>
        <aside className="grid content-start gap-4"><div className="hidden lg:block">{contact}</div>
          <section className="panel grid gap-2"><h2 className="text-lg">{t.seller}</h2>
            <p className="font-bold">{dealer ? dealer.name : seller?.name.split(" ")[0]}</p>{dealer?.status === "verified" && <p className="flex items-center gap-1.5 font-semibold text-via"><BadgeCheck size={19} aria-hidden />{t.verifiedDealer}</p>}
            <p className="flex items-center gap-1.5">{rev.n ? <><Star size={18} className="fill-obra text-obra-ink" aria-hidden />{t.reviews(rev.n, num(loc, Math.round(rev.a * 10) / 10))}</> : <span className="text-mute">{t.noReviews}</span>}</p>
            {seller && <p className="hint">{t.since(day(loc, seller.createdAt))}</p>}<p className="note text-[.95rem]">{l.dealerId ? t.trader : t.privateS}</p>
            {dealer?.status === "verified" && <Link href={`/concesionario/${dealer.slug}`} className="btn btn-line">{t.viewDealer}</Link>}
          </section>
          {live && <AdSlot placement="listing" province={l.province} make={l.make} />}
          <p className="hint">{t.ref} {l.id}. {l.publishedAt && `${t.published} ${day(loc, l.publishedAt)}.`} <Link href={`/denunciar?tipo=listing&id=${l.id}`} className="underline">{t.reportAd}</Link></p>
        </aside>
      </div>
      {rel.length > 0 && <section className="mt-12"><h2 className="mb-4">{t.related}</h2><div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{rel.map((r) => <ListingCard key={r.id} l={r} locale={loc} fav={fav.has(r.id)} />)}</div></section>}
    </div>
  );
}
