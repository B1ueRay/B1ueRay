import type { Metadata, Viewport } from "next";
import { Suspense } from "react";
import "./globals.css";
import { LocaleProvider } from "@/i18n/client";
import { getLocale } from "@/i18n/server";
import { common } from "@/i18n/common";
import { INTL } from "@/i18n";
import { BRAND, isDemo } from "@/lib/brand";
import { Header, TabBar } from "@/components/header";
import { Footer } from "@/components/footer";
import { CompareBar } from "@/components/compare";
import { RegisterSW } from "@/components/register-sw";

const about = {
  es: "Compra y vende coches, motos, furgonetas y autocaravanas en España, con el precio de mercado a la vista.",
  en: "Buy and sell cars, motorbikes, vans and motorhomes in Spain, with the market price in plain sight.",
  ru: "Покупайте и продавайте авто, мото, фургоны и автодома в Испании и сразу видите рыночную цену.",
};
const title = { es: "Coches de segunda mano en España", en: "Used cars in Spain", ru: "Авто с пробегом в Испании" };
export async function generateMetadata(): Promise<Metadata> {
  const l = await getLocale();
  return {
    metadataBase: new URL(BRAND.url), title: { default: `${BRAND.name}: ${title[l]}`, template: `%s | ${BRAND.name}` }, description: about[l],
    applicationName: BRAND.name, openGraph: { siteName: BRAND.name, locale: INTL[l].replace("-", "_"), type: "website" },
    robots: isDemo() ? { index: false, follow: false } : undefined, appleWebApp: { capable: true, title: BRAND.name, statusBarStyle: "default" },
  };
}
export const viewport: Viewport = { themeColor: "#0a4a9e", viewportFit: "cover" };
export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const l = await getLocale();
  return (
    <html lang={l}><body>
      <LocaleProvider locale={l}>
        <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:bg-paper focus:p-3">{common[l].skip}</a>
        <Suspense><Header /></Suspense>
        <main id="main" tabIndex={-1} className="outline-none">{children}</main>
        <Footer /><TabBar /><CompareBar /><RegisterSW />
      </LocaleProvider>
    </body></html>
  );
}
