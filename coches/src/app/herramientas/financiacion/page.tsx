import type { Metadata } from "next";
import { alternates, getLocale } from "@/i18n/server";
import { tools } from "@/i18n/tools";
import { ToolPage, first, type SP } from "@/components/tools/page";
import { FinanceCalc } from "@/components/tools/finance-calc";
export async function generateMetadata(): Promise<Metadata> {
  const t = tools[await getLocale()];
  return { title: t.finance.title, description: t.finance.intro, alternates: await alternates("/herramientas/financiacion") };
}
export default async function Page({ searchParams }: { searchParams: SP }) {
  const t = tools[await getLocale()].finance, sp = await searchParams;
  return <ToolPage title={t.title} intro={t.intro}><FinanceCalc price={first(sp.precio, /^\d{1,7}$/)} /></ToolPage>;
}
