export type Comparable = { price: number; year: number; km: number };
export type Deal = "great" | "good" | "fair" | "high";
export const MIN_SAMPLE = 5;
/**
 * Market reference: each comparable is moved to the subject's year (8 %/year) and mileage (0.35 % per 1,000 km),
 * then we take the median. Published at /como-calculamos-el-precio, so keep both in step.
 */
export function marketPrice(car: { year: number; km: number }, comps: Comparable[]): { price: number; low: number; high: number; sample: number } | null {
  if (comps.length < MIN_SAMPLE) return null;
  const adj = comps.map((c) => {
    const y = Math.pow(1.08, car.year - c.year);
    const k = Math.min(1.4, Math.max(0.6, 1 - ((car.km - c.km) / 1000) * 0.0035));
    return c.price * y * k;
  }).sort((a, b) => a - b);
  const q = (p: number) => { const i = (adj.length - 1) * p, f = Math.floor(i); return adj[f] + (adj[Math.min(f + 1, adj.length - 1)] - adj[f]) * (i - f); };
  const r = (n: number) => Math.round(n / 50) * 50;
  return { price: r(q(0.5)), low: r(q(0.25)), high: r(q(0.75)), sample: comps.length };
}
export function dealOf(price: number, market: number): Deal {
  const d = (price - market) / market;
  return d <= -0.12 ? "great" : d <= -0.04 ? "good" : d <= 0.08 ? "fair" : "high";
}
/** A price this far below market is a classic scam signal: goes to manual review. */
export const suspiciouslyCheap = (price: number, market: number | null) => market != null && price < market * 0.45;
