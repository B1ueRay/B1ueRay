import "server-only";
import { headers } from "next/headers";
import { DEFAULT_LOCALE, isLocale, localePath, type Locale } from ".";
export async function getLocale(): Promise<Locale> {
  const l = (await headers()).get("x-locale");
  return isLocale(l) ? l : DEFAULT_LOCALE;
}
export async function lp(path: string) {
  return localePath(await getLocale(), path);
}
/** canonical + hreflang for generateMetadata */
export async function alternates(path: string) {
  const l = await getLocale();
  return {
    canonical: localePath(l, path),
    languages: { es: localePath("es", path), en: localePath("en", path), ru: localePath("ru", path), "x-default": path },
  };
}
