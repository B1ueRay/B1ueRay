import type { Listing } from "@/db/schema";
import type { Locale } from "@/i18n";
import { label, labels } from "@/i18n/labels";
import { publish } from "@/i18n/publish";
import { day, listingTitle, num } from "@/lib/format";
import { makeName } from "@/data/catalog";
/** Plain text from the facts the seller entered. Adds nothing that was not entered. */
export function composeDescription(locale: Locale, l: Listing, province: string): string {
  const w = publish[locale].w, d = labels[locale], low = (s: string) => (locale === "en" || /^[A-Z]{2}/.test(s) ? s : s.charAt(0).toLowerCase() + s.slice(1));
  const car = l.make ? listingTitle({ make: l.make, modelName: l.modelName, version: l.version }) : makeName(l.make);
  const first = [w.sell(car), l.year ? w.year(String(l.year)) : "", l.km >= 0 ? w.km(num(locale, l.km)) : ""].filter(Boolean).join(", ") + ".";
  const tech = [l.condition === "km0" ? w.km0 : l.condition === "new" ? w.isNew : "", l.fuel && l.transmission ? w.engine(low(label(d.fuel, l.fuel)), low(label(d.transmission, l.transmission))) : "", l.powerCv ? w.power(l.powerCv) : "", l.badge && l.badge !== "none" ? w.badge(l.badge) : ""];
  const past = [l.owners ? w.owners(l.owners) : "", l.serviceBook ? w.service : "", l.accidentFree ? w.accident : "", l.imported ? w.imported : "", l.itvUntil ? w.itv(day(locale, l.itvUntil)) : "", l.warrantyMonths ? w.warranty(l.warrantyMonths) : "", l.needsRepair ? w.repair : ""];
  const equip = l.equipment.length ? w.equip(l.equipment.map((e) => low(label(d.equip, e))).join(", ")) : "";
  const place = [l.city, province].filter((x, i, a) => x && a.indexOf(x) === i).join(", ");
  return [first, tech.filter(Boolean).join(" "), past.filter(Boolean).join(" "), equip, [l.exchange ? w.exchange : "", place ? w.end(place) : ""].filter(Boolean).join(" ")].filter(Boolean).join("\n\n");
}
