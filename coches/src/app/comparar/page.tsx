import type { Metadata } from "next";
import type { ReactNode } from "react";
import { and, eq, gt, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { DealTag, Photo } from "@/components/listing-card";
import { OpenSaved, RemoveButton } from "@/components/content/compare-client";
import { first, ToolPage, type SP } from "@/components/tools/page";
import { BadgeChip, Empty } from "@/components/ui";
import { provinceName } from "@/data/provinces";
import { Link } from "@/i18n/client";
import { content } from "@/i18n/content";
import { label, labels } from "@/i18n/labels";
import { alternates, getLocale } from "@/i18n/server";
import { day, eur, listingPath, listingTitle, num } from "@/lib/format";
import { hydrate, type CardListing } from "@/lib/listings";
export async function generateMetadata({ searchParams }: { searchParams: SP }): Promise<Metadata> {
  const t = content[await getLocale()].compare;
  return { title: t.title, description: t.intro, alternates: await alternates("/comparar"), ...((await searchParams).ids && { robots: { index: false } }) };
}
/** Cells that hold the best value, or none when all are equal. */
const best = (v: (number | null)[], dir: "min" | "max") => { const n = v.filter((x): x is number => x != null); if (n.length < 2 || new Set(n).size < 2) return v.map(() => false); const b = Math[dir](...n); return v.map((x) => x === b); };
export default async function Page({ searchParams }: { searchParams: SP }) {
  const raw = first((await searchParams).ids, /^[\d,]{1,60}$/), l = await getLocale(), t = content[l].compare, d = labels[l];
  const ids = [...new Set((raw ?? "").split(",").map(Number).filter((n) => n > 0 && n <= 2147483647))].slice(0, 4), L = schema.listings;
  const rows = ids.length ? await db.select().from(L).where(and(inArray(L.id, ids), eq(L.status, "active"), gt(L.expiresAt, new Date()))).then(hydrate) : [];
  const cars = ids.flatMap((id) => rows.find((r) => r.id === id) ?? []), gone = ids.length - cars.length;
  if (!cars.length) return <ToolPage title={t.title} intro={t.intro}>{raw === undefined && <OpenSaved />}{gone > 0 && <p className="note mb-4">{t.gone(gone)}</p>}<Empty title={t.empty} text={t.emptyText}><Link href="/coches" className="btn btn-main">{t.browse}</Link></Empty></ToolPage>;
  const na = <span className="text-mute">{t.none}</span>, or = (v: ReactNode) => v || na;
  const flags = { price: best(cars.map((c) => c.price), "min"), km: best(cars.map((c) => c.km), "min"), year: best(cars.map((c) => c.year), "max") };
  const row = (name: string, f: (c: CardListing) => ReactNode, win?: boolean[]): { name: string; cells: ReactNode[]; win?: boolean[] } | null => {
    const cells = cars.map(f);
    return cells.every((x) => x == null || x === "") ? null : { name, cells: cells.map(or), win };
  };
  const table = [
    row(t.price, (c) => <strong className="text-lg">{eur(l, c.price)}</strong>, flags.price), row(t.market, (c) => (c.deal ? <DealTag deal={c.deal} locale={l} /> : <span className="text-mute">{t.noData}</span>)),
    row(t.year, (c) => String(c.year), flags.year), row(t.km, (c) => `${num(l, c.km)} km`, flags.km), row(t.condition, (c) => label(d.condition, c.condition)), row(t.fuel, (c) => label(d.fuel, c.fuel)), row(t.transmission, (c) => label(d.transmission, c.transmission)),
    row(t.body, (c) => label(d.body, c.body)), row(t.power, (c) => c.powerCv && `${c.powerCv} ${t.hp}`), row(t.cc, (c) => c.displacement && `${num(l, c.displacement)} cm³`), row(t.badge, (c) => c.badge && (c.badge === "none" ? label(d.badge, "none") : <BadgeChip value={c.badge} title={label(d.badge, c.badge)} />)),
    row(t.consumption, (c) => c.consumption && `${num(l, c.consumption)} ${c.fuel === "electrico" ? "kWh" : "l"}/100 km`), row(t.range, (c) => c.rangeKm && `${c.rangeKm} km`), row(t.itv, (c) => c.itvUntil && day(l, c.itvUntil)), row(t.owners, (c) => c.owners && String(c.owners)),
    row(t.warranty, (c) => c.warrantyMonths && t.months(c.warrantyMonths)), row(t.seller, (c) => c.dealer ? c.dealer.name : d.seller.particular), row(t.province, (c) => provinceName(c.province)),
    row(t.equipment, (c) => c.equipment.length ? <ul className="grid gap-1 text-sm">{c.equipment.map((e) => <li key={e}>{label(d.equip, e)}</li>)}</ul> : null),
  ].filter((x) => x != null);
  const head = "sticky left-0 z-10 w-28 bg-white text-left align-top font-bold sm:w-44";
  return (
    <ToolPage title={t.title} intro={t.intro}>
      {gone > 0 && <p className="note mb-4">{t.gone(gone)}</p>}
      {cars.length === 1 && <p className="note mb-4">{t.one} <Link href="/coches" className="underline">{t.browse}</Link></p>}
      <div className="relative overflow-x-auto rounded-box border border-line bg-white [&_.tag]:whitespace-normal" tabIndex={0} role="group" aria-label={t.title}>
        <table className="w-full table-fixed border-collapse" style={{ minWidth: `calc(7rem + ${cars.length} * 11rem)` }}>
          <thead><tr><th className={`${head} p-3`}><span className="sr-only">{t.title}</span></th>{cars.map((c) => <th key={c.id} scope="col" className="p-3 text-left align-top font-normal">
            <Link href={listingPath(c)} className="grid gap-2"><Photo l={c} className="aspect-[4/3] w-full rounded-md object-cover" alt="" /><span className="font-bold leading-snug text-via hover:underline">{listingTitle(c)}</span></Link>
            <RemoveButton id={c.id} rest={cars.filter((x) => x.id !== c.id).map((x) => x.id)} name={listingTitle(c)} /></th>)}</tr></thead>
          <tbody>{table.map((r) => <tr key={r.name} className="border-t border-line"><th scope="row" className={`${head} p-3 text-sm`}>{r.name}</th>{r.cells.map((x, i) => <td key={cars[i].id} className={`break-words p-3 align-top ${r.win?.[i] ? "bg-ok-soft" : ""}`}>{x}{r.win?.[i] && <span className="mt-0.5 block text-sm font-bold text-ok">{t.best}</span>}</td>)}</tr>)}</tbody>
        </table>
      </div>
    </ToolPage>
  );
}
