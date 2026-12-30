import type { Locale } from "@/i18n";
/** Prices in cents. Private products include 21 % IVA; dealer plans are shown with and without IVA. All are one-off: nothing renews by itself. */
export const VAT = 0.21;
export const netOf = (gross: number) => Math.round(gross / (1 + VAT));
export const vatOf = (gross: number) => gross - netOf(gross);
export const FREE_ACTIVE_ADS = 3; // private sellers
export type Product = { id: string; kind: "listing" | "dealer" | "ads"; cents: number; days: number; effects?: ("top" | "highlight" | "home" | "bump")[]; plan?: string; impressions?: number; name: Record<Locale, string>; text: Record<Locale, string> };
export const PRODUCTS: Product[] = [
  { id: "impulso", kind: "listing", cents: 499, days: 7, effects: ["bump", "highlight"], name: { es: "Impulso", en: "Boost", ru: "Импульс" }, text: { es: "Renueva la fecha y destaca el anuncio en color durante 7 días.", en: "Refreshes the date and highlights the ad for 7 days.", ru: "Обновляет дату и выделяет объявление цветом на 7 дней." } },
  { id: "destacado", kind: "listing", cents: 999, days: 14, effects: ["bump", "highlight", "top"], name: { es: "Destacado", en: "Top", ru: "Топ" }, text: { es: "Primeros puestos en los resultados durante 14 días, marcado como patrocinado.", en: "First positions in results for 14 days, labelled as sponsored.", ru: "Первые места в выдаче на 14 дней с пометкой «реклама»." } },
  { id: "maximo", kind: "listing", cents: 1999, days: 30, effects: ["bump", "highlight", "top", "home"], name: { es: "Máximo", en: "Maximum", ru: "Максимум" }, text: { es: "Todo lo anterior durante 30 días y además en la portada.", en: "All of the above for 30 days, plus the home page.", ru: "Всё вышеперечисленное на 30 дней плюс главная страница." } },
  { id: "plan-basico", kind: "dealer", cents: 4719, days: 30, plan: "basico", name: { es: "Básico", en: "Basic", ru: "Базовый" }, text: { es: "Hasta 15 vehículos activos.", en: "Up to 15 active vehicles.", ru: "До 15 активных машин." } },
  { id: "plan-pro", kind: "dealer", cents: 10769, days: 30, plan: "pro", name: { es: "Pro", en: "Pro", ru: "Про" }, text: { es: "Hasta 50 vehículos, importación CSV y 5 anuncios destacados incluidos.", en: "Up to 50 vehicles, CSV import and 5 top ads included.", ru: "До 50 машин, импорт CSV и 5 топ-объявлений." } },
  { id: "plan-plus", kind: "dealer", cents: 21659, days: 30, plan: "plus", name: { es: "Plus", en: "Plus", ru: "Плюс" }, text: { es: "Hasta 150 vehículos, importación CSV y 15 anuncios destacados incluidos.", en: "Up to 150 vehicles, CSV import and 15 top ads included.", ru: "До 150 машин, импорт CSV и 15 топ-объявлений." } },
  { id: "ads-10k", kind: "ads", cents: 12100, days: 30, impressions: 10000, name: { es: "10.000 impresiones", en: "10,000 impressions", ru: "10 000 показов" }, text: { es: "Banner propio, máximo 30 días.", en: "Own banner, up to 30 days.", ru: "Свой баннер, до 30 дней." } },
  { id: "ads-50k", kind: "ads", cents: 48400, days: 60, impressions: 50000, name: { es: "50.000 impresiones", en: "50,000 impressions", ru: "50 000 показов" }, text: { es: "Banner propio, máximo 60 días.", en: "Own banner, up to 60 days.", ru: "Свой баннер, до 60 дней." } },
];
export const findProduct = (id: string) => PRODUCTS.find((p) => p.id === id);
export const PLAN_LIMITS: Record<string, { ads: number; top: number; csv: boolean }> = {
  free: { ads: 3, top: 0, csv: false }, basico: { ads: 15, top: 0, csv: false }, pro: { ads: 50, top: 5, csv: true }, plus: { ads: 150, top: 15, csv: true },
};
export const activePlan = (d: { plan: string; planUntil: Date | null }) => (d.plan !== "free" && d.planUntil && d.planUntil > new Date() ? d.plan : "free");
