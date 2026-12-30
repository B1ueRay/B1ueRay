import type { Metadata } from "next";
import { desc, eq, count } from "drizzle-orm";
import { TrendingDown, TrendingUp } from "lucide-react";
import { RemoveFavorite } from "@/components/account/controls";
import { pageOf, Pager } from "@/components/account/pager";
import { DealTag, specs } from "@/components/listing-card";
import { CompareButton } from "@/components/compare";
import { Empty } from "@/components/ui";
import { db, schema } from "@/db";
import { account } from "@/i18n/account";
import { Link } from "@/i18n/client";
import { getLocale } from "@/i18n/server";
import { day, eur, listingPath, listingTitle } from "@/lib/format";
import { hydrate, isLive } from "@/lib/listings";
import { media } from "@/lib/media";
import { requireUser } from "@/lib/session";
import { provinceName } from "@/data/provinces";

export async function generateMetadata(): Promise<Metadata> { return { title: account[await getLocale()].favorites.title }; }
const SIZE = 24;
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const u = await requireUser(), l = await getLocale(), t = account[l].favorites, page = pageOf((await searchParams).pagina), F = schema.favorites, L = schema.listings;
  const [rows, [{ n }]] = await Promise.all([
    db.select({ f: F, l: L }).from(F).innerJoin(L, eq(L.id, F.listingId)).where(eq(F.userId, u.id)).orderBy(desc(F.createdAt), desc(F.listingId)).limit(SIZE).offset((page - 1) * SIZE),
    db.select({ n: count() }).from(F).where(eq(F.userId, u.id)),
  ]);
  const cars = await hydrate(rows.map((r) => r.l));
  return (
    <div className="grid gap-5"><h1>{t.title}</h1>
      {!n ? <Empty title={t.empty} text={t.emptyText}><Link href="/coches" className="btn btn-main">{t.search}</Link></Empty> : <ul className="grid gap-3">
        {cars.map((c, i) => {
          const f = rows[i].f, diff = c.price - f.priceWhenSaved, live = isLive(c), title = listingTitle(c), sold = c.status === "sold";
          return (
            <li key={c.id} className="panel grid grid-cols-[104px_minmax(0,1fr)] gap-3 !p-3 sm:grid-cols-[180px_minmax(0,1fr)] sm:gap-5 sm:!p-4">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {(live || sold) && c.photos[0] ? <img src={media(c.photos[0].key)} alt="" loading="lazy" className={`aspect-[4/3] w-full rounded object-cover ${live ? "" : "opacity-50 grayscale"}`} /> : <div className="aspect-[4/3] w-full rounded bg-field" />}
              <div className="grid content-start gap-1">
                <h2 className="text-lg leading-snug">{live ? <Link href={listingPath(c)} className="hover:text-via">{title}</Link> : title}</h2>
                {live ? <>
                  <p className="flex flex-wrap items-center gap-2"><span className="text-xl font-black">{eur(l, c.price)}</span><DealTag deal={c.deal} locale={l} /></p>
                  <p className={`flex items-center gap-1.5 text-sm font-bold ${diff < 0 ? "text-ok" : diff > 0 ? "text-bad" : "text-mute"}`}>{diff < 0 ? <TrendingDown size={17} className="flex-none" aria-hidden /> : diff > 0 ? <TrendingUp size={17} className="flex-none" aria-hidden /> : null}{diff ? (diff < 0 ? t.down : t.up)(eur(l, Math.abs(diff))) : t.same}</p>
                  <p className="text-sm text-mute">{[...specs(c, l).slice(0, 4), provinceName(c.province)].join(", ")}</p>
                </> : <p><span className={`tag ${sold ? "tag-via" : ""}`}>{sold ? t.sold : t.gone}</span></p>}
              </div>
              <div className="col-span-2 flex flex-wrap items-center gap-x-3 border-t border-line pt-1 text-sm text-mute sm:col-start-2 sm:col-end-3"><span className="mr-auto w-full pt-1 sm:w-auto sm:pt-0">{t.saved(day(l, f.createdAt))}</span>{live && <CompareButton id={c.id} />}<RemoveFavorite id={c.id} title={title} /></div>
            </li>
          );
        })}
      </ul>}
      <Pager l={l} page={page} pages={Math.ceil(n / SIZE)} href={(p) => `/cuenta/favoritos?pagina=${p}`} />
    </div>
  );
}
