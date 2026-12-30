export const LOCALES = ["es", "en", "ru"] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = "es";
export const isLocale = (v: unknown): v is Locale => LOCALES.includes(v as Locale);
export const INTL: Record<Locale, string> = { es: "es-ES", en: "en-GB", ru: "ru-RU" };
export const LOCALE_NAMES: Record<Locale, string> = { es: "Español", en: "English", ru: "Русский" };

/** Dictionaries are plain objects per area: defineDict({es:{…},en:{…},ru:{…}}). Spanish defines the shape. */
export type Dict<T> = Record<Locale, T>;
type Widen<T> = { [K in keyof T]: T[K] extends string ? string : T[K] extends (...a: infer A) => string ? (...a: A) => string : T[K] extends readonly string[] ? readonly string[] : Widen<T[K]> };
export function defineDict<const T extends object>(d: { es: T; en: Widen<NoInfer<T>>; ru: Widen<NoInfer<T>> }): Dict<Widen<T>> {
  return d as unknown as Dict<Widen<T>>;
}
/** Spanish lives at the root, other languages under a prefix. */
export function localePath(locale: Locale, path: string) {
  if (locale === DEFAULT_LOCALE || !path.startsWith("/") || path.startsWith("/api/")) return path;
  return path === "/" ? `/${locale}` : `/${locale}${path}`;
}
export function plural(locale: Locale, n: number, forms: [one: string, few: string, many?: string]) {
  const c = new Intl.PluralRules(INTL[locale]).select(n);
  return c === "one" ? forms[0] : c === "few" ? forms[1] : (forms[2] ?? forms[1]);
}
