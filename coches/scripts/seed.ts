/** Demo data: fictional ads with illustrated photos. Refuses to run on a real site. Usage: DEMO_MODE=true npm run db:seed */
if (process.env.DEMO_MODE !== "true") { console.error("Seed creates fictional ads and only runs with DEMO_MODE=true"); process.exit(1); }
import sharp from "sharp";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { eq, sql } from "drizzle-orm";
import { hashPassword } from "better-auth/crypto";
import { db, schema } from "../src/db";
import { BODIES, CATALOG, COLOR_HEX, EQUIPMENT, makeName, type Category } from "../src/data/catalog";
import { PROVINCES, provinceName } from "../src/data/provinces";
import { estimateBadge } from "../src/lib/badge";
import { sceneSvg } from "../src/lib/car-svg";
import { dealOf, marketPrice } from "../src/lib/pricing";
import { normalize } from "../src/lib/slug";
import { TERMS_VERSION } from "../src/lib/brand";
if ((await db.select({ n: sql<number>`count(*)::int` }).from(schema.listings))[0].n) { console.log("Already seeded"); process.exit(0); }

let s = 20261226; const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
const pick = <T,>(a: readonly T[]) => a[Math.floor(rnd() * a.length)], int = (a: number, b: number) => a + Math.floor(rnd() * (b - a + 1));
const PASS = process.env.DEMO_PASSWORD || "RodavoDemo2026", hash = await hashPassword(PASS), now = Date.now(), DAY = 864e5;
const mkUser = async (id: string, name: string, email: string, role = "user", province = "madrid") => {
  await db.insert(schema.user).values({ id, name, email, role, province, emailVerified: true, termsVersion: TERMS_VERSION, termsAcceptedAt: new Date(), phone: "600 000 000", createdAt: new Date(now - 200 * DAY) });
  await db.insert(schema.account).values({ id: `acc-${id}`, accountId: id, providerId: "credential", userId: id, password: hash });
};
await mkUser("demo-admin", "Ada Demo", "admin@rodavo.test", "admin"); await mkUser("demo-mod", "Mario Demo", "moderador@rodavo.test", "moderator");
await mkUser("demo-buyer", "Lucía Demo", "comprador@rodavo.test"); await mkUser("demo-seller", "Pablo Demo", "vendedor@rodavo.test", "user", "valencia");
const names = ["Elena", "Jorge", "Marta", "Iván", "Nuria", "Raúl"]; for (const [i, n] of names.entries()) await mkUser(`demo-p${i}`, `${n} Demo`, `particular${i}@rodavo.test`);
const dealers: { id: number; owner: string; prov: string }[] = [];
for (const [i, [n, p]] of ([["Motor Ejemplo Madrid", "madrid"], ["Autos Ficticios Barcelona", "barcelona"], ["Ocasión Demo Valencia", "valencia"], ["Ejemplo Motor Sevilla", "sevilla"]] as const).entries()) {
  const o = `demo-d${i}`; await mkUser(o, `${n}`, `dealer${i}@rodavo.test`, "user", p);
  const [d] = await db.insert(schema.dealers).values({ ownerId: o, slug: normalize(n).replace(/ /g, "-"), name: n, legalName: `${n} (empresa ficticia)`, nif: "B00000000", registry: "Dato de ejemplo", address: "Calle Ejemplo 1", postalCode: "00000", city: provinceName(p), province: p, phone: "900 000 000", email: `dealer${i}@rodavo.test`, description: "Concesionario ficticio para la demostración.", hours: "L-V 9:30-14:00, 16:30-20:00", selfCertifiedAt: new Date(), status: "verified", plan: "plus", planUntil: new Date(now + 300 * DAY) }).returning();
  dealers.push({ id: d.id, owner: o, prov: p });
}
// [category, make, model, body, new price, cv, cc, fuels]
type Spec = [Category, string, string, string, number, number, number, string[]];
const specs: Spec[] = [
  ["coches", "seat", "ibiza", "utilitario", 19500, 95, 999, ["gasolina", "diesel"]], ["coches", "seat", "leon", "compacto", 26500, 130, 1498, ["gasolina", "diesel", "hibrido"]], ["coches", "seat", "arona", "suv", 23500, 110, 999, ["gasolina"]],
  ["coches", "volkswagen", "golf", "compacto", 31000, 130, 1498, ["gasolina", "diesel"]], ["coches", "volkswagen", "tiguan", "suv", 40000, 150, 1968, ["diesel", "phev"]], ["coches", "renault", "clio", "utilitario", 19800, 90, 999, ["gasolina", "diesel", "hibrido"]], ["coches", "renault", "megane", "familiar", 26000, 115, 1461, ["diesel"]],
  ["coches", "peugeot", "208", "utilitario", 21000, 100, 1199, ["gasolina", "electrico"]], ["coches", "peugeot", "3008", "suv", 35500, 130, 1199, ["gasolina", "diesel"]], ["coches", "audi", "a3", "compacto", 34500, 150, 1498, ["gasolina", "diesel"]], ["coches", "bmw", "serie-3", "berlina", 48500, 190, 1995, ["diesel", "gasolina"]],
  ["coches", "mercedes-benz", "clase-a", "compacto", 37500, 136, 1332, ["gasolina", "diesel"]], ["coches", "toyota", "corolla", "compacto", 28500, 140, 1798, ["hibrido"]], ["coches", "toyota", "yaris", "utilitario", 22500, 116, 1490, ["hibrido"]], ["coches", "dacia", "sandero", "utilitario", 14500, 90, 999, ["gasolina", "glp"]], ["coches", "hyundai", "tucson", "suv", 33500, 150, 1598, ["gasolina", "hibrido"]],
  ["coches", "tesla", "model-3", "berlina", 42000, 283, 0, ["electrico"]], ["coches", "mazda", "mx-5", "cabrio", 33000, 132, 1496, ["gasolina"]], ["coches", "ford", "mustang", "coupe", 55000, 450, 5038, ["gasolina"]], ["coches", "citroen", "c4-picasso", "monovolumen", 25500, 120, 1560, ["diesel"]],
  ["motos", "honda", "sh125i", "scooter", 4300, 13, 125, ["gasolina"]], ["motos", "yamaha", "mt-07", "naked", 8200, 73, 689, ["gasolina"]], ["motos", "bmw", "r-1250-gs", "trail", 19500, 136, 1254, ["gasolina"]],
  ["furgonetas", "ford", "transit-custom", "furgon", 35000, 130, 1995, ["diesel"]], ["furgonetas", "volkswagen", "transporter", "combi", 41000, 150, 1968, ["diesel"]], ["furgonetas", "toyota", "hilux", "pickup", 42000, 150, 2393, ["diesel"]], ["autocaravanas", "volkswagen", "california", "camper", 72000, 150, 1968, ["diesel"]], ["autocaravanas", "adria", "coral", "capuchina", 78000, 140, 2179, ["diesel"]],
];
const colors = ["blanco", "negro", "gris", "plata", "azul", "rojo", "verde"], provs = ["madrid", "madrid", "madrid", "barcelona", "barcelona", "valencia", "valencia", "sevilla", "malaga", "alicante", "zaragoza", "murcia", "bizkaia", "a-coruna", "illes-balears", "asturias"];
const root = path.resolve(process.env.STORAGE_DIR || ".data/files", "p"); await mkdir(root, { recursive: true });
const made = new Set<string>();
async function art(body: string, color: string, v: number) {
  const key = `p/demo-${body}-${color}-${v}`;
  if (!made.has(key)) { made.add(key); const img = sharp(Buffer.from(sceneSvg(body, COLOR_HEX[color], v))); await Promise.all([writeFile(path.join(root, `demo-${body}-${color}-${v}-l.webp`), await img.clone().webp({ quality: 82 }).toBuffer()), writeFile(path.join(root, `demo-${body}-${color}-${v}-s.webp`), await img.clone().resize(560).webp({ quality: 78 }).toBuffer())]); }
  return key;
}
type Row = typeof schema.listings.$inferInsert; const rows: Row[] = [], Y = new Date().getFullYear();
for (const sp of specs) for (let i = 0; i < (sp[0] === "coches" ? 9 : 6); i++) {
  const [category, make, model, body, base, cv, cc, fuels] = sp, age = int(1, 11), year = Y - age, fuel = pick(fuels), km = Math.round((age * int(7000, 19000) * (category === "motos" ? 0.4 : 1)) / 100) * 100;
  const price = Math.max(1200, Math.round((base * Math.pow(0.88, age) * (1 - Math.min(0.25, km / 900000)) * (0.86 + rnd() * 0.28)) / 50) * 50), D = rnd() < 0.45 ? pick(dealers) : null, province = D?.prov ?? pick(provs), at = new Date(now - int(1, 40) * DAY - int(0, 80000) * 1000);
  const modelName = CATALOG[category].find((m) => m.slug === make)!.models.find((m) => m.slug === model)!.name, color = pick(colors), rangeKm = fuel === "electrico" ? int(280, 480) : fuel === "phev" ? 50 : null;
  const eq0 = category === "motos" ? ["abs", "faros_led"] : Object.values(EQUIPMENT).flat().filter(() => rnd() < 0.45);
  rows.push({ sellerId: D?.owner ?? (i === 0 && (make === "seat" && model !== "arona") ? "demo-seller" : `demo-p${int(0, 5)}`), dealerId: D?.id, status: "active", category, make, model, modelName, version: cc && category !== "motos" ? `${(cc / 1000).toFixed(1).replace(".", ",")} ${cv} CV` : "", year, month: int(1, 12), km, price, fuel, transmission: fuel === "hibrido" || fuel === "electrico" || rnd() < 0.35 ? "automatico" : "manual", body, drivetrain: category === "motos" ? null : body === "suv" && rnd() < 0.3 ? "4x4" : "delantera", powerCv: cv, displacement: fuel === "electrico" ? null : cc || null, doors: category === "motos" ? null : body === "coupe" || body === "cabrio" ? 2 : 5, seats: category === "motos" ? 2 : body === "cabrio" ? 2 : body === "monovolumen" ? 7 : 5, color, badge: estimateBadge(fuel, year, rangeKm, category), rangeKm, itvUntil: age >= 4 ? new Date(now + int(30, 600) * DAY).toISOString().slice(0, 10) : null, owners: int(1, Math.min(3, age)), equipment: eq0, description: `Anuncio de ejemplo. ${makeName(make)} ${modelName} de ${year} con ${km.toLocaleString("es-ES", { useGrouping: "always" } as Intl.NumberFormatOptions)} km, en ${provinceName(province)}. Los datos son ficticios y sirven para enseñar cómo funciona la web.`, serviceBook: rnd() < 0.7, accidentFree: rnd() < 0.6, negotiable: rnd() < 0.4, exchange: rnd() < 0.2, vatDeductible: !!D && category === "furgonetas", warrantyMonths: D ? 12 : null, province, city: provinceName(province), phone: D ? "900 000 000" : "600 000 000", showPhone: true, publishedAt: at, bumpedAt: at, expiresAt: new Date(now + 365 * DAY), isDemo: true, createdAt: at });
}
rows.sort((a, b) => +a.publishedAt! - +b.publishedAt!);
for (const [i, r] of rows.entries()) {
  const near = rows.filter((x) => x !== r && x.make === r.make && x.model === r.model && Math.abs(x.year - r.year) <= 3), same = near.filter((x) => x.fuel === r.fuel), m = marketPrice(r, same.length >= 5 ? same : near);
  const promo = i % 37 === 5 ? { topUntil: new Date(now + 14 * DAY), highlightUntil: new Date(now + 14 * DAY) } : {}, home = i % 60 === 7 ? { homeUntil: new Date(now + 30 * DAY) } : {};
  const [l] = await db.insert(schema.listings).values({ ...r, ...promo, ...home, marketPrice: m?.price, marketSample: m?.sample, deal: m ? dealOf(r.price, m.price) : null, searchText: normalize([makeName(r.make), r.modelName, r.version, r.year, r.fuel, r.body, provinceName(r.province)].join(" ")) }).returning({ id: schema.listings.id });
  await db.insert(schema.photos).values(await Promise.all([0, 1, 2].map(async (v) => ({ listingId: l.id, key: await art(r.body, r.color!, (v + i) % 2 === 0 && v < 2 ? 0 : v < 2 ? 1 : 2), width: 1200, height: 900, position: v }))));
  await db.insert(schema.priceHistory).values(i % 4 === 0 ? [{ listingId: l.id, price: r.price + 500, createdAt: r.publishedAt! }, { listingId: l.id, price: r.price, createdAt: new Date(+r.publishedAt! + DAY / 2) }] : [{ listingId: l.id, price: r.price, createdAt: r.publishedAt! }]);
}
// One ad in every state the back office needs to show
const [first] = await db.select().from(schema.listings).where(eq(schema.listings.sellerId, "demo-seller")).limit(1);
if (first) { const { id: _id, ...copy } = first; void _id; const [p] = await db.insert(schema.listings).values({ ...copy, status: "pending", publishedAt: null, bumpedAt: null, expiresAt: null, topUntil: null, highlightUntil: null, homeUntil: null }).returning(); await db.insert(schema.photos).values({ listingId: p.id, key: await art(copy.body, copy.color!, 0), width: 1200, height: 900 }); }
await db.insert(schema.adCampaigns).values(["home", "results", "listing"].map((placement) => ({ ownerId: "demo-admin", advertiser: "Taller Ejemplo (ficticio)", payer: "Taller Ejemplo (ficticio)", title: "Revisión antes de comprar", body: "Anuncio de demostración: así se ve un espacio publicitario.", cta: "Ver más", url: "https://example.com", placement, status: "active", impressionsBought: 1_000_000, startsAt: new Date(now - DAY) })));
try { const { GUIDES } = await import("../src/content/guides"); if (GUIDES.length) await db.insert(schema.articles).values(GUIDES); } catch (e) { console.warn("Guides skipped:", (e as Error).message); }
console.log(`Seeded ${rows.length} ads, ${PROVINCES.length} provinces, ${BODIES.coches.length} car bodies. Demo password: ${PASS}`);
process.exit(0);
