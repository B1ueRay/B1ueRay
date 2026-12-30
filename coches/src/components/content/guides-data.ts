import "server-only";
import { and, desc, inArray, lte } from "drizzle-orm";
import { db, schema } from "@/db";
import { baseSlug, guideSlug } from "@/content/guides";
import type { Locale } from "@/i18n";
const A = schema.articles;
const published = () => lte(A.publishedAt, new Date());
/** Published guides in the visitor's language; those without a translation appear in Spanish. */
export async function listGuides(l: Locale) {
  const rows = await db.select({ slug: A.slug, locale: A.locale, title: A.title, excerpt: A.excerpt, topic: A.topic }).from(A).where(and(published(), inArray(A.locale, ["es", l]))).orderBy(desc(A.publishedAt), A.id).limit(400);
  const mine = new Set(rows.filter((r) => r.locale === l).map((r) => baseSlug(r.slug)));
  return rows.filter((r) => r.locale === l || !mine.has(baseSlug(r.slug)));
}
/** The article plus its published translations by locale. */
export async function getGuide(slug: string) {
  const base = baseSlug(slug), rows = await db.select().from(A).where(and(published(), inArray(A.slug, [...new Set([slug, base, guideSlug(base, "en"), guideSlug(base, "ru")])])));
  const a = rows.find((r) => r.slug === slug);
  return a ? { a, versions: Object.fromEntries(rows.map((r) => [r.locale, r.slug])) as Partial<Record<Locale, string>> } : null;
}
export const allGuides = () => db.select({ slug: A.slug, locale: A.locale, updatedAt: A.updatedAt }).from(A).where(published()).limit(2000);
