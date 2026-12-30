import type { Metadata } from "next";
import { and, eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { CampaignForm } from "@/components/dealer/campaign-form";
import { db, schema } from "@/db";
import { dealerDict } from "@/i18n/dealer";
import { Link } from "@/i18n/client";
import { getLocale } from "@/i18n/server";
import { requireUser } from "@/lib/session";
export const generateMetadata = async (): Promise<Metadata> => ({ title: dealerDict[await getLocale()].camp.edit });
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const u = await requireUser(), l = await getLocale(), t = dealerDict[l].camp, raw = (await params).id;
  const c = /^\d{1,9}$/.test(raw) ? await db.query.adCampaigns.findFirst({ where: and(eq(schema.adCampaigns.id, Number(raw)), eq(schema.adCampaigns.ownerId, u.id)) }) : null;
  if (!c) notFound();
  return <div className="grid max-w-3xl gap-5"><h1>{t.edit}</h1><CampaignForm c={c} locale={l} /><Link href="/cuenta/publicidad" className="btn btn-text justify-self-start">{t.back}</Link></div>;
}
