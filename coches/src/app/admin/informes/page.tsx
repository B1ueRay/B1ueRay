import type { Metadata } from "next";
import { and, asc, count, eq, isNotNull } from "drizzle-orm";
import { DgtForm } from "@/components/admin/dgt-form";
import { Pager, pageOf } from "@/components/admin/pager";
import { Empty } from "@/components/ui";
import { db, schema } from "@/db";
import { adminDict } from "@/i18n/admin";
import { Link } from "@/i18n/client";
import { getLocale } from "@/i18n/server";
import { listingTitle, num } from "@/lib/format";
import { requireStaff } from "@/lib/session";
export const metadata: Metadata = { title: "Admin" };
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireStaff();
  const l = await getLocale(), t = adminDict[l], sp = await searchParams, L = schema.listings, size = 20, w = and(eq(L.reportStatus, "pending"), isNotNull(L.reportKey));
  const [rows, [{ n }]] = await Promise.all([db.select().from(L).where(w).orderBy(asc(L.updatedAt)).limit(size).offset((pageOf(sp) - 1) * size), db.select({ n: count() }).from(L).where(w)]);
  return (
    <div className="grid gap-5"><div><h1>{t.nav.dgt}</h1><p className="mt-2 max-w-[70ch]">{t.dgt.intro}</p></div>
      {!rows.length ? <Empty title={t.nothing} /> : <ul className="grid gap-3">{rows.map((r) => <li key={r.id} className="panel grid gap-3"><h2 className="text-lg"><Link href={`/admin/anuncios/${r.id}`} className="underline">{listingTitle(r)}</Link></h2><p>{r.year}, {num(l, r.km)} km. {t.ls.plate}: <strong>{r.plate ?? t.none}</strong>. {t.ls.vin}: <strong className="break-all">{r.vin ?? t.none}</strong></p><DgtForm id={r.id} locale={l} /></li>)}</ul>}
      <Pager path="/admin/informes" sp={sp} total={n} size={size} />
    </div>
  );
}
