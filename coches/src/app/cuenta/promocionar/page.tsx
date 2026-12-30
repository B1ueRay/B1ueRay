import type { Metadata } from "next";
import { and, desc, eq, gt } from "drizzle-orm";
import { db, schema } from "@/db";
import { getLocale } from "@/i18n/server";
import { Link } from "@/i18n/client";
import { pay } from "@/i18n/pay";
import { Empty } from "@/components/ui";
import { Photo } from "@/components/listing-card";
import { PayForm } from "@/components/pay/pay-form";
import { day, eur, eurCents, listingTitle } from "@/lib/format";
import { hydrate } from "@/lib/listings";
import { paymentProvider } from "@/lib/payments";
import { PRODUCTS } from "@/lib/products";
import { myDealer, requireUser } from "@/lib/session";
export const generateMetadata = async (): Promise<Metadata> => ({ title: pay[await getLocale()].promoTitle, robots: { index: false } });
export default async function Page({ searchParams }: { searchParams: Promise<{ anuncio?: string; producto?: string }> }) {
  const u = await requireUser(), l = await getLocale(), t = pay[l], sp = await searchParams, L = schema.listings, now = new Date();
  const ads = await hydrate(await db.select().from(L).where(and(eq(L.sellerId, u.id), eq(L.status, "active"), gt(L.expiresAt, now))).orderBy(desc(L.publishedAt)).limit(150));
  const ad = ads.find((a) => String(a.id) === sp.anuncio) ?? (ads.length === 1 ? ads[0] : undefined), dealer = await myDealer(u.id), provider = paymentProvider();
  if (!ads.length) return <><h1 className="mb-5">{t.promoTitle}</h1><Empty title={t.noAds} text={t.noAdsText}><Link href="/cuenta" className="btn btn-main">{t.myAds}</Link></Empty></>;
  const end = ad && [ad.topUntil, ad.highlightUntil, ad.homeUntil].filter((d): d is Date => !!d && d > now).sort((a, b) => +b - +a)[0];
  return (
    <div className="grid max-w-3xl gap-5">
      <div><h1>{t.promoTitle}</h1><p className="mt-2 text-mute">{t.promoText} {t.labelled} <Link href="/como-ordenamos" className="underline">{t.ranking}</Link>.</p></div>
      {provider === "demo" && <p className="note note-obra">{t.demoNote}</p>}
      {!ad ? (
        <section><h2 className="mb-3">{t.chooseAd}</h2><ul className="grid gap-2">{ads.map((a) => <li key={a.id}><Link href={`/cuenta/promocionar?anuncio=${a.id}`} className="flex items-center gap-3 rounded-box border border-line bg-paper p-2 hover:border-via"><Photo l={a} className="h-16 w-20 rounded" /><span className="min-w-0"><strong className="block truncate">{listingTitle(a)}</strong>{eur(l, a.price)}</span></Link></li>)}</ul></section>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-3 rounded-box border border-line bg-paper p-2"><Photo l={ad} className="h-16 w-20 rounded" /><span className="min-w-0 flex-1 basis-40"><strong className="block">{listingTitle(ad)}</strong>{eur(l, ad.price)}</span>{ads.length > 1 && <Link href="/cuenta/promocionar" className="btn btn-text">{t.change}</Link>}</div>
          {end && <p className="note">{t.current} {t.until(day(l, end))}. {t.stack}</p>}
          <PayForm disabled={!provider} consumer={!dealer} listingId={ad.id} selected={sp.producto} options={PRODUCTS.filter((p) => p.kind === "listing").map((p) => ({ id: p.id, name: p.name[l], text: p.text[l], days: p.days, price: eurCents(l, p.cents), priceNote: t.vat }))} />
        </>
      )}
    </div>
  );
}
