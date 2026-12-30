import type { Metadata } from "next";
import { CampaignForm } from "@/components/dealer/campaign-form";
import { dealerDict } from "@/i18n/dealer";
import { getLocale } from "@/i18n/server";
import { requireUser } from "@/lib/session";
export const generateMetadata = async (): Promise<Metadata> => ({ title: dealerDict[await getLocale()].camp.new });
export default async function Page() { await requireUser(); const l = await getLocale(); return <div className="grid max-w-3xl gap-5"><h1>{dealerDict[l].camp.new}</h1><CampaignForm locale={l} /></div>; }
