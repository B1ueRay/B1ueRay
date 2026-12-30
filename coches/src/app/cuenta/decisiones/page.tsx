import type { Metadata } from "next";
import { count, desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { reportsDict } from "@/i18n/reports";
import { getLocale } from "@/i18n/server";
import { Pager, pageOf } from "@/components/admin/pager";
import { DecisionCard } from "@/components/pay/decision-card";
import { Empty } from "@/components/ui";
import { requireUser } from "@/lib/session";
export const generateMetadata = async (): Promise<Metadata> => ({ title: reportsDict[await getLocale()].decTitle });
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const u = await requireUser(), l = await getLocale(), t = reportsDict[l], sp = await searchParams, page = pageOf(sp), R = schema.decisions, size = 10;
  const [rows, [{ n }]] = await Promise.all([db.select().from(R).where(eq(R.userId, u.id)).orderBy(desc(R.id)).limit(size).offset((page - 1) * size), db.select({ n: count() }).from(R).where(eq(R.userId, u.id))]);
  return (
    <div className="grid max-w-3xl gap-5"><div><h1>{t.decTitle}</h1><p className="mt-2 text-mute">{t.decIntro}</p></div>
      {rows.length ? rows.map((d) => <DecisionCard key={d.id} d={d} locale={l} />) : <Empty title={t.decEmpty} text={t.decEmptyText} />}
      <Pager path="/cuenta/decisiones" sp={sp} total={n} size={size} />
    </div>
  );
}
