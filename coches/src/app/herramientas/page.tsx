import type { Metadata } from "next";
import { Calculator, FileText, Gauge, Leaf, ReceiptEuro, Wallet } from "lucide-react";
import { Link } from "@/i18n/client";
import { alternates, getLocale } from "@/i18n/server";
import { tools } from "@/i18n/tools";
import { ToolPage } from "@/components/tools/page";
export async function generateMetadata(): Promise<Metadata> {
  const t = tools[await getLocale()];
  return { title: t.indexTitle, description: t.indexIntro, alternates: await alternates("/herramientas") };
}
const items = [["transferencia", "/herramientas/transferencia", ReceiptEuro], ["contrato", "/herramientas/contrato", FileText], ["tasacion", "/tasacion", Gauge], ["financiacion", "/herramientas/financiacion", Calculator], ["zbe", "/herramientas/zbe", Leaf], ["gastos", "/herramientas/gastos", Wallet]] as const;
export default async function Page() {
  const t = tools[await getLocale()];
  return (
    <ToolPage title={t.indexTitle} intro={t.indexIntro}>
      <ul className="grid gap-px overflow-hidden rounded-box border border-line bg-line md:grid-cols-2">
        {items.map(([k, href, Icon]) => <li key={k} className="relative flex gap-4 bg-paper p-5 hover:bg-via-soft"><Icon size={28} aria-hidden className="mt-0.5 flex-none text-via" /><div><h2 className="text-lg"><Link href={href} className="after:absolute after:inset-0">{t.cards[k]}</Link></h2><p className="mt-1 text-mute">{t.cardText[k]}</p></div></li>)}
      </ul>
    </ToolPage>
  );
}
