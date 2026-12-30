import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { headers } from "next/headers";
import { cache } from "react";
import { JsonLd } from "@/components/ui";
import { getGuide, listGuides } from "@/components/content/guides-data";
import { localePath, type Locale } from "@/i18n";
import { Link } from "@/i18n/client";
import { content } from "@/i18n/content";
import { legal } from "@/i18n/legal";
import { getLocale } from "@/i18n/server";
import { BRAND } from "@/lib/brand";
import { day } from "@/lib/format";
import { headings, Markdown } from "@/lib/markdown";
type P = { params: Promise<{ slug: string }> };
const load = cache(async (slug: string) => (/^[a-z0-9-]{1,120}$/.test(slug) ? getGuide(slug) : null));
export async function generateMetadata({ params }: P): Promise<Metadata> {
  const g = await load((await params).slug);
  if (!g) return {};
  const at = (l: Locale) => localePath(l, `/guias/${g.versions[l]}`), have = (Object.keys(g.versions) as Locale[]);
  return { title: g.a.title, description: g.a.excerpt, alternates: { canonical: at(g.a.locale as Locale), languages: { ...Object.fromEntries(have.map((l) => [l, at(l)])), ...(g.versions.es && { "x-default": at("es") }) } }, openGraph: { type: "article", title: g.a.title, description: g.a.excerpt } };
}
export default async function Page({ params }: P) {
  const { slug } = await params, l = await getLocale(), g = await load(slug);
  if (!g) notFound();
  // The language switcher keeps the slug: move to the version in the chosen language when there is one
  const mine = g.versions[l];
  if (mine && mine !== slug) redirect(localePath(l, `/guias/${mine}`));
  const { a } = g, t = content[l].guides, toc = headings(a.body), more = (await listGuides(l)).filter((x) => x.slug !== slug).sort((x, y) => Number(y.topic === a.topic) - Number(x.topic === a.topic)).slice(0, 4), h = await headers();
  return (
    <div className="wrap grid gap-8 py-8 lg:grid-cols-[1fr_18rem]">
      <JsonLd nonce={h.get("x-nonce") ?? undefined} data={{ "@context": "https://schema.org", "@type": "Article", headline: a.title, description: a.excerpt, inLanguage: a.locale, datePublished: a.publishedAt, dateModified: a.updatedAt, publisher: { "@type": "Organization", name: BRAND.name } }} />
      <article className="min-w-0" lang={a.locale !== l ? a.locale : undefined}>
        <Link href="/guias" className="no-print inline-flex min-h-11 items-center text-via underline underline-offset-3">{t.back}</Link>
        <h1 className="max-w-[24ch]">{a.title}</h1><p className="mt-3 max-w-[60ch] text-lg text-mute">{a.excerpt}</p>
        {a.locale !== l && <p className="note mt-4" lang={l}>{t.onlyEs}</p>}
        <Markdown className="prose mt-6">{a.body}</Markdown>
        <p className="mt-10 max-w-[72ch] border-t border-line pt-4 text-mute">{t.updated(day(l, a.updatedAt))}. {t.note}</p>
      </article>
      <aside className="no-print grid content-start gap-8 lg:sticky lg:top-4 lg:self-start">
        {toc.length > 2 && <nav aria-label={legal[l].toc} className="hidden lg:block"><h2 className="text-base">{legal[l].toc}</h2><ul className="mt-1">{toc.map((x) => <li key={x.id}><a href={`#${x.id}`} className="block py-1 text-[.95rem] hover:underline">{x.text}</a></li>)}</ul></nav>}
        {more.length > 0 && <nav aria-label={t.more}><h2 className="text-base">{t.more}</h2><ul className="mt-1">{more.map((x) => <li key={x.slug}><Link href={`/guias/${x.slug}`} className="block py-2 text-via underline underline-offset-3">{x.title}</Link></li>)}</ul></nav>}
      </aside>
    </div>
  );
}
