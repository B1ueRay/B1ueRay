import { getLocale } from "@/i18n/server";
import { pickAd } from "@/lib/ads";
import { media } from "@/lib/media";
import { provinceName } from "@/data/provinces";
import { makeName } from "@/data/catalog";
import { defineDict } from "@/i18n";
const d = defineDict({
  es: { ad: "Publicidad", why: "¿Por qué veo esto?", by: (a: string, p: string) => `Anunciante: ${a}. Lo paga: ${p}.`, ctx: (c: string) => `Se muestra por la página que estás viendo (${c}). No usamos tus datos para elegir anuncios.`, any: "sin segmentación" },
  en: { ad: "Advertising", why: "Why am I seeing this?", by: (a, p) => `Advertiser: ${a}. Paid by: ${p}.`, ctx: (c) => `Shown because of the page you are on (${c}). We do not use your data to choose ads.`, any: "no targeting" },
  ru: { ad: "Реклама", why: "Почему я это вижу?", by: (a, p) => `Рекламодатель: ${a}. Платит: ${p}.`, ctx: (c) => `Показано из-за страницы, которую вы смотрите (${c}). Ваши данные для выбора рекламы не используются.`, any: "без таргетинга" },
});
export async function AdSlot(p: { placement: "home" | "results" | "listing"; province?: string; make?: string }) {
  const ad = await pickAd(p.placement, p);
  if (!ad) return null;
  const t = d[await getLocale()], c = [ad.province && provinceName(ad.province), ad.make && makeName(ad.make)].filter(Boolean).join(", ") || t.any;
  return (
    <aside className="rounded-box border border-line bg-paper p-4" aria-label={t.ad}>
      <p className="mb-2 text-sm font-bold text-mute">{t.ad}</p>
      <a href={`/api/ads/${ad.id}`} target="_blank" rel="sponsored noopener" className="flex flex-wrap items-center gap-4">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {ad.imageKey && <img src={media(ad.imageKey)} alt="" className="h-20 w-32 rounded object-cover" loading="lazy" />}
        <span className="grid min-w-0 flex-1 basis-60 gap-0.5"><strong className="text-lg leading-tight">{ad.title}</strong><span>{ad.body}</span></span><span className="btn btn-line">{ad.cta}</span>
      </a>
      <details className="mt-2 text-sm text-mute"><summary className="py-1">{t.why}</summary><p>{t.by(ad.advertiser, ad.payer)} {t.ctx(c)}</p></details>
    </aside>
  );
}
