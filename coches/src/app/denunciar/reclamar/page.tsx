import type { Metadata } from "next";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { reportsDict } from "@/i18n/reports";
import { getLocale } from "@/i18n/server";
import { DecisionCard } from "@/components/pay/decision-card";
import { Empty } from "@/components/ui";
import { checkSignature } from "@/lib/payments";
export const metadata: Metadata = { robots: { index: false }, referrer: "no-referrer" };
/** Opened from the decision email. The signature stands in for a login, which a blocked person cannot do. */
export default async function Page({ searchParams }: { searchParams: Promise<{ d?: string; f?: string }> }) {
  const sp = await searchParams, l = await getLocale(), t = reportsDict[l], id = Number(sp.d);
  const d = Number.isSafeInteger(id) && id > 0 && id < 2 ** 31 && checkSignature("appeal", id, sp.f) ? await db.query.decisions.findFirst({ where: eq(schema.decisions.id, id) }) : null;
  return <div className="wrap grid max-w-3xl gap-5 py-8">{d ? <><h1>{t.decTitle}</h1><DecisionCard d={d} locale={l} sig={sp.f} /></> : <Empty title={t.badLink} text={t.badLinkText} />}</div>;
}
