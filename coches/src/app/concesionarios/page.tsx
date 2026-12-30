import type { Metadata } from "next";
import { MapPin, Star } from "lucide-react";
import { and, asc, count, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { isProvince, PROVINCES, provinceName } from "@/data/provinces";
import { dealerDict } from "@/i18n/dealer";
import { localePath } from "@/i18n";
import { Link } from "@/i18n/client";
import { alternates, getLocale } from "@/i18n/server";
import { Pager, pageOf } from "@/components/admin/pager";
import { sellerFacts } from "@/components/dealer/data";
import { DealerLogo } from "@/components/dealer/logo";
import { Empty } from "@/components/ui";
import { num } from "@/lib/format";
type SP = Promise<Record<string, string | undefined>>;
export async function generateMetadata({ searchParams }: { searchParams: SP }): Promise<Metadata> {
  const t = dealerDict[await getLocale()].dir, p = (await searchParams).provincia, ok = isProvince(p);
  return { title: ok ? t.in(provinceName(p)) : t.title, description: t.intro, alternates: await alternates(ok ? `/concesionarios?provincia=${p}` : "/concesionarios") };
}
export default async function Page({ searchParams }: { searchParams: SP }) {
  const l = await getLocale(), t = dealerDict[l].dir, sp = await searchParams, prov = isProvince(sp.provincia) ? sp.provincia : undefined, page = pageOf(sp), size = 24, D = schema.dealers;
  const w = and(eq(D.status, "verified"), prov ? eq(D.province, prov) : undefined);
  const [rows, [{ n }]] = await Promise.all([db.select().from(D).where(w).orderBy(asc(D.name), asc(D.id)).limit(size).offset((page - 1) * size), db.select({ n: count() }).from(D).where(w)]);
  const facts = await sellerFacts(rows.map((d) => d.ownerId));
  return (
    <div className="wrap grid gap-6 py-8">
      <div><h1>{prov ? t.in(provinceName(prov)) : t.title}</h1><p className="mt-2 text-mute">{t.intro}</p></div>
      <form action={localePath(l, "/concesionarios")} className="flex flex-wrap items-end gap-3">
        <div className="field min-w-0 flex-1 basis-56 sm:max-w-xs"><label htmlFor="prov">{t.province}</label><select id="prov" name="provincia" className="input" defaultValue={prov ?? ""}><option value="">{t.all}</option>{PROVINCES.map(([s, name]) => <option key={s} value={s}>{name}</option>)}</select></div>
        <button className="btn btn-main">{t.filter}</button>
      </form>
      {rows.length ? (
        <ul className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">{rows.map((d) => { const f = facts.get(d.ownerId)!; return (
          <li key={d.id} className="panel relative flex gap-4 hover:border-via">
            <DealerLogo logoKey={d.logoKey} name={d.name} />
            <div className="min-w-0"><h2 className="text-lg"><Link href={`/concesionario/${d.slug}`} className="after:absolute after:inset-0">{d.name}</Link></h2>
              <p className="flex items-center gap-1 text-mute"><MapPin size={16} aria-hidden />{d.city === provinceName(d.province) ? d.city : `${d.city}, ${provinceName(d.province)}`}</p>
              <p className="mt-1 font-bold">{t.stock(f.stock)}</p>{f.reviews > 0 && <p className="flex items-center gap-1"><Star size={16} aria-hidden className="fill-ink" />{t.rating(num(l, f.avg), f.reviews)}</p>}</div>
          </li>); })}</ul>
      ) : <Empty title={t.empty} text={t.emptyText}><Link href="/profesionales" className="btn btn-main">{t.join}</Link></Empty>}
      <Pager path="/concesionarios" sp={sp} total={n} size={size} />
      {rows.length > 0 && <p><Link href="/profesionales" className="underline">{t.join}</Link></p>}
    </div>
  );
}
