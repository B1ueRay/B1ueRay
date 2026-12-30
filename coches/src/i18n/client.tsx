"use client";
import { createContext, useContext, type ComponentProps } from "react";
import NextLink from "next/link";
import { localePath, type Locale } from ".";
const Ctx = createContext<Locale>("es");
export function LocaleProvider({ locale, children }: { locale: Locale; children: React.ReactNode }) {
  return <Ctx.Provider value={locale}>{children}</Ctx.Provider>;
}
export const useLocale = () => useContext(Ctx);
/** Locale-aware link: always write the Spanish-root path ("/publicar"). */
export function Link({ href, ...p }: Omit<ComponentProps<typeof NextLink>, "href"> & { href: string }) {
  return <NextLink {...p} href={localePath(useLocale(), href)} />;
}
