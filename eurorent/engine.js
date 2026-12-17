// Pure pricing, search, trust and risk logic. No DOM. Tested by tests/engine.test.js.
import { CITIES, CLASSES, COUNTRIES, SUPPLIERS, DISPOSABLE_EMAIL_DOMAINS } from "./data.js";

const HOUR = 3600e3;
export const GRACE_MINUTES = 59;
export const cityById = (id) => CITIES.find((c) => c.id === id);
const round2 = (n) => Math.round(n * 100) / 100;

// Inputs are local wall-clock times at the rental desk ("YYYY-MM-DDTHH:MM").
// Parse them as UTC so a DST switch in the viewer's zone never adds a day.
export const wall = (s) => Date.parse(String(s).slice(0, 16) + ":00Z");

// Rental days: 24h blocks, with a 59-minute grace period, minimum one day.
export function rentalDays(pickup, dropoff) {
  const ms = wall(dropoff) - wall(pickup);
  if (!Number.isFinite(ms) || ms <= 0) return 0;
  return Math.max(1, Math.ceil((ms - GRACE_MINUTES * 60e3) / (24 * HOUR)));
}

export function distanceKm(a, b) {
  const r = (d) => (d * Math.PI) / 180;
  const dLat = r(b.lat - a.lat), dLon = r(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(dLon / 2) ** 2;
  return Math.round(2 * 6371 * Math.asin(Math.sqrt(h)) * 1.25); // 1.25 = road factor
}

export function seasonFactor(date) {
  const m = Number(String(date).slice(5, 7));
  if (m === 7 || m === 8) return 1.35;
  if (m === 6) return 1.15;
  if (m === 9 || m === 12) return 1.1;
  if (m <= 3) return 0.85;
  return 1;
}

export function durationDiscount(days) {
  if (days >= 28) return 0.25;
  if (days >= 14) return 0.15;
  if (days >= 7) return 0.1;
  return 0;
}

// Deterministic demo availability 0..4 per supplier/city/class/date.
export function availability(supplierId, cityId, cls, pickup) {
  const key = `${supplierId}|${cityId}|${cls}|${String(pickup).slice(0, 10)}`;
  let h = 2166136261;
  for (const ch of key) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  const v = (h >>> 0) % 9;
  return v < 1 ? 0 : Math.min(4, v); // ~11% sold out
}

// Bayesian rating + fulfilment + complaints + KYB, 0..100.
export function trustScore(s) {
  const prior = 4.0, weight = 200;
  const bayes = (s.rating * s.reviews + prior * weight) / (s.reviews + weight); // 1..5
  const ratingPart = ((bayes - 1) / 4) * 50;
  const fulfilPart = Math.max(0, (s.fulfilment - 0.9) / 0.1) * 25;
  const complaintPart = Math.max(0, 1 - s.complaints / 6) * 15;
  const kybPart = s.kyb ? 10 : 0;
  return Math.round(ratingPart + fulfilPart + complaintPart + kybPart);
}

// Countries the car will be in, other than the pickup country.
export function borderCountries(query) {
  const p = cityById(query.pickupCity), d = cityById(query.dropoffCity || query.pickupCity);
  const set = new Set(query.countries || []);
  if (d && d.country !== p.country) set.add(d.country);
  set.delete(p.country);
  return [...set];
}

function crossBorderCheck(s, cls, countries) {
  for (const c of countries) {
    const info = COUNTRIES[c];
    if (!info) return `Неизвестная страна ${c}`;
    if (info.zone === "sanctioned") return `Въезд в ${info.name} запрещён (санкции ЕС)`;
    if (info.zone === "blocked") return `Прокатчики не страхуют выезд в ${info.name}`;
    const cb = s.crossBorder;
    if (cb.onlyCountries && !cb.onlyCountries.includes(c)) return `Выезд в ${info.name} не разрешён прокатчиком`;
    if (cb.banned.includes(c) || !cb.zones.includes(info.zone)) return `Выезд в ${info.name} не разрешён прокатчиком`;
    if ((cb.classBans[cls] || []).includes(info.zone)) return `Класс «${CLASSES[cls].label}» нельзя вывозить в ${info.name}`;
  }
  return null;
}

export const COVERAGE = {
  basic: { label: "Базовая (в цене)", perDay: () => 0 },
  full: { label: "Защита от франшизы (лицензированный партнёр-страховщик)", perDay: (excess) => round2(6 + excess * 0.004) },
};

// One offer = supplier × class. Returns { ok, quote } or { ok:false, reason }.
export function quoteOffer(s, cls, query) {
  const c = CLASSES[cls];
  const days = rentalDays(query.pickup, query.dropoff);
  if (!days) return { ok: false, reason: "Некорректные даты" };
  const pickupCity = cityById(query.pickupCity);
  const dropCity = cityById(query.dropoffCity || query.pickupCity);
  if (!s.cities.includes(pickupCity.id)) return { ok: false, reason: "Нет стойки в городе выдачи", silent: true };
  if (!s.classes.includes(cls)) return { ok: false, reason: "Нет такого класса", silent: true };
  if (!s.cities.includes(dropCity.id)) return { ok: false, reason: `Нет офиса возврата в ${dropCity.name}` };
  const age = Number(query.driverAge);
  if (age < s.minAge) return { ok: false, reason: `Минимальный возраст ${s.minAge}` };
  if (age > s.maxAge) return { ok: false, reason: `Максимальный возраст ${s.maxAge}` };
  if (query.cardType === "debit" && !s.debitOk) return { ok: false, reason: "Требует кредитную карту для депозита" };
  const avail = availability(s.id, pickupCity.id, cls, query.pickup);
  if (!avail) return { ok: false, reason: "Нет машин этого класса на даты" };

  const countries = borderCountries(query);
  const cbErr = crossBorderCheck(s, cls, countries);
  if (cbErr) return { ok: false, reason: cbErr };

  let oneWayFee = 0, distance = 0;
  if (dropCity.id !== pickupCity.id) {
    distance = distanceKm(pickupCity, dropCity);
    if (dropCity.country === pickupCity.country) oneWayFee = s.oneWay.domestic;
    else if (!s.oneWay.international) return { ok: false, reason: "Международный one-way не поддерживается" };
    else oneWayFee = round2(s.oneWay.intlBase + s.oneWay.intlPerKm * distance);
  }

  const dayRate = round2(c.rate * s.priceIndex * seasonFactor(query.pickup));
  const base = round2(dayRate * days); // before duration discount
  const discount = round2(base * durationDiscount(days));
  const youngDays = Math.min(days, 10);
  const youngFee = age < s.youngUntil ? round2(s.youngFeeDay * youngDays) : 0;
  const airportFee = query.airport ? s.airportFee : 0;
  const crossBorderFee = countries.length ? s.crossBorder.fee : 0;
  const fuelCharge = s.fuel === "pre-purchase" ? (s.fuelCharge?.[cls] ?? 90) : 0;
  const excess = Math.round(c.excess * s.excessFactor);
  const deposit = Math.round(c.deposit * s.depositFactor);
  const coverageKey = query.coverage === "full" ? "full" : "basic";
  const coverage = round2(COVERAGE[coverageKey].perDay(excess) * days);

  const rental = round2(base - discount + youngFee + airportFee + crossBorderFee + oneWayFee + fuelCharge);
  const total = round2(rental + coverage);
  const commission = round2(rental * s.commission);
  const coverageMargin = round2(coverage * 0.35); // platform's share of the excess-cover premium
  const payNow = s.paymentModel === "prepaid" ? total : round2(commission + coverage);
  const payAtDesk = round2(total - payNow);

  const warnings = [];
  if (s.fuel === "pre-purchase") warnings.push(`Топливо «предоплата бака»: +${fuelCharge} €, неизрасходованное не возвращают`);
  if (s.kmPerDay) {
    const allowance = s.kmPerDay * days;
    warnings.push(`Лимит пробега ${allowance} км (${s.kmPerDay}/день)`);
    if (distance && distance > allowance * 0.6) warnings.push(`Маршрут ~${distance} км съест бо́льшую часть лимита`);
  }
  if (coverageKey === "full") warnings.push(`Депозит ${deposit} € всё равно блокирует прокатчик: защита от франшизы возмещает ущерб после поездки, а не вместо депозита`);
  if (!s.kyb) warnings.push("Прокатчик на проверке документов (KYB)");
  if (countries.some((x) => ["balkans", "high"].includes(COUNTRIES[x].zone))) warnings.push("Вне ЕС: нужна Зелёная карта, проверьте её у стойки");

  return {
    ok: true,
    quote: {
      supplierId: s.id, supplier: s.name, cls, car: c, days, dayRate, avail, distance, countries,
      lines: { base, discount, youngFee, airportFee, crossBorderFee, oneWayFee, fuelCharge, coverage },
      rental, total, payNow, payAtDesk, deposit, excess, excessCovered: coverageKey === "full",
      commission, coverageMargin, platformRevenue: round2(commission + coverageMargin),
      paymentModel: s.paymentModel,
      // "counter": the desk collects rental − commission directly; the platform pays nothing out
      // and has nothing to withhold from, so compensations need an invoice to the supplier.
      supplierPayout: s.paymentModel === "prepaid" ? round2(rental - commission) : 0,
      payoutAfterPickupDays: s.paymentModel === "prepaid" ? 2 : null,
      freeCancelHours: s.freeCancelHours, fuel: s.fuel, kmPerDay: s.kmPerDay,
      trust: trustScore(s), rating: s.rating, reviews: s.reviews, coverage: coverageKey,
      warnings,
    },
  };
}

export function search(query, suppliers = SUPPLIERS) {
  const results = [], excluded = [];
  for (const s of suppliers)
    for (const cls of Object.keys(CLASSES)) {
      if (query.classes?.length && !query.classes.includes(cls)) continue;
      const r = quoteOffer(s, cls, query);
      if (r.ok) results.push(r.quote);
      else if (!r.silent) excluded.push({ supplier: s.name, cls: CLASSES[cls].label, reason: r.reason });
    }
  return { results: sortResults(results, query.sort), excluded };
}

export function sortResults(list, sort = "value") {
  const key = {
    price: (q) => q.total,
    trust: (q) => -q.trust,
    deposit: (q) => q.deposit,
    value: (q) => q.total * (1 + (100 - q.trust) / 200),
  }[sort] || ((q) => q.total);
  return [...list].sort((a, b) => key(a) - key(b));
}

// Cancellation fee given a cancel moment.
// The fee never exceeds what was paid online, and the excess-cover premium is always refunded
// (cover that never started is not kept).
export function cancellationFee(quote, pickup, cancelAt) {
  const hoursLeft = (wall(pickup) - cancelAt) / HOUR;
  const cap = Math.max(0, round2(quote.payNow - (quote.lines?.coverage || 0)));
  if (hoursLeft >= quote.freeCancelHours) return 0;
  if (hoursLeft > 0) return Math.min(quote.dayRate, cap);
  return cap; // no-show
}

// Booking-level fraud/ops scoring. Returns score, decision, reasons.
// Every payment goes through 3-D Secure; "review" adds driver KYC (licence + liveness)
// and manual approval. Thresholds: review ≥ 30, decline ≥ 60.
export function riskAssess(quote, query, driver, now = Date.now(), recentBookings = 0) {
  const reasons = [];
  const add = (pts, why) => { reasons.push({ pts, why }); };
  const leadH = (wall(query.pickup) - now) / HOUR;
  const zones = quote.countries.map((c) => COUNTRIES[c].zone);
  if (zones.includes("high")) add(45, "Маршрут в страну повышенного риска угона: только ручное одобрение");
  else if (zones.includes("balkans")) add(30, "Маршрут за пределы ЕС (Балканы): ручное одобрение");
  if (leadH < 24 && ["premium", "suv", "van", "ev"].includes(quote.cls)) add(20, "Бронь дорогого класса меньше чем за 24 ч");
  if (Number(query.driverAge) < 25 && ["premium", "ev"].includes(quote.cls)) add(25, "Молодой водитель + премиум/электро");
  const pick = cityById(query.pickupCity), drop = cityById(query.dropoffCity || query.pickupCity);
  if (pick.country !== drop.country && quote.distance > 1000) add(10, "Международный one-way > 1000 км");
  const domain = String(driver.email || "").split("@")[1]?.toLowerCase();
  if (domain && DISPOSABLE_EMAIL_DOMAINS.includes(domain)) add(30, "Одноразовый email");
  if (driver.cardCountry && driver.licenceCountry && driver.cardCountry !== driver.licenceCountry) add(10, "Страна карты ≠ страна прав");
  const lic = COUNTRIES[driver.licenceCountry];
  if (driver.licenceCountry && !(lic?.eu || lic?.eea) && !driver.idp) add(15, "Права не ЕЭЗ без международного удостоверения (IDP)");
  if (recentBookings > 3) add(100, `Velocity: ${recentBookings} брони за последний час — блок`);
  else if (recentBookings >= 2) add(30, `Velocity: ${recentBookings} брони за последний час`);
  if (quote.total > 1500 || quote.cls === "premium") add(30, "Премиум или аренда > 1500 €: обязательный KYC");
  const score = reasons.reduce((a, r) => a + r.pts, 0);
  const decision = score >= 60 ? "decline" : score >= 30 ? "review" : "approve";
  return { score, decision, reasons };
}

export function bookingCode(seed = Date.now()) {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let n = Math.abs(Math.floor(seed)) || 1, out = "";
  for (let i = 0; i < 6; i++) { out += chars[n % chars.length]; n = Math.floor(n / chars.length) + i * 7919; }
  return "WW-" + out;
}

// Supplier-side economics for the partner calculator.
export function supplierEconomics({ bookingsPerMonth, avgDays, dayRate, commission }) {
  const gmv = bookingsPerMonth * avgDays * dayRate;
  const fee = gmv * commission;
  return { gmv: Math.round(gmv), fee: Math.round(fee), net: Math.round(gmv - fee), avgBooking: Math.round(avgDays * dayRate) };
}
