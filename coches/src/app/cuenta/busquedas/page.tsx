import type { Metadata } from "next";
import { desc, eq } from "drizzle-orm";
import { SearchControls } from "@/components/account/controls";
import { Empty } from "@/components/ui";
import { db, schema } from "@/db";
import { account } from "@/i18n/account";
import { Link } from "@/i18n/client";
import { getLocale } from "@/i18n/server";
import { num } from "@/lib/format";
import { countListings } from "@/lib/listings";
import { pathToFilters } from "@/lib/search";
import { requireUser } from "@/lib/session";

export async function generateMetadata(): Promise<Metadata> { return { title: account[await getLocale()].searches.title }; }
export default async function Page() {
  const u = await requireUser(), l = await getLocale(), t = account[l].searches, S = schema.savedSearches;
  const rows = await db.select().from(S).where(eq(S.userId, u.id)).orderBy(desc(S.createdAt)).limit(60);
  const now = await Promise.all(rows.map((r) => { const f = pathToFilters(r.path); return f ? countListings(f) : 0; }));
  return (
    <div className="grid gap-5"><h1>{t.title}</h1>
      {!u.emailAlerts && rows.some((r) => r.alerts) && <p className="note note-obra">{t.off} <Link href="/cuenta/perfil" className="font-bold underline">{account[l].nav.profile}</Link></p>}
      {!rows.length ? <Empty title={t.empty} text={t.emptyText}><Link href="/coches" className="btn btn-main">{account[l].favorites.search}</Link></Empty> : <ul className="grid gap-3">
        {rows.map((r, i) => <li key={r.id} className="panel grid gap-2 !p-4">
          <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-lg">{r.name}</h2><p className="text-mute">{t.now(num(l, now[i]))}</p></div><Link href={r.path} className="btn btn-line">{t.open}</Link></div>
          <SearchControls id={r.id} alerts={r.alerts} name={r.name} />
        </li>)}
      </ul>}
    </div>
  );
}
