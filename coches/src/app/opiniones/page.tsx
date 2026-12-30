import type { Metadata } from "next";
import { ReviewSearch } from "@/components/content/model-picker";
import { modelTitle, reviewedModels } from "@/components/content/reviews-data";
import { Stars } from "@/components/content/stars";
import { ToolPage } from "@/components/tools/page";
import { Empty } from "@/components/ui";
import { Link } from "@/i18n/client";
import { content } from "@/i18n/content";
import { alternates, getLocale } from "@/i18n/server";
import { num } from "@/lib/format";
export async function generateMetadata(): Promise<Metadata> {
  const t = content[await getLocale()].reviews;
  return { title: t.title, description: t.intro, alternates: await alternates("/opiniones") };
}
export default async function Page() {
  const l = await getLocale(), t = content[l].reviews, models = await reviewedModels(60);
  return (
    <ToolPage title={t.title} intro={`${t.intro} ${t.how}`}>
      <section><h2 className="mb-3">{t.find}</h2><ReviewSearch /></section>
      <section className="mt-10"><div className="mb-3 flex flex-wrap items-center justify-between gap-3"><h2>{t.latest}</h2><Link href="/opiniones/nueva" className="btn btn-line">{t.write}</Link></div>
        {models.length ? <ul className="grid gap-x-8 sm:grid-cols-2 lg:grid-cols-3">{models.map((m) => <li key={`${m.make}/${m.model}`} className="border-b border-line"><Link href={`/opiniones/${m.make}/${m.model}`} className="group flex min-h-16 flex-wrap items-center justify-between gap-x-4 py-2"><span className="text-lg font-bold text-via group-hover:underline">{modelTitle(m.make, m.model)}</span><span className="text-mute"><Stars value={m.rating} text={num(l, m.rating)} /> <span className="ml-1">{t.count(m.n)}</span></span></Link></li>)}</ul>
          : <Empty title={t.none} text={t.noneText}><Link href="/opiniones/nueva" className="btn btn-main">{t.write}</Link></Empty>}
      </section>
    </ToolPage>
  );
}
