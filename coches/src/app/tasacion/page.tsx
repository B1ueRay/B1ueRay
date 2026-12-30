import type { Metadata } from "next";
import { and, between, eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { ListingCard } from "@/components/listing-card";
import { ValuationForm } from "@/components/content/model-picker";
import { first, ToolPage, type SP } from "@/components/tools/page";
import { FUELS, findMake, findModel, isCategory, type Category } from "@/data/catalog";
import { Link } from "@/i18n/client";
import { content } from "@/i18n/content";
import { alternates, getLocale } from "@/i18n/server";
import { eur } from "@/lib/format";
import { estimate, hydrate, where } from "@/lib/listings";
import { MIN_SAMPLE } from "@/lib/pricing";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { parseFilters } from "@/lib/search";
import { favSet } from "@/lib/user-data";
export async function generateMetadata(): Promise<Metadata> {
  const t = content[await getLocale()].valuation;
  return { title: t.title, description: t.intro, alternates: await alternates("/tasacion") };
}
export default async function Page({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams, l = await getLocale(), t = content[l].valuation, now = new Date().getFullYear();
  const c = first(sp.tipo, /^[a-z]+$/), category: Category = c && isCategory(c) ? c : "coches";
  const mk = first(sp.marca, /^[a-z0-9-]{1,60}$/), make = mk && findMake(category, mk) ? mk : "", md = first(sp.modelo, /^[a-z0-9-]{1,60}$/), model = make && md && findModel(category, make, md) ? md : "";
  const ys = first(sp.anio, /^\d{4}$/), year = ys && +ys >= 1950 && +ys <= now + 1 ? +ys : 0, ks = first(sp.km, /^\d{1,7}$/), fuel = FUELS.find((x) => x === first(sp.combustible, /^[a-z]+$/));
  const asked = mk != null || md != null || ys != null, ready = !!(make && model && year && ks);
  const ip = ready ? await clientIp() : "", allowed = !ready || (await rateLimit(`valuation:${ip}`, ip === "direct" ? 600 : 40, 600));
  const car = { category, make, model, year, km: Number(ks ?? 0), fuel };
  const L = schema.listings, show = ready && allowed;
  const [est, near, fav] = show ? await Promise.all([
    estimate(car),
    db.select().from(L).where(and(where(parseFilters(category, [make, model], {})!), between(L.year, year - 3, year + 3), eq(L.needsRepair, false))).orderBy(sql`abs(${L.year} - ${year}) * 15000 + abs(${L.km} - ${car.km})`).limit(6).then(hydrate), favSet(),
  ]) : [null, [], new Set<number>()];
  const name = `${findMake(category, make)?.name} ${findModel(category, make, model)?.name}, ${year}`;
  return (
    <ToolPage title={t.title} intro={t.intro}>
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <ValuationForm key={JSON.stringify(car)} year={now} error={asked && !ready} initial={{ category, make, model, year: year ? String(year) : "", km: ks ?? "", fuel: fuel ?? "" }} />
        <div id="resultado" className="grid scroll-mt-4 gap-4">
          {!allowed && <p className="note note-bad" role="alert">{t.tooMany}</p>}
          {show && est && <>
            <section className="sign"><div className="sign-in"><h2 className="text-base font-semibold">{name}</h2><p className="mt-3 font-semibold">{t.result}</p><p className="text-[clamp(2.2rem,1.5rem+3vw,3.6rem)] font-black leading-none">{eur(l, est.price)}</p><p className="mt-3 text-lg font-bold">{t.range(eur(l, est.low), eur(l, est.high))}</p><p className="mt-1">{t.sample(est.sample)}</p></div></section>
            <p className="text-mute">{t.note} <Link href="/como-calculamos-el-precio" className="text-via underline underline-offset-3">{t.how}</Link></p>
          </>}
          {show && !est && <section className="note note-obra"><h2 className="text-lg">{t.few}</h2><p className="mt-1">{t.fewText(MIN_SAMPLE)} <Link href="/como-calculamos-el-precio" className="underline">{t.how}</Link></p></section>}
          {show && <Link href="/publicar" className="btn btn-obra justify-self-start">{t.cta}</Link>}
        </div>
      </div>
      {show && <section className="mt-12"><h2 className="mb-4">{t.similar}</h2>{near.length ? <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{near.map((x) => <ListingCard key={x.id} l={x} locale={l} fav={fav.has(x.id)} />)}</div> : <p className="text-mute">{t.noSimilar}</p>}</section>}
    </ToolPage>
  );
}
