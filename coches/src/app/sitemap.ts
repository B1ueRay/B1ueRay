import type { MetadataRoute } from "next";
import { and, desc, eq, gt, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { CATEGORIES } from "@/data/catalog";
import { allGuides } from "@/components/content/guides-data";
import { reviewedModels } from "@/components/content/reviews-data";
import { baseSlug } from "@/content/guides";
import { LEGAL_SLUGS } from "@/content/legal";
import { LOCALES, localePath, type Locale } from "@/i18n";
import { BRAND, isDemo } from "@/lib/brand";
import { listingPath } from "@/lib/format";
export const dynamic = "force-dynamic";
const PAGES = ["/", "/concesionarios", "/profesionales", "/publicidad", "/tasacion", "/guias", "/opiniones", "/herramientas", "/herramientas/transferencia", "/herramientas/financiacion", "/herramientas/contrato", "/herramientas/zbe", "/herramientas/gastos",
  "/compra-segura", "/como-ordenamos", "/como-calculamos-el-precio", "/contacto", "/denunciar", ...LEGAL_SLUGS.map((s) => `/legal/${s}`)];
/** Well under the limits of 50,000 URLs and 50 MB. Newest ads first if there are more. */
const MAX_LISTINGS = 15_000;
const abs = (l: Locale, p: string) => `${BRAND.url}${localePath(l, p)}`.replace(/\/$/, "") || BRAND.url;
const entry = (p: string, lastModified?: Date): MetadataRoute.Sitemap[number] => ({ url: abs("es", p), lastModified, alternates: { languages: Object.fromEntries(LOCALES.map((l) => [l, abs(l, p)])) } });
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  if (isDemo()) return [];
  const L = schema.listings, D = schema.dealers, live = and(eq(L.status, "active"), gt(L.expiresAt, new Date()));
  const [groups, ads, dealers, guides, reviews] = await Promise.all([
    db.select({ category: L.category, make: L.make, model: L.model, last: sql<string>`max(${L.updatedAt})` }).from(L).where(live).groupBy(L.category, L.make, L.model).limit(3000),
    db.select({ id: L.id, make: L.make, modelName: L.modelName, version: L.version, year: L.year, updatedAt: L.updatedAt }).from(L).where(live).orderBy(desc(L.updatedAt)).limit(MAX_LISTINGS),
    db.select({ slug: D.slug, createdAt: D.createdAt }).from(D).where(eq(D.status, "verified")).limit(5000), allGuides(), reviewedModels(3000),
  ]);
  const latest = (rows: typeof groups) => new Date(Math.max(...rows.map((r) => +new Date(r.last)))), makes = Object.values(Object.groupBy(groups, (g) => `/${g.category}/${g.make}`)).filter((x) => x != null);
  const byBase = Object.values(Object.groupBy(guides, (g) => baseSlug(g.slug))).filter((x) => x != null);
  return [
    ...PAGES.map((p) => entry(p)), ...CATEGORIES.map((c) => entry(`/${c}`)),
    ...makes.map((r) => entry(`/${r[0].category}/${r[0].make}`, latest(r))), ...groups.filter((g) => g.model).map((g) => entry(`/${g.category}/${g.make}/${g.model}`, new Date(g.last))),
    ...ads.map((a) => entry(listingPath(a), a.updatedAt)), ...dealers.map((d) => entry(`/concesionario/${d.slug}`)),
    ...reviews.map((r) => entry(`/opiniones/${r.make}/${r.model}`, new Date(r.last))),
    ...byBase.flatMap((v) => { const at = Object.fromEntries(v.map((g) => [g.locale, abs(g.locale as Locale, `/guias/${g.slug}`)])), main = v.find((g) => g.locale === "es") ?? v[0]; return [{ url: at[main.locale], lastModified: main.updatedAt, alternates: { languages: at } }]; }),
  ];
}
