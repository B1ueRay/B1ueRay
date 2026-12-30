import type { Metadata } from "next";
import { cache } from "react";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { BadgeCheck, Star } from "lucide-react";
import { and, desc, eq, gt, isNull, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { provinceName } from "@/data/provinces";
import { dealerDict } from "@/i18n/dealer";
import { Link } from "@/i18n/client";
import { alternates, getLocale } from "@/i18n/server";
import { Pager, pageOf } from "@/components/admin/pager";
import { sellerFacts } from "@/components/dealer/data";
import { DealerLogo } from "@/components/dealer/logo";
import { ListingCard } from "@/components/listing-card";
import { JsonLd } from "@/components/ui";
import { BRAND } from "@/lib/brand";
import { day, num } from "@/lib/format";
import { hydrate } from "@/lib/listings";
import { favSet } from "@/lib/user-data";
const find = cache(async (slug: string) => (await db.query.dealers.findFirst({ where: and(eq(schema.dealers.slug, slug), eq(schema.dealers.status, "verified")) })) ?? null);
type P = { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | undefined>> };
export async function generateMetadata({ params }: P): Promise<Metadata> {
  const d = await find((await params).slug);
  if (!d) return {};
  return { title: `${d.name}, ${d.city}`, description: d.description.slice(0, 160) || undefined, alternates: await alternates(`/concesionario/${d.slug}`) };
}
export default async function Page({ params, searchParams }: P) {
  const d = await find((await params).slug);
  if (!d) notFound();
  const l = await getLocale(), t = dealerDict[l].page, sp = await searchParams, page = pageOf(sp), size = 24, L = schema.listings, R = schema.sellerReviews, U = schema.user, rp = pageOf({ pagina: sp.opiniones }), rs = 10;
  const live = and(eq(L.sellerId, d.ownerId), eq(L.status, "active"), gt(L.expiresAt, new Date()));
  const [rows, facts, favs, reviews] = await Promise.all([
    db.select().from(L).where(live).orderBy(sql`${L.bumpedAt} desc nulls last`, desc(L.id)).limit(size).offset((page - 1) * size).then(hydrate), sellerFacts([d.ownerId]), favSet(),
    db.select({ r: R, author: U.name }).from(R).innerJoin(U, eq(U.id, R.authorId)).where(and(eq(R.sellerId, d.ownerId), isNull(R.hiddenAt))).orderBy(desc(R.id)).limit(rs).offset((rp - 1) * rs),
  ]);
  const f = facts.get(d.ownerId)!, place = `${d.address}, ${d.postalCode} ${d.city}, ${provinceName(d.province)}`, dt = "font-bold", web = d.website && /^https:\/\//.test(d.website) ? d.website : null;
  return (
    <div className="wrap grid gap-8 py-8 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <div className="grid min-w-0 content-start gap-8">
        <header className="flex items-start gap-4"><DealerLogo logoKey={d.logoKey} name={d.name} className="h-20 w-20" />
          <div className="min-w-0"><h1 className="break-words">{d.name}</h1><p className="mt-1 text-mute">{d.city}, {provinceName(d.province)}</p>
            <p className="mt-1 flex flex-wrap gap-x-4 gap-y-1"><span className="inline-flex items-center gap-1 font-bold text-via"><BadgeCheck size={18} aria-hidden />{t.verified}</span>{f.reviews > 0 && <a href="#opiniones" className="inline-flex items-center gap-1 underline"><Star size={18} aria-hidden className="fill-ink" />{t.avg(num(l, f.avg), f.reviews)}</a>}</p></div>
        </header>
        {d.description && <p className="max-w-[70ch] whitespace-pre-line">{d.description}</p>}
        <section><h2 className="mb-4">{t.stock}{f.stock > 0 && ` (${f.stock})`}</h2>{rows.length ? <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{rows.map((x) => <ListingCard key={x.id} l={x} locale={l} fav={favs.has(x.id)} />)}</div> : <p className="text-mute">{t.noStock}</p>}<div className="mt-4"><Pager path={`/concesionario/${d.slug}`} sp={sp} total={f.stock} size={size} /></div></section>
        <section id="opiniones"><h2>{t.reviews}</h2>{f.reviews > 0 && <p className="mt-1 text-lg font-bold">{t.avg(num(l, f.avg), f.reviews)}</p>}
          <details className="mt-2"><summary className="py-1 font-bold text-via">{t.how}</summary><p className="max-w-[70ch]">{t.howText}</p></details>
          {reviews.length ? <ul className="mt-3 grid gap-3">{reviews.map(({ r, author }) => (
            <li key={r.id} className="panel grid gap-2"><p className="flex flex-wrap items-center gap-x-3"><span role="img" aria-label={`${r.rating}/5`} className="inline-flex">{[1, 2, 3, 4, 5].map((n) => <Star key={n} size={18} aria-hidden className={n <= r.rating ? "fill-ink" : "text-mute"} />)}</span><strong>{author.split(" ")[0]}</strong><span className="text-sm text-mute">{t.experience} {day(l, r.experienceDate)}</span></p><p className="whitespace-pre-line">{r.body}</p>{r.reply && <p className="note"><strong>{t.reply}: </strong>{r.reply}</p>}<Link href={`/denunciar?tipo=review&id=${r.id}`} className="justify-self-start text-sm text-mute underline">{t.report}</Link></li>))}</ul> : <p className="mt-2 text-mute">{t.noReviews}</p>}
          {f.reviews > rs && <nav className="mt-3 flex gap-2">{Array.from({ length: Math.min(20, Math.ceil(f.reviews / rs)) }, (_, i) => <Link key={i} href={`/concesionario/${d.slug}?opiniones=${i + 1}#opiniones`} aria-current={rp === i + 1 ? "page" : undefined} className={`btn ${rp === i + 1 ? "btn-main" : "btn-line"}`}>{i + 1}</Link>)}</nav>}
        </section>
      </div>
      <aside className="grid content-start gap-4">
        {d.hours && <section className="panel"><h2 className="text-lg">{t.hours}</h2><p className="mt-1 whitespace-pre-line">{d.hours}</p></section>}
        <section className="panel grid gap-3"><h2 className="text-lg">{t.identity}</h2>
          <dl className="grid gap-2 break-words"><div><dt className={dt}>{t.legalName}</dt><dd>{d.legalName}</dd></div><div><dt className={dt}>{t.nif}</dt><dd>{d.nif}</dd></div>{d.registry && <div><dt className={dt}>{t.registry}</dt><dd>{d.registry}</dd></div>}<div><dt className={dt}>{t.address}</dt><dd>{place}</dd></div><div><dt className={dt}>{t.phone}</dt><dd><a href={`tel:${d.phone}`} className="underline">{d.phone}</a></dd></div><div><dt className={dt}>{t.email}</dt><dd><a href={`mailto:${d.email}`} className="underline">{d.email}</a></dd></div>{web && <div><dt className={dt}>{t.web}</dt><dd><a href={web} rel="nofollow noopener" target="_blank" className="underline">{new URL(web).hostname}</a></dd></div>}</dl>
          <p>{t.consumer}</p>{d.selfCertifiedAt && <p className="hint">{t.certified}</p>}<p className="hint">{t.verifiedHow(day(l, d.createdAt))}</p><Link href={`/denunciar?tipo=dealer&id=${d.id}`} className="justify-self-start text-sm text-mute underline">{t.report}</Link>
        </section>
      </aside>
      <JsonLd nonce={(await headers()).get("x-nonce") ?? undefined} data={{ "@context": "https://schema.org", "@type": "AutoDealer", name: d.name, url: `${BRAND.url}/concesionario/${d.slug}`, telephone: d.phone, address: { "@type": "PostalAddress", streetAddress: d.address, postalCode: d.postalCode, addressLocality: d.city, addressRegion: provinceName(d.province), addressCountry: "ES" } }} />
    </div>
  );
}
