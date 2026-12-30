import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ReviewForm } from "@/components/content/review-form";
import { modelCategory } from "@/components/content/reviews-data";
import { first, ToolPage, type SP } from "@/components/tools/page";
import { content } from "@/i18n/content";
import { getLocale, lp } from "@/i18n/server";
import { currentUser } from "@/lib/session";
export async function generateMetadata(): Promise<Metadata> {
  return { title: content[await getLocale()].reviews.formTitle, robots: { index: false } };
}
export default async function Page({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams, re = /^[a-z0-9-]{1,60}$/, mk = first(sp.marca, re) ?? "", md = first(sp.modelo, re) ?? "", known = !!modelCategory(mk, md);
  if (!(await currentUser())) redirect(await lp(`/entrar?volver=${encodeURIComponent(`/opiniones/nueva${known ? `?marca=${mk}&modelo=${md}` : ""}`)}`));
  const t = content[await getLocale()].reviews;
  return <ToolPage title={t.formTitle} intro={t.formIntro}><ReviewForm make={known ? mk : ""} model={known ? md : ""} year={new Date().getFullYear()} /></ToolPage>;
}
