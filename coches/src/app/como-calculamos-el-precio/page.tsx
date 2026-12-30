import type { Metadata } from "next";
import { alternates, getLocale } from "@/i18n/server";
import { HelpPage } from "@/components/content/help-page";
import { pricing } from "@/content/help";
export async function generateMetadata(): Promise<Metadata> {
  const d = pricing[await getLocale()];
  return { title: d.title, description: d.intro, alternates: await alternates("/como-calculamos-el-precio") };
}
export default function Page() {
  return <HelpPage doc={pricing} />;
}
