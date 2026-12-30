import type { Metadata } from "next";
import { ToolPage } from "@/components/tools/page";
import { Empty } from "@/components/ui";
import { TOPICS } from "@/content/guides";
import { listGuides } from "@/components/content/guides-data";
import { Link } from "@/i18n/client";
import { content } from "@/i18n/content";
import { alternates, getLocale } from "@/i18n/server";
export async function generateMetadata(): Promise<Metadata> {
  const t = content[await getLocale()].guides;
  return { title: t.title, description: t.intro, alternates: await alternates("/guias") };
}
export default async function Page() {
  const l = await getLocale(), t = content[l].guides, all = await listGuides(l);
  const topics = [...TOPICS, ...new Set(all.map((a) => a.topic).filter((x) => !(TOPICS as readonly string[]).includes(x)))].map((k) => ({ k, items: all.filter((a) => a.topic === k) })).filter((x) => x.items.length);
  return (
    <ToolPage title={t.title} intro={t.intro}>
      {!all.length && <Empty title={t.empty} text={t.emptyText}><Link href="/compra-segura" className="btn btn-main">{content[l].contact.links.safety}</Link></Empty>}
      <div className="grid gap-10">{topics.map(({ k, items }) => (
        <section key={k} className="grid gap-3 border-t-4 border-via pt-4 md:grid-cols-[12rem_1fr]"><h2>{(t.topics as Record<string, string>)[k] ?? k}</h2>
          <ul className="grid gap-x-8 sm:grid-cols-2">{items.map((a) => <li key={a.slug} className="border-b border-line py-3"><Link href={`/guias/${a.slug}`} className="group block" ><h3 className="text-via group-hover:underline">{a.title}</h3><p className="mt-1 text-mute">{a.excerpt}</p></Link></li>)}</ul></section>))}</div>
    </ToolPage>
  );
}
