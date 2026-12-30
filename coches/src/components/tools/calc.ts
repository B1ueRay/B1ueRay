import { INTL, type Locale } from "@/i18n";
/** Pure sums behind the calculators. */
/** Equal instalments, fixed nominal yearly rate, monthly compounding, payment in arrears. */
export function instalment(amount: number, months: number, tin: number) {
  if (!(amount > 0) || !(months >= 1) || !(tin >= 0)) return null;
  const n = Math.round(months), i = tin / 1200;
  const monthly = i === 0 ? amount / n : (amount * i) / (1 - Math.pow(1 + i, -n));
  return { monthly, total: monthly * n, interest: monthly * n - amount };
}
export type Costs = { km?: number; use?: number; energy?: number; insurance?: number; tax?: number; itv?: number; service?: number; parking?: number; tolls?: number; loan?: number; loss?: number };
export function yearlyCosts(c: Costs) {
  const energy = ((c.km || 0) / 100) * (c.use || 0) * (c.energy || 0);
  const total = energy + (c.insurance || 0) + (c.tax || 0) + (c.itv || 0) + (c.service || 0) + (c.loss || 0) + 12 * ((c.parking || 0) + (c.tolls || 0) + (c.loan || 0));
  return { energy, total, month: total / 12, perKm: c.km ? total / c.km : null };
}
/** "12.500" and "12 500" are read as whole numbers. */
export const parseWhole = (s: string) => { const d = s.trim().replace(/[.,]\d{1,2}$/, "").replace(/\D/g, ""); return d ? Number(d.slice(0, 9)) : null; };
/** Accepts a comma or a point as the decimal mark. */
export const parseDecimal = (s: string) => { const t = s.replace(/\s/g, "").replace(",", "."); return /^\d{1,7}(\.\d*)?$/.test(t) ? Number(t) : null; };
/** "9.500,00 €": always with thousands separators, which Spanish otherwise omits in four-digit figures. */
export const money = (l: Locale, n: number) => new Intl.NumberFormat(INTL[l], { style: "currency", currency: "EUR", useGrouping: "always" } as Intl.NumberFormatOptions).format(Math.round(n * 100) / 100);
