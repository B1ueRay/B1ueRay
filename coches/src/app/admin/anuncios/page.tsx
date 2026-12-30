import type { Metadata } from "next";
import { and, asc, count, desc, eq, ilike, ne, or, sql } from "drizzle-orm";
import { Pager, pageOf } from "@/components/admin/pager";
import { SearchBox, Tabs } from "@/components/admin/parts";
import { Photo } from "@/components/listing-card";
import { Empty } from "@/components/ui";
import { db, schema } from "@/db";
import { adminDict } from "@/i18n/admin";
import { Link } from "@/i18n/client";
import { label, labels } from "@/i18n/labels";
import { getLocale } from "@/i18n/server";
import { dateTime, eur, listingTitle, num } from "@/lib/format";
import { hydrate } from "@/lib/listings";
import { requireStaff } from "@/lib/session";
import { normalize } from "@/lib/slug";
export const metadata: Metadata = { title: "Admin" };
const STATUS = ["pending", "active", "paused", "rejected", "removed", "sold", "expired"] as const;
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireStaff();
  const l = await getLocale(), t = adminDict[l], sp = await searchParams, page = pageOf(sp), size = 25, L = schema.listings, q = (sp.q ?? "").trim().slice(0, 80);
  const st = sp.estado === "all" || (STATUS as readonly string[]).includes(sp.estado!) ? sp.estado! : q ? "all" : "pending";
  const like = `%${normalize(q).replace(/[\\%_]/g, "\\$&")}%`, code = q.toUpperCase().replace(/[\s-]/g, "");
  const w = and(st === "all" ? ne(L.status, "draft") : eq(L.status, st), q ? or(ilike(L.searchText, like), eq(L.vin, code), eq(L.plate, code), /^#?\d{1,9}$/.test(q) ? eq(L.id, Number(q.replace("#", ""))) : undefined) : undefined);
  const [rows, [{ n }]] = await Promise.all([db.select().from(L).where(w).orderBy(st === "pending" ? asc(L.updatedAt) : desc(L.updatedAt), asc(L.id)).limit(size).offset((page - 1) * size).then(hydrate), db.select({ n: count() }).from(L).where(w)]);
  const names = new Map(rows.length ? (await db.select({ id: schema.user.id, name: schema.user.name }).from(schema.user).where(sql`${schema.user.id} in (${sql.join(rows.map((r) => sql`${r.sellerId}`), sql`, `)})`)).map((u) => [u.id, u.name]) : []);
  return (
    <div className="grid gap-5"><h1>{t.nav.listings}</h1><SearchBox path="/admin/anuncios" label={t.ls.search} sp={sp} locale={l} />
      <Tabs path="/admin/anuncios" sp={sp} current={st} items={[["pending", t.ls.queue], ...STATUS.slice(1).map((s) => [s, labels[l].status[s]] as const), ["all", t.all]]} />
      {!rows.length ? <Empty title={q ? t.empty : t.nothing} /> : <ul className="grid gap-2 *:min-w-0">{rows.map((r) => (
        <li key={r.id}><Link href={`/admin/anuncios/${r.id}`} className="flex items-center gap-3 rounded-box border border-line bg-paper p-2 hover:border-via"><Photo l={r} className="h-16 w-20 flex-none rounded" /><span className="min-w-0 flex-1"><strong className="block truncate">{listingTitle(r)}</strong><span className="block truncate text-mute">{r.year}, {num(l, r.km)} km, {eur(l, r.price)}. {names.get(r.sellerId)}{r.dealer && ` (${labels[l].seller.profesional})`}</span></span><span className="hidden text-right text-sm sm:block"><span className="tag">{label(labels[l].status, r.status)}</span><span className="mt-1 block text-mute">{dateTime(l, r.updatedAt)}</span></span></Link></li>))}</ul>}
      <Pager path="/admin/anuncios" sp={{ ...sp, estado: st }} total={n} size={size} />
    </div>
  );
}
