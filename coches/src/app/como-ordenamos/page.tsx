import type { Metadata } from "next";
import { alternates, getLocale } from "@/i18n/server";
import { HelpPage } from "@/components/content/help-page";
import { ranking } from "@/content/help";
export async function generateMetadata(): Promise<Metadata> {
  const d = ranking[await getLocale()];
  return { title: d.title, description: d.intro, alternates: await alternates("/como-ordenamos") };
}
export default function Page() {
  return <HelpPage doc={ranking} />;
}
