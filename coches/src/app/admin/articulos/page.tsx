import type { Metadata } from "next";
import { and, count, desc, eq, ilike } from "drizzle-orm";
import { Pager, pageOf } from "@/components/admin/pager";
import { SearchBox, Tabs } from "@/components/admin/parts";
import { Empty } from "@/components/ui";
import { db, schema } from "@/db";
import { isLocale, LOCALE_NAMES, LOCALES } from "@/i18n";
import { adminDict } from "@/i18n/admin";
import { Link } from "@/i18n/client";
import { getLocale } from "@/i18n/server";
import { day } from "@/lib/format";
import { requireStaff } from "@/lib/session";
export const metadata: Metadata = { title: "Admin" };
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireStaff();
  const l = await getLocale(), t = adminDict[l], sp = await searchParams, G = schema.articles, size = 30, st = isLocale(sp.estado) ? sp.estado : "all", q = (sp.q ?? "").trim().slice(0, 80);
  const w = and(st === "all" ? undefined : eq(G.locale, st), q ? ilike(G.title, `%${q.replace(/[\\%_]/g, "\\$&")}%`) : undefined);
  const [rows, [{ n }]] = await Promise.all([db.select({ id: G.id, title: G.title, locale: G.locale, publishedAt: G.publishedAt, updatedAt: G.updatedAt }).from(G).where(w).orderBy(desc(G.updatedAt), desc(G.id)).limit(size).offset((pageOf(sp) - 1) * size), db.select({ n: count() }).from(G).where(w)]);
  return (
    <div className="grid gap-5"><div className="flex flex-wrap items-center gap-3"><h1 className="mr-auto">{t.nav.articles}</h1><Link href="/admin/articulos/nuevo" className="btn btn-main">{t.ar.new}</Link></div>
      <SearchBox path="/admin/articulos" label={t.ar.titleF} sp={sp} locale={l} /><Tabs path="/admin/articulos" sp={sp} current={st} items={[["all", t.all], ...LOCALES.map((x) => [x, LOCALE_NAMES[x]] as const)]} />
      {!rows.length ? <Empty title={t.empty} /> : <ul className="overflow-hidden rounded-box border border-line bg-paper">{rows.map((a) => <li key={a.id} className="border-b border-line last:border-0"><Link href={`/admin/articulos/${a.id}`} className="flex min-h-14 flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2 hover:bg-via-soft"><strong className="min-w-0 flex-1 basis-48">{a.title}</strong><span className="tag">{a.locale.toUpperCase()}</span><span className={`tag ${a.publishedAt ? "tag-ok" : ""}`}>{a.publishedAt ? t.ar.published : t.ar.draft}</span><span className="text-sm text-mute">{day(l, a.updatedAt)}</span></Link></li>)}</ul>}
      <Pager path="/admin/articulos" sp={sp} total={n} size={size} />
    </div>
  );
}
