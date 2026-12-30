import type { schema } from "@/db";
import { es } from "./guides-es";
import { en } from "./guides-en";
import { ru } from "./guides-ru";
export type GuideText = { title: string; excerpt: string; body: string };
export const TOPICS = ["comprar", "vender", "tramites", "problemas"] as const;
/** Spanish slug and topic. Other languages use the same slug with -en or -ru. */
export const GUIDE_INDEX = {
  "revisar-coche-antes-de-comprar": "comprar", "informe-dgt-como-leerlo": "comprar", "etiqueta-ambiental-y-zbe": "comprar", "comprar-electrico-usado": "comprar",
  "vender-coche-rapido": "vender", "cambio-de-titularidad-paso-a-paso": "tramites", "importar-coche-a-espana": "tramites", "vicios-ocultos-como-reclamar": "problemas", "estafas-coches-segunda-mano": "problemas",
} as const satisfies Record<string, (typeof TOPICS)[number]>;
export type GuideSlug = keyof typeof GUIDE_INDEX;
export const guideSlug = (base: string, locale: string) => (locale === "es" ? base : `${base}-${locale}`);
export const baseSlug = (slug: string) => slug.replace(/-(en|ru)$/, "");
const at = new Date("2026-12-26T09:00:00Z");
export const GUIDES: (typeof schema.articles.$inferInsert)[] = (Object.keys(GUIDE_INDEX) as GuideSlug[]).flatMap((base) =>
  Object.entries({ es, en, ru }).map(([locale, t]) => ({ slug: guideSlug(base, locale), locale, topic: GUIDE_INDEX[base], publishedAt: at, updatedAt: at, ...t[base], body: t[base].body.trim() })));
