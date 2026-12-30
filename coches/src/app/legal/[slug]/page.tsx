import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Link } from "@/i18n/client";
import { alternates, getLocale } from "@/i18n/server";
import { legal } from "@/i18n/legal";
import { INTL } from "@/i18n";
import { isDemo, TERMS_VERSION } from "@/lib/brand";
import { headings, Markdown } from "@/lib/markdown";
import { LISTING_DAYS } from "@/lib/listings";
import { RETENTION } from "@/lib/jobs";
import { launchBlockers } from "@/content/launch";
import { isLegalSlug, LEGAL_SLUGS, legalDoc, type LegalSlug } from "@/content/legal";
type P = { params: Promise<{ slug: string }> };
const live = () => ({ listingDays: LISTING_DAYS, keep: RETENTION, google: !!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET) });
async function load(p: P) {
  const { slug } = await p.params, l = await getLocale();
  return isLegalSlug(slug) ? { slug: slug as LegalSlug, l, doc: legalDoc(slug, l, live()) } : null;
}
export async function generateMetadata(p: P): Promise<Metadata> {
  const r = await load(p);
  return r ? { title: r.doc.title, alternates: await alternates(`/legal/${r.slug}`) } : {};
}
export default async function Page(p: P) {
  const r = await load(p);
  if (!r) notFound();
  const { slug, l, doc } = r, t = legal[l], blockers = launchBlockers(), toc = headings(doc.body);
  const version = new Intl.DateTimeFormat(INTL[l], { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${TERMS_VERSION.slice(0, 7)}-01T00:00:00Z`));
  return (
    <div className="wrap grid gap-8 py-8 lg:grid-cols-[1fr_18rem]">
      <article className="min-w-0">
        <h1>{doc.title}</h1>
        <p className="mt-2 text-mute">{t.version(`${TERMS_VERSION} (${version})`)}. {t.binding}</p>
        {blockers.length > 0 && <div role="alert" className="note note-bad mt-5 border-2"><p className="text-lg font-extrabold text-bad">{t.missing}</p><p className="mt-1">{t.missingText} <strong>{blockers.join(", ")}</strong>. {isDemo() && t.demoMissing}</p></div>}
        <Markdown className="prose mt-6">{doc.body.trim()}</Markdown>
        <p className="no-print mt-10 text-mute">{t.print}</p>
      </article>
      <aside className="no-print grid content-start gap-6 lg:sticky lg:top-4 lg:max-h-[calc(100dvh-2rem)] lg:self-start lg:overflow-y-auto">
        {toc.length > 3 && <nav aria-label={t.toc} className="hidden lg:block"><h2 className="text-base">{t.toc}</h2><ul className="mt-1">{toc.map((h) => <li key={h.id}><a href={`#${h.id}`} className="block py-1 text-[.95rem] hover:underline">{h.text}</a></li>)}</ul></nav>}
        <nav aria-label={t.others}><h2 className="text-base">{t.others}</h2><ul className="mt-1">{LEGAL_SLUGS.filter((s) => s !== slug).map((s) => <li key={s}><Link href={`/legal/${s}`} className="block py-2 text-via underline underline-offset-3">{legalDoc(s, l, live()).title}</Link></li>)}</ul></nav>
      </aside>
    </div>
  );
}
