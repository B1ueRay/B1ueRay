import type { Metadata } from "next";
import { alternates, getLocale } from "@/i18n/server";
import { tools } from "@/i18n/tools";
import { ToolPage } from "@/components/tools/page";
import { ContractForm } from "@/components/tools/contract-form";
export async function generateMetadata(): Promise<Metadata> {
  const t = tools[await getLocale()];
  return { title: t.contract.title, description: t.contract.intro, alternates: await alternates("/herramientas/contrato") };
}
export default async function Page() {
  const t = tools[await getLocale()].contract;
  return <ToolPage title={t.title} intro={`${t.intro} ${t.lang}`}><ContractForm /></ToolPage>;
}
