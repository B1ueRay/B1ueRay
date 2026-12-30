import { BadgeCheck, MapPin } from "lucide-react";
import { Link } from "@/i18n/client";
import { common } from "@/i18n/common";
import { label, labels } from "@/i18n/labels";
import type { Locale } from "@/i18n";
import type { CardListing } from "@/lib/listings";
import { eur, listingPath, listingTitle, num } from "@/lib/format";
import { media } from "@/lib/media";
import { provinceName } from "@/data/provinces";
import { BadgeChip } from "./ui";
import { FavButton } from "./fav-button";
import { CompareButton } from "./compare";

export function Photo({ l, className = "", eager = false, alt }: { l: CardListing; className?: string; eager?: boolean; alt?: string }) {
  const p = l.photos[0];
  // eslint-disable-next-line @next/next/no-img-element
  return p ? <img src={media(p.key)} alt={alt ?? ""} width={560} height={420} loading={eager ? "eager" : "lazy"} decoding="async" className={`object-cover ${className}`} /> : <div className={`bg-line ${className}`} />;
}
export function DealTag({ deal, locale }: { deal: string | null; locale: Locale }) {
  if (!deal) return null;
  return <span className={`tag ${deal === "great" || deal === "good" ? "tag-ok" : deal === "high" ? "tag-bad" : ""}`}>{label(labels[locale].deal, deal)}</span>;
}
export const specs = (l: CardListing, locale: Locale) => [String(l.year), `${num(locale, l.km)} km`, label(labels[locale].fuel, l.fuel), label(labels[locale].transmission, l.transmission), l.powerCv ? `${l.powerCv} ${locale === "en" ? "hp" : locale === "ru" ? "л.с." : "CV"}` : ""].filter(Boolean);

/** row = search results; tile = home, favourites and related */
export function ListingCard({ l, locale, fav, layout = "tile", eager }: { l: CardListing; locale: Locale; fav: boolean; layout?: "row" | "tile"; eager?: boolean }) {
  const t = common[locale], now = new Date(), row = layout === "row";
  const sponsored = !!l.topUntil && l.topUntil > now, hi = !!l.highlightUntil && l.highlightUntil > now;
  return (
    <article className={`relative grid overflow-hidden rounded-box border bg-paper ${hi ? "border-obra ring-2 ring-obra" : "border-line"} ${row ? "sm:grid-cols-[minmax(220px,300px)_1fr]" : "grid-rows-[auto_1fr]"}`}>
      <div className={`relative ${row ? "aspect-[4/3] sm:aspect-auto sm:min-h-52" : "aspect-[4/3]"}`}>
        <Photo l={l} eager={eager} className="absolute inset-0 h-full w-full" />
        {(sponsored || hi) && <span className="tag tag-obra absolute left-2 top-2">{t.sponsored}</span>}
        <div className="absolute right-2 top-2 z-10"><FavButton id={l.id} initial={fav} /></div>
      </div>
      <div className="flex flex-col gap-2 p-4">
        <h3 className="text-[1.075rem] leading-snug"><Link href={listingPath(l)} className="after:absolute after:inset-0 hover:text-via">{listingTitle(l)}</Link></h3>
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1"><span className="text-2xl font-black leading-none">{eur(locale, l.price)}</span><DealTag deal={l.deal} locale={locale} /></p>
        <ul className="flex flex-wrap gap-x-4 gap-y-0.5 text-[.95rem]">{specs(l, locale).map((s) => <li key={s}>{s}</li>)}</ul>
        {row && l.description && <p className="line-clamp-2 hidden text-[.95rem] text-mute md:block">{l.description}</p>}
        <div className="mt-auto flex flex-wrap items-center gap-x-3 gap-y-1 pt-1 text-sm text-mute">
          <BadgeChip value={l.badge} title={label(labels[locale].badge, l.badge)} />
          <span className="inline-flex items-center gap-1"><MapPin size={15} aria-hidden />{provinceName(l.province)}</span>
          <span className="inline-flex items-center gap-1">{l.dealer ? <>{l.dealer.status === "verified" && <BadgeCheck size={15} className="text-via" aria-hidden />}{l.dealer.name}</> : labels[locale].seller.particular}</span>
          {row && <span className="relative z-10 ml-auto"><CompareButton id={l.id} /></span>}
        </div>
      </div>
    </article>
  );
}
