import { ToolPage } from "@/components/tools/page";
import { getLocale } from "@/i18n/server";
import { legal } from "@/i18n/legal";
import { headings, Markdown } from "@/lib/markdown";
import type { Locale } from "@/i18n";
/** Long explanation with a table of contents on wide screens. */
export async function HelpPage({ doc, children }: { doc: Record<Locale, { title: string; intro: string; body: string }>; children?: React.ReactNode }) {
  const l = await getLocale(), d = doc[l], toc = headings(d.body), t = legal[l];
  return (
    <ToolPage title={d.title} intro={d.intro}>
      <div className="grid gap-8 lg:grid-cols-[1fr_16rem]">
        <div className="min-w-0"><Markdown>{d.body.trim()}</Markdown>{children}</div>
        <nav aria-label={t.toc} className="no-print hidden self-start lg:sticky lg:top-4 lg:block"><h2 className="text-base">{t.toc}</h2><ul className="mt-1">{toc.map((h) => <li key={h.id}><a href={`#${h.id}`} className="block py-1 text-[.95rem] hover:underline">{h.text}</a></li>)}</ul></nav>
      </div>
    </ToolPage>
  );
}
