import type { Metadata } from "next";
import { and, desc, eq } from "drizzle-orm";
import { Check } from "lucide-react";
import { StartForm } from "@/components/publish/start-form";
import { db, schema } from "@/db";
import { Link } from "@/i18n/client";
import { account } from "@/i18n/account";
import { publish } from "@/i18n/publish";
import { alternates, getLocale } from "@/i18n/server";
import { day, listingTitle } from "@/lib/format";
import { adLimit, adsUsed } from "@/lib/listing-core";
import { myDealer, requireUser } from "@/lib/session";

export async function generateMetadata(): Promise<Metadata> { const t = publish[await getLocale()]; return { title: t.title, description: t.intro, alternates: await alternates("/publicar") }; }
export default async function Page() {
  const u = await requireUser(), l = await getLocale(), t = publish[l], L = schema.listings;
  const [drafts, dealer, used] = await Promise.all([db.select().from(L).where(and(eq(L.sellerId, u.id), eq(L.status, "draft"))).orderBy(desc(L.updatedAt)).limit(5), myDealer(u.id), adsUsed(u.id)]);
  const limit = adLimit(dealer), full = used >= limit;
  return (
    <div className="wrap grid gap-8 py-6 md:py-10">
      <div className="grid gap-2"><h1>{t.title}</h1><p className="max-w-[62ch] text-lg">{t.intro}</p></div>
      {full && <p className="note note-obra">{t.fail.quota(limit)} <Link href={dealer ? "/cuenta/concesionario" : "/cuenta"} className="font-bold underline">{dealer ? account[l].ads.morePlan : account[l].ads.title}</Link></p>}
      <div className="grid items-start gap-8 lg:grid-cols-[1fr_340px]">
        <StartForm />
        <aside className="grid gap-6">
          <section><h2 className="mb-2 text-lg">{t.needTitle}</h2><ul className="grid gap-2">{t.need.map((n) => <li key={n} className="flex gap-2"><Check size={20} aria-hidden className="mt-0.5 flex-none text-ok" />{n}</li>)}</ul>{!full && <p className="hint mt-3">{t.usage(used, limit)}</p>}</section>
          {drafts.length > 0 && <section><h2 className="mb-2 text-lg">{t.drafts}</h2><ul className="rounded-box border border-line bg-paper">{drafts.map((d) => <li key={d.id} className="flex items-center gap-3 border-b border-line p-3 last:border-0"><div className="min-w-0 flex-1"><p className="truncate font-bold">{d.make ? listingTitle(d) : t.untitled}</p><p className="text-sm text-mute">{day(l, d.updatedAt)}</p></div><Link href={`/publicar/${d.id}`} className="btn btn-line">{t.resume}</Link></li>)}</ul></section>}
        </aside>
      </div>
    </div>
  );
}
