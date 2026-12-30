import type { Metadata } from "next";
import { asc, count, desc, eq, ne, sql } from "drizzle-orm";
import { Pager, pageOf } from "@/components/admin/pager";
import { Tabs } from "@/components/admin/parts";
import { Empty } from "@/components/ui";
import { db, schema } from "@/db";
import { adminDict } from "@/i18n/admin";
import { Link } from "@/i18n/client";
import { label } from "@/i18n/labels";
import { reportsDict } from "@/i18n/reports";
import { getLocale } from "@/i18n/server";
import { dateTime } from "@/lib/format";
import { requireStaff } from "@/lib/session";
export const metadata: Metadata = { title: "Admin" };
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireStaff();
  const l = await getLocale(), t = adminDict[l], r0 = reportsDict[l], sp = await searchParams, P = schema.reports, size = 25, done = sp.estado === "done", w = done ? ne(P.status, "open") : eq(P.status, "open");
  // Child abuse and danger first, then the oldest
  const [rows, [{ n }]] = await Promise.all([db.select().from(P).where(w).orderBy(...(done ? [desc(P.resolvedAt)] : [sql`(${P.reason} = 'child_abuse') desc`, asc(P.createdAt)])).limit(size).offset((pageOf(sp) - 1) * size), db.select({ n: count() }).from(P).where(w)]);
  return (
    <div className="grid gap-5"><h1>{t.nav.reports}</h1><Tabs path="/admin/denuncias" sp={sp} current={done ? "done" : "open"} items={[["open", t.rp.openTab], ["done", t.rp.past]]} />
      {!rows.length ? <Empty title={t.nothing} /> : <ul className="grid gap-2">{rows.map((r) => <li key={r.id}><Link href={`/admin/denuncias/${r.id}`} className={`grid gap-1 rounded-box border bg-paper p-3 hover:border-via ${r.reason === "child_abuse" ? "border-bad" : "border-line"}`}><span className="flex flex-wrap justify-between gap-2"><strong>{label(r0.reasons, r.reason)}</strong><span className="text-sm text-mute">#{r.id}, {dateTime(l, r.createdAt)}</span></span><span className="text-mute">{label(r0.target, r.targetType)}</span><span className="line-clamp-2">{r.details}</span></Link></li>)}</ul>}
      <Pager path="/admin/denuncias" sp={sp} total={n} size={size} />
    </div>
  );
}
