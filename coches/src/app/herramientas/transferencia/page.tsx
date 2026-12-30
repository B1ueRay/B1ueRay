import type { Metadata } from "next";
import { alternates, getLocale } from "@/i18n/server";
import { tools } from "@/i18n/tools";
import { ToolPage, first, type SP } from "@/components/tools/page";
import { TransferCalc } from "@/components/tools/transfer-calc";
export async function generateMetadata(): Promise<Metadata> {
  const t = tools[await getLocale()];
  return { title: t.transfer.title, description: t.transfer.intro, alternates: await alternates("/herramientas/transferencia") };
}
export default async function Page({ searchParams }: { searchParams: SP }) {
  const t = tools[await getLocale()].transfer, sp = await searchParams, year = new Date().getFullYear(), y = first(sp.anio, /^\d{4}$/);
  const initial = { province: first(sp.provincia, /^[a-z-]{2,30}$/), price: first(sp.precio, /^\d{1,7}$/), year: y && Number(y) <= year && Number(y) > year - 40 ? y : undefined, fuel: first(sp.combustible, /^[a-z]{3,12}$/), cc: first(sp.cc, /^\d{2,5}$/), seller: first(sp.vendedor, /^(particular|profesional)$/) };
  return <ToolPage title={t.title} intro={t.intro}><TransferCalc initial={initial} year={year} /></ToolPage>;
}
