import "server-only";
import type { CardListing } from "./listings";
import { isLive } from "./listings";
import { listingPath, listingTitle } from "./format";
/** What the phone app may see of an ad. Whitelist: VIN, plate, phone and report file never leave through here. */
export const card = (l: CardListing) => {
  const now = new Date();
  return {
    id: l.id, title: listingTitle(l), path: listingPath(l), category: l.category, make: l.make, model: l.model, price: l.price, deal: l.deal, year: l.year, km: l.km, fuel: l.fuel, transmission: l.transmission, powerCv: l.powerCv, badge: l.badge, province: l.province, body: l.body,
    photo: l.photos[0]?.key ?? null, dealer: l.dealer ? { name: l.dealer.name, verified: l.dealer.status === "verified" } : null, sponsored: (!!l.topUntil && l.topUntil > now) || (!!l.highlightUntil && l.highlightUntil > now), live: isLive(l), status: l.status,
  };
};
export type Card = ReturnType<typeof card>;
export const full = (l: CardListing) => ({
  ...card(l), modelName: l.modelName, version: l.version, condition: l.condition, month: l.month, drivetrain: l.drivetrain, displacement: l.displacement, doors: l.doors, seats: l.seats, color: l.color, co2: l.co2, consumption: l.consumption, rangeKm: l.rangeKm, itvUntil: l.itvUntil, owners: l.owners,
  equipment: l.equipment, description: l.description, serviceBook: l.serviceBook, accidentFree: l.accidentFree, needsRepair: l.needsRepair, imported: l.imported, negotiable: l.negotiable, exchange: l.exchange, vatDeductible: l.vatDeductible, warrantyMonths: l.warrantyMonths,
  reportDate: l.reportStatus === "verified" ? l.reportDate : null, city: l.city, hasPhone: l.showPhone && !!l.phone, marketPrice: l.marketPrice, marketSample: l.marketSample, publishedAt: l.publishedAt, isDemo: l.isDemo, photos: l.photos.map((p) => ({ key: p.key, width: p.width, height: p.height })),
});
export type Full = ReturnType<typeof full>;
