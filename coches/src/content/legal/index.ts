import type { Locale } from "@/i18n";
import { BRAND, operator, TERMS_VERSION } from "@/lib/brand";
import { MIN_SAMPLE } from "@/lib/pricing";
import { FREE_ACTIVE_ADS, netOf, PLAN_LIMITS, PRODUCTS, VAT } from "@/lib/products";
import { eurCents, num } from "@/lib/format";
import { es } from "./es";
import { en } from "./en";
import { ru } from "./ru";
export const LEGAL_SLUGS = ["aviso-legal", "privacidad", "cookies", "condiciones", "condiciones-profesionales", "accesibilidad"] as const;
export type LegalSlug = (typeof LEGAL_SLUGS)[number];
/** Values that come from the code, so the documents cannot drift from what the product does. */
export type LegalCtx = {
  brand: string; url: string; version: string; name: string; nif: string; address: string; registry: string; email: string; phone: string;
  listingDays: number; freeAds: number; dealerFreeAds: number; minSample: number; vat: string; google: boolean;
  keep: { outbox: number; notifications: number; audit: number; drafts: number }; promos: string; plans: string; adPacks: string;
};
export type LegalDocs = Record<LegalSlug, (c: LegalCtx) => { title: string; body: string }>;
export const isLegalSlug = (s: string): s is LegalSlug => (LEGAL_SLUGS as readonly string[]).includes(s);
const EMPTY: Record<Locale, (env: string) => string> = { es: (e) => `**[sin configurar: ${e}]**`, en: (e) => `**[not configured: ${e}]**`, ru: (e) => `**[не настроено: ${e}]**` };
export function legalDoc(slug: LegalSlug, l: Locale, live: Pick<LegalCtx, "listingDays" | "keep" | "google">) {
  const o = operator(), miss = EMPTY[l], days = { es: "días", en: "days", ru: "дн." }[l], up = { es: "vehículos", en: "vehicles", ru: "машин" }[l];
  const kind = (k: string) => PRODUCTS.filter((p) => p.kind === k);
  return { es, en, ru }[l][slug]({
    brand: BRAND.name, url: BRAND.url, version: TERMS_VERSION, name: o.name || miss("OPERATOR_NAME"), nif: o.nif || miss("OPERATOR_NIF"), address: o.address || miss("OPERATOR_ADDRESS"),
    email: o.email || miss("OPERATOR_EMAIL"), registry: o.registry, phone: o.phone, freeAds: FREE_ACTIVE_ADS, dealerFreeAds: PLAN_LIMITS.free.ads, minSample: MIN_SAMPLE, vat: `${VAT * 100} %`, ...live,
    promos: kind("listing").map((p) => `| ${p.name[l]} | ${eurCents(l, p.cents)} | ${p.text[l]} |`).join("\n"),
    plans: kind("dealer").map((p) => `| ${p.name[l]} | ${eurCents(l, netOf(p.cents))} | ${eurCents(l, p.cents)} | ${PLAN_LIMITS[p.plan!].ads} ${up}, ${p.days} ${days} |`).join("\n"),
    adPacks: kind("ads").map((p) => `| ${num(l, p.impressions!)} | ${eurCents(l, netOf(p.cents))} | ${eurCents(l, p.cents)} | ${p.days} ${days} |`).join("\n"),
  });
}
