import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import { AdSlot } from "@/components/ad-slot";
import { FilterBar } from "@/components/browse/filters";
import { SaveSearch } from "@/components/browse/save-search";
import { ListingCard } from "@/components/listing-card";
import { Empty } from "@/components/ui";
import { CATALOG, findMake, findModel } from "@/data/catalog";
import { provinceName } from "@/data/provinces";
import { Link } from "@/i18n/client";
import { alternates, getLocale, lp } from "@/i18n/server";
import type { Locale } from "@/i18n";
import { browse } from "@/i18n/browse";
import { common } from "@/i18n/common";
import { labels } from "@/i18n/labels";
import { num } from "@/lib/format";
import { searchListings } from "@/lib/listings";
import { countActive, filtersToPath, parseFilters, type Filters } from "@/lib/search";
import { currentUser } from "@/lib/session";
import { favSet } from "@/lib/user-data";

type P = { params: Promise<{ category: string; path?: string[] }>; searchParams: Promise<Record<string, string | string[] | undefined>> };
const load = async (p: P) => { const { category, path = [] } = await p.params; return parseFilters(category, path, await p.searchParams); };
function heading(l: Locale, f: Filters) {
  const t = browse[l], mk = f.make && findMake(f.category, f.make)?.name, md = f.make && f.model && findModel(f.category, f.make, f.model)?.name;
  const name = [mk, md].filter(Boolean).join(" ") || labels[l].category[f.category];
  const s = l === "en" ? `${t.used} ${name}` : `${name} ${t.used}`, full = f.province ? (l === "ru" ? `${s}: ${provinceName(f.province)}` : `${s} ${t.inP} ${provinceName(f.province)}`) : s;
  return full[0].toUpperCase() + full.slice(1);
}
export async function generateMetadata(p: P): Promise<Metadata> {
  const f = await load(p), l = await getLocale();
  if (!f) return {};
  // Index only category/make/model/province pages; free combinations of filters are noise for search engines
  const base = filtersToPath({ category: f.category, make: f.make, model: f.model, province: f.province });
  return { title: heading(l, f), alternates: await alternates(base), robots: countActive(f) > (f.province ? 1 : 0) || f.sort !== "relevancia" ? { index: false, follow: true } : undefined };
}
export default async function Results(p: P) {
  const f = await load(p);
  if (!f) notFound();
  if ((await p.searchParams).marca) permanentRedirect(await lp(filtersToPath(f)));
  const l = await getLocale(), t = browse[l], c = common[l];
  const [{ items, total, pages }, fav, u] = await Promise.all([searchListings(f), favSet(), currentUser()]);
  const h = heading(l, f), path = filtersToPath({ ...f, page: 1 });
  return (
    <div className="wrap py-6">
      <nav aria-label="Breadcrumb" className="mb-2 flex flex-wrap gap-x-2 text-mute"><Link href={`/${f.category}`} className="underline underline-offset-3">{labels[l].category[f.category]}</Link>{f.make && <><span aria-hidden>/</span><Link href={`/${f.category}/${f.make}`} className="underline underline-offset-3">{findMake(f.category, f.make)?.name}</Link></>}{f.model && <><span aria-hidden>/</span><span>{findModel(f.category, f.make!, f.model)?.name}</span></>}</nav>
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3"><div><h1>{h}</h1><p className="mt-1 text-mute" role="status">{total === 1 ? t.oneResult : t.results(num(l, total))}</p></div><SaveSearch path={path} name={h} loggedIn={!!u} /></div>
      <FilterBar filters={f} makes={CATALOG} total={total}>
        {items.length ? <div className="grid gap-4">{items.map((x, i) => <div key={x.id} className="grid gap-4"><ListingCard l={x} locale={l} fav={fav.has(x.id)} layout="row" eager={i < 2} />{i === 3 && <AdSlot placement="results" province={f.province} make={f.make} />}</div>)}</div>
          : <Empty title={t.emptyT} text={t.emptyX}><Link href={`/${f.category}`} className="btn btn-main">{t.clear}</Link></Empty>}
        {pages > 1 && <nav className="mt-6 flex items-center justify-between gap-3" aria-label={t.page(f.page, pages)}>{f.page > 1 ? <Link rel="prev" className="btn btn-line" href={filtersToPath({ ...f, page: f.page - 1 })}>{c.prev}</Link> : <span />}<span>{t.page(f.page, pages)}</span>{f.page < pages ? <Link rel="next" className="btn btn-line" href={filtersToPath({ ...f, page: f.page + 1 })}>{c.next}</Link> : <span />}</nav>}
        <p className="mt-6"><Link href="/como-ordenamos" className="text-via underline underline-offset-3">{t.sortWhy}</Link></p>
      </FilterBar>
    </div>
  );
}
