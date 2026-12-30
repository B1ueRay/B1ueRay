import type { Metadata } from "next";
import { alternates, getLocale } from "@/i18n/server";
import { tools } from "@/i18n/tools";
import { ToolPage } from "@/components/tools/page";
import { ZbeCheck } from "@/components/tools/zbe-check";
export async function generateMetadata(): Promise<Metadata> {
  const t = tools[await getLocale()];
  return { title: t.zbe.title, description: t.zbe.intro, alternates: await alternates("/herramientas/zbe") };
}
export default async function Page() {
  const t = tools[await getLocale()].zbe;
  return <ToolPage title={t.title} intro={t.intro}><ZbeCheck year={new Date().getFullYear()} /><section className="prose mt-10"><h2>{t.cities}</h2><p>{t.citiesText}</p></section></ToolPage>;
}
