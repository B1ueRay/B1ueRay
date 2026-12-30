import type { Metadata } from "next";
import { and, count, desc, eq, gte, inArray, sql } from "drizzle-orm";
import { AdActions } from "@/components/account/ad-actions";
import { pageOf, Pager } from "@/components/account/pager";
import { ViewsChart } from "@/components/account/views-chart";
import { DealTag } from "@/components/listing-card";
import { Empty } from "@/components/ui";
import { db, schema } from "@/db";
import { account } from "@/i18n/account";
import { Link } from "@/i18n/client";
import { label, labels } from "@/i18n/labels";
import { getLocale } from "@/i18n/server";
import { day, eur, listingPath, listingTitle, num } from "@/lib/format";
import { adLimit, adsUsed, OWNER_DELETED } from "@/lib/listing-core";
import { canRenew, effectiveStatus } from "@/lib/listing-rules";
import { hydrate } from "@/lib/listings";
import { media } from "@/lib/media";
import { myDealer, requireUser } from "@/lib/session";

export async function generateMetadata(): Promise<Metadata> { return { title: account[await getLocale()].ads.title }; }
const STATUSES = ["active", "pending", "draft", "paused", "expired", "sold", "rejected", "removed"], SIZE = 15;
const L = schema.listings, S = schema.listingStats;
const statusSql = sql<string>`case when ${L.status} = 'active' and (${L.expiresAt} is null or ${L.expiresAt} <= now()) then 'expired' else ${L.status} end`;
const tone: Record<string, string> = { active: "tag-ok", pending: "tag-via", rejected: "tag-bad", removed: "tag-bad", expired: "tag-bad" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const u = await requireUser(), l = await getLocale(), t = account[l].ads, sp = await searchParams;
  const estado = STATUSES.includes(String(sp.estado)) ? String(sp.estado) : "", page = pageOf(sp.pagina);
  // Ads the seller deleted but that keep other people's chats are not theirs to manage any more
  const mine = and(eq(L.sellerId, u.id), sql`not (${L.status} = 'removed' and coalesce(${L.statusReason}, '') = ${OWNER_DELETED})`);
  const [counts, dealer, used] = await Promise.all([db.select({ s: statusSql, n: count() }).from(L).where(mine).groupBy(sql`1`), myDealer(u.id), adsUsed(u.id)]);
  const total = counts.reduce((a, c) => a + c.n, 0), shown = estado ? (counts.find((c) => c.s === estado)?.n ?? 0) : total, limit = adLimit(dealer);
  const rows = await hydrate(await db.select().from(L).where(and(mine, estado ? sql`${statusSql} = ${estado}` : undefined)).orderBy(desc(L.updatedAt), desc(L.id)).limit(SIZE).offset((page - 1) * SIZE));
  const ids = rows.map((r) => r.id), days = Array.from({ length: 30 }, (_, i) => new Date(Date.now() - (29 - i) * 864e5).toISOString().slice(0, 10));
  const [stats, chats, favs] = ids.length ? await Promise.all([
    db.select().from(S).where(and(inArray(S.listingId, ids), gte(S.day, days[0]))),
    db.select({ id: schema.conversations.listingId, n: count() }).from(schema.conversations).where(inArray(schema.conversations.listingId, ids)).groupBy(schema.conversations.listingId),
    db.select({ id: schema.favorites.listingId, n: count() }).from(schema.favorites).where(inArray(schema.favorites.listingId, ids)).groupBy(schema.favorites.listingId),
  ]) : [[], [], []];
  const tab = (s: string, name: string, n: number) => <li key={s || "all"} className="flex-none"><Link href={s ? `/cuenta?estado=${s}` : "/cuenta"} aria-current={estado === s ? "page" : undefined} className={`inline-flex min-h-11 items-center gap-1.5 rounded border-2 px-3 pt-0.5 font-bold ${estado === s ? "border-via bg-via text-white" : "border-line bg-paper hover:border-via"}`}>{name} <span className="font-normal">{n}</span></Link></li>;
  return (
    <div className="grid gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3"><h1>{t.title}</h1>{total > 0 && <Link href="/publicar" className="btn btn-obra">{t.new}</Link>}</div>
      {sp.enviado === "1" && <p className="note note-ok" role="status">{t.sent}</p>}
      {total === 0 ? <Empty title={t.empty} text={t.emptyText}><Link href="/publicar" className="btn btn-obra">{t.new}</Link></Empty> : <>
        <p className="text-mute">{t.usage(used, limit)}{dealer && used >= limit * 0.8 && <> <Link href="/cuenta/concesionario" className="font-bold text-via underline">{t.morePlan}</Link></>}</p>
        <ul className="-mx-4 flex gap-2 overflow-x-auto px-4 py-1">{tab("", t.all, total)}{STATUSES.filter((s) => s === estado || counts.some((c) => c.s === s)).map((s) => tab(s, label(labels[l].status, s), counts.find((c) => c.s === s)?.n ?? 0))}</ul>
        {!rows.length && <p className="panel">{t.none}</p>}
        <ul className="grid gap-4">
          {rows.map((r) => {
            const st = effectiveStatus(r), title = r.make ? listingTitle(r) : t.untitled, live = !["draft", "pending", "rejected"].includes(st) || r.views > 0;
            const nums = [[t.views, r.views], [t.phone, r.phoneViews], [t.chats, chats.find((c) => c.id === r.id)?.n ?? 0], [t.favs, favs.find((c) => c.id === r.id)?.n ?? 0]] as const;
            const when = st === "active" && r.expiresAt ? t.until(day(l, r.expiresAt)) : st === "expired" && r.expiresAt ? t.expired(day(l, r.expiresAt)) : st === "sold" && r.soldAt ? t.soldOn(day(l, r.soldAt)) : "";
            return (
              <li key={r.id} className="panel grid gap-4 !p-4">
                <div className="grid grid-cols-[96px_minmax(0,1fr)] gap-3 sm:grid-cols-[150px_minmax(0,1fr)] sm:gap-4">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {r.photos[0] ? <img src={media(r.photos[0].key)} alt="" className="aspect-[4/3] w-full rounded object-cover" loading="lazy" /> : <div className="aspect-[4/3] w-full rounded bg-field" />}
                  <div className="grid content-start gap-1.5">
                    <p className="flex flex-wrap items-center gap-2"><span className={`tag ${tone[st] ?? ""}`}>{label(labels[l].status, st)}</span>{when && <span className="text-sm text-mute">{when}</span>}</p>
                    <h2 className="text-lg leading-snug">{title}{r.year > 0 && <span className="font-semibold text-mute"> {r.year}</span>}</h2>
                    <p className="flex flex-wrap items-center gap-2">{r.price > 0 && <span className="text-xl font-black">{eur(l, r.price)}</span>}{st === "active" && <DealTag deal={r.deal} locale={l} />}</p>
                  </div>
                </div>
                {(st === "rejected" || st === "removed") && <div className="note note-bad">{r.statusReason && <p><strong>{t.reason}:</strong> {r.statusReason}</p>}<Link href="/cuenta/decisiones" className="inline-block py-1 font-bold underline">{t.appeal}</Link></div>}
                {live && <dl className="grid grid-cols-2 gap-x-6 gap-y-1 border-y border-line py-3 sm:grid-cols-4">{nums.map(([n, v]) => <div key={n} className="flex items-baseline justify-between gap-2 sm:block"><dt className="text-sm text-mute">{n}</dt><dd className="text-lg font-extrabold">{num(l, v)}</dd></div>)}</dl>}
                {live && <details><summary className="py-1 font-bold text-via">{t.chart}</summary><div className="pt-2"><ViewsChart locale={l} data={days.map((d) => ({ day: d, views: stats.find((s) => s.listingId === r.id && s.day === d)?.views ?? 0 }))} /></div></details>}
                <AdActions id={r.id} status={st} renewable={canRenew(r)} viewHref={listingPath(r)} />
              </li>
            );
          })}
        </ul>
        <Pager l={l} page={page} pages={Math.ceil(shown / SIZE)} href={(n) => `/cuenta?${estado ? `estado=${estado}&` : ""}pagina=${n}`} />
      </>}
    </div>
  );
}
