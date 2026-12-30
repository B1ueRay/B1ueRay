/**
 * Estimated DGT environmental badge from fuel and first registration year.
 * Criteria: Orden PCI/810/2018, Annex VIII RGV. The real badge depends on the homologated Euro standard, so the UI says "estimated".
 */
export function estimateBadge(fuel: string, year: number, rangeKm?: number | null, category = "coches"): "0" | "ECO" | "C" | "B" | "none" {
  if (fuel === "electrico") return "0";
  if (fuel === "phev" && (rangeKm ?? 0) >= 40) return "0";
  if (category === "motos") return year >= 2007 ? "C" : year >= 2003 ? "B" : "none";
  const petrol = year >= 2006 ? "C" : year >= 2001 ? "B" : "none";
  const diesel = year >= 2015 ? "C" : year >= 2006 ? "B" : "none";
  if (fuel === "hibrido" || fuel === "phev" || fuel === "glp" || fuel === "gnc") return petrol === "C" ? "ECO" : petrol;
  return fuel === "diesel" ? diesel : petrol;
}
