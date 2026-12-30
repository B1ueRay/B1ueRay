import type { Metadata } from "next";
import { alternates, getLocale } from "@/i18n/server";
import { HelpPage } from "@/components/content/help-page";
import { safety } from "@/content/help";
export async function generateMetadata(): Promise<Metadata> {
  const d = safety[await getLocale()];
  return { title: d.title, description: d.intro, alternates: await alternates("/compra-segura") };
}
export default function Page() {
  return <HelpPage doc={safety} />;
}
