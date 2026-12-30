import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { headers } from "next/headers";
import { modelCategory, modelReviews, modelTitle } from "@/components/content/reviews-data";
import { Stars } from "@/components/content/stars";
import { first, ToolPage, type SP } from "@/components/tools/page";
import { Empty, JsonLd } from "@/components/ui";
import { Link } from "@/i18n/client";
import { common } from "@/i18n/common";
import { content } from "@/i18n/content";
import { alternates, getLocale } from "@/i18n/server";
import { isDemo } from "@/lib/brand";
import { day, num } from "@/lib/format";
type P = { params: Promise<{ make: string; model: string }>; searchParams: SP };
const load = async (p: P) => {
  const { make, model } = await p.params, category = modelCategory(make, model);
  if (!category) return null;
  const page = Math.min(500, Math.max(1, Number(first((await p.searchParams).pagina, /^\d{1,3}$/) ?? 1)));
  return { make, model, category, page, name: modelTitle(make, model), ...(await modelReviews(make, model, page)) };
};
export async function generateMetadata(p: P): Promise<Metadata> {
  const d = await load(p), t = content[await getLocale()].reviews;
  return d ? { title: t.of(d.name), description: `${t.of(d.name)}. ${t.how}`, alternates: await alternates(`/opiniones/${d.make}/${d.model}${d.page > 1 ? `?pagina=${d.page}` : ""}`), ...(!d.sum.n && { robots: { index: false } }) } : {};
}
export default async function Page(p: P) {
  const d = await load(p);
  if (!d) notFound();
  const l = await getLocale(), t = content[l].reviews, c = common[l], path = `/opiniones/${d.make}/${d.model}`, write = `/opiniones/nueva?marca=${d.make}&modelo=${d.model}`;
  const bars = [[t.comfort, d.sum.comfort], [t.reliability, d.sum.reliability], [t.costs, d.sum.costs]] as const, h = await headers();
  return (
    <ToolPage title={t.of(d.name)} intro={t.how}>
      {/* Structured data only for real reviews: never for the samples of the demo */}
      {!isDemo() && d.sum.n > 0 && d.sum.real === d.sum.n && <JsonLd nonce={h.get("x-nonce") ?? undefined} data={{ "@context": "https://schema.org", "@type": "Product", name: d.name, aggregateRating: { "@type": "AggregateRating", ratingValue: Number(d.sum.rating.toFixed(1)), bestRating: 5, worstRating: 1, reviewCount: d.sum.n } }} />}
      <div className="mb-8 flex flex-wrap gap-3"><Link href={write} className="btn btn-main">{t.write}</Link><Link href={`/${d.category}/${d.make}/${d.model}`} className="btn btn-line">{t.ads}</Link></div>
      {!d.sum.n ? <Empty title={t.none} text={t.noneText} /> : (
        <div className="grid gap-8 lg:grid-cols-[18rem_1fr]">
          <section className="self-start rounded-box border border-line bg-white p-5"><h2 className="text-base">{t.overall}</h2><p className="mt-1 text-5xl font-black leading-none">{num(l, d.sum.rating)}</p><p className="mt-2 text-mute">{t.count(d.sum.n)}</p>
            <dl className="mt-5 grid gap-3">{bars.map(([k, v]) => <div key={k}><dt className="flex justify-between text-sm font-bold"><span>{k}</span><span>{num(l, v)}</span></dt><dd aria-hidden className="mt-1 h-2 rounded-full bg-field"><i className="block h-2 rounded-full bg-via" style={{ width: `${v * 20}%` }} /></dd></div>)}</dl><p className="hint mt-3">{t.costs}. {t.costsHint}</p></section>
          <div><ul>{d.items.map((r) => (
            <li key={r.id} className="border-b border-line py-5 first:pt-0"><div className="flex flex-wrap items-center gap-x-4 gap-y-1"><Stars value={r.rating} text={t.outOf(String(r.rating))} />{r.isDemo && <span className="tag">{t.demo}</span>}</div>
              <h2 className="mt-2 break-words text-lg">{r.title}</h2><p className="text-mute">{t.by(r.author || t.former, day(l, r.createdAt))}. {t.year}: {r.year}</p>
              <dl className="mt-3 grid gap-3 sm:grid-cols-2"><div><dt className="font-bold">{t.pros}</dt><dd className="whitespace-pre-line break-words">{r.pros}</dd></div><div><dt className="font-bold">{t.cons}</dt><dd className="whitespace-pre-line break-words">{r.cons}</dd></div></dl>
              {r.body && <p className="mt-3 max-w-[72ch] whitespace-pre-line break-words">{r.body}</p>}
              <Link href={`/denunciar?tipo=model_review&id=${r.id}`} rel="nofollow" className="mt-1 inline-flex min-h-11 items-center text-sm text-mute underline underline-offset-3">{c.footer.report}</Link></li>))}</ul>
            {d.pages > 1 && <nav className="mt-6 flex flex-wrap items-center gap-3" aria-label={t.page(d.page, d.pages)}>{d.page > 1 && <Link className="btn btn-line" href={`${path}?pagina=${d.page - 1}`}>{c.prev}</Link>}<span>{t.page(d.page, d.pages)}</span>{d.page < d.pages && <Link className="btn btn-line" href={`${path}?pagina=${d.page + 1}`}>{c.next}</Link>}</nav>}
          </div>
        </div>)}
    </ToolPage>
  );
}
