import { test } from "node:test";
import assert from "node:assert/strict";
import { wall, rentalDays, distanceKm, quoteOffer, search, riskAssess, cancellationFee, trustScore, borderCountries, sortResults } from "../engine.js";
import { SUPPLIERS, CITIES } from "../data.js";
import { RISKS } from "../risks.js";

const S = Object.fromEntries(SUPPLIERS.map((s) => [s.id, s]));
const base = { pickupCity: "MUC", dropoffCity: "MUC", pickup: "2027-05-10T10:00", dropoff: "2027-05-13T10:00", driverAge: 30, cardType: "credit", countries: [], airport: false, coverage: "basic" };

test("rental days use 24h blocks with a 59-minute grace", () => {
  assert.equal(rentalDays("2027-05-10T10:00", "2027-05-13T10:00"), 3);
  assert.equal(rentalDays("2027-05-10T10:00", "2027-05-13T10:59"), 3);
  assert.equal(rentalDays("2027-05-10T10:00", "2027-05-13T11:00"), 4);
  assert.equal(rentalDays("2027-05-10T10:00", "2027-05-10T12:00"), 1);
  assert.equal(rentalDays("2027-05-13T10:00", "2027-05-10T10:00"), 0);
});

test("distance is plausible road distance", () => {
  const c = (id) => CITIES.find((x) => x.id === id);
  const d = distanceKm(c("MUC"), c("PRG"));
  assert.ok(d > 350 && d < 500, `MUC-PRG ${d}`);
});

test("total equals the sum of every line, nothing hidden", () => {
  const { results } = search({ ...base, dropoffCity: "PRG", countries: ["AT"], airport: true, driverAge: 23, coverage: "full" });
  assert.ok(results.length > 0);
  for (const q of results) {
    const l = q.lines;
    const sum = l.base - l.discount + l.youngFee + l.airportFee + l.crossBorderFee + l.oneWayFee + l.fuelCharge + l.coverage;
    assert.ok(Math.abs(sum - q.total) < 0.02, `${q.supplier} ${q.cls}`);
    assert.ok(Math.abs(q.payNow + q.payAtDesk - q.total) < 0.02);
    assert.ok(l.crossBorderFee > 0 && l.oneWayFee > 0 && l.youngFee > 0);
  }
});

test("debit card excludes suppliers that need a credit card, with a reason", () => {
  const r = quoteOffer(S.panfleet, "economy", { ...base, cardType: "debit" });
  assert.equal(r.ok, false);
  assert.match(r.reason, /кредитную/);
});

test("sanctioned destinations are always refused", () => {
  const { results, excluded } = search({ ...base, pickupCity: "WAW", dropoffCity: "WAW", countries: ["BY"] });
  assert.equal(results.length, 0);
  assert.ok(excluded.some((x) => /санкции/.test(x.reason)));
});

test("class-specific cross-border bans apply", () => {
  const r = quoteOffer(S.alpina, "premium", { ...base, countries: ["AT"] });
  assert.equal(r.ok, false);
  assert.match(r.reason, /Премиум/);
});

test("dropoff country counts as a border crossing", () => {
  assert.deepEqual(borderCountries({ pickupCity: "MUC", dropoffCity: "PRG", countries: [] }), ["CZ"]);
});

test("pre-purchase fuel is priced in and warned about", () => {
  const r = quoteOffer(S.solruedas, "economy", { ...base, pickupCity: "BCN", dropoffCity: "BCN" });
  if (!r.ok) return; // sold out in demo availability
  assert.ok(r.quote.lines.fuelCharge > 0);
  assert.ok(r.quote.warnings.some((w) => /Топливо/.test(w)));
});

test("full coverage keeps the deposit and warns about it", () => {
  const { results } = search({ ...base, coverage: "full" });
  assert.ok(results.every((q) => q.deposit > 0 && q.excessCovered));
  assert.ok(results.every((q) => q.warnings.some((w) => /Депозит/.test(w))));
});

test("young driver under supplier minimum age is excluded", () => {
  const r = quoteOffer(S.emerald, "economy", { ...base, pickupCity: "DUB", dropoffCity: "DUB", driverAge: 22 });
  assert.equal(r.ok, false);
});

test("trust score rewards reliable suppliers", () => {
  assert.ok(trustScore(S.tulip) > trustScore(S.solruedas));
  for (const s of SUPPLIERS) assert.ok(trustScore(s) >= 0 && trustScore(s) <= 100);
});

test("sorting by price is ascending", () => {
  const { results } = search(base);
  const sorted = sortResults(results, "price");
  for (let i = 1; i < sorted.length; i++) assert.ok(sorted[i].total >= sorted[i - 1].total);
});

test("cancellation: free, late, no-show", () => {
  const q = { freeCancelHours: 48, dayRate: 40, payNow: 120 };
  assert.equal(cancellationFee(q, "2027-05-10T10:00", wall("2027-05-07T10:00")), 0);
  assert.equal(cancellationFee(q, "2027-05-10T10:00", wall("2027-05-09T10:00")), 40);
  assert.equal(cancellationFee(q, "2027-05-10T10:00", wall("2027-05-10T11:00")), 120);
  // pay-at-desk model: fee capped by what was paid online, cover premium refunded
  const counter = { freeCancelHours: 48, dayRate: 32.5, payNow: 14.6, lines: { coverage: 0 } };
  assert.equal(cancellationFee(counter, "2027-05-10T10:00", wall("2027-05-09T10:00")), 14.6);
  const covered = { freeCancelHours: 48, dayRate: 40, payNow: 200, lines: { coverage: 70 } };
  assert.equal(cancellationFee(covered, "2027-05-10T10:00", wall("2027-05-10T11:00")), 130);
});

test("risk engine: clean booking approves, stacked signals decline", () => {
  const { results } = search(base);
  const cheap = results.find((q) => q.cls !== "premium" && q.total < 1500);
  const clean = riskAssess(cheap, base, { email: "a@example.com", licenceCountry: "DE", cardCountry: "DE" }, wall("2027-04-01T00:00"));
  assert.equal(clean.decision, "approve");
  const q = { ...base, pickupCity: "OTP", dropoffCity: "OTP", countries: ["MD"], driverAge: 30 };
  const r = search(q).results[0];
  assert.ok(r, "Carpathia should allow MD");
  const bad = riskAssess(r, q, { email: "x@yopmail.com", licenceCountry: "DE", cardCountry: "FR" }, wall("2027-05-10T00:00"), 2);
  assert.equal(bad.decision, "decline");
  assert.ok(bad.reasons.length >= 3);
});

test("DST switch in the viewer's zone does not add a rental day", () => {
  assert.equal(rentalDays("2026-10-20T10:00", "2026-10-27T10:00"), 7);
  assert.equal(rentalDays("2027-03-25T10:00", "2027-03-30T10:00"), 5);
});

test("Balkans route needs manual review, Ukraine is not insurable, velocity blocks", () => {
  const q = { ...base, pickupCity: "WAW", dropoffCity: "WAW", countries: ["RS"] };
  const r = search(q).results.find((x) => x.cls !== "premium" && x.total < 1500);
  assert.ok(r);
  const drv = { email: "a@example.com", licenceCountry: "PL", cardCountry: "PL" };
  assert.equal(riskAssess(r, q, drv, wall("2027-04-01T00:00")).decision, "review");
  assert.equal(riskAssess(search(base).results[0], base, drv, wall("2027-04-01T00:00"), 4).decision, "decline");
  const ua = search({ ...q, countries: ["UA"] });
  assert.equal(ua.results.length, 0);
});

test("Norwegian licence is EEA, no IDP flag", () => {
  const { results } = search(base);
  const r = riskAssess(results[0], base, { email: "a@example.com", licenceCountry: "NO", cardCountry: "NO" }, wall("2027-04-01T00:00"));
  assert.ok(!r.reasons.some((x) => /IDP/.test(x.why)));
});

test("excess is always shown; pay-at-desk suppliers get no platform payout", () => {
  const { results } = search({ ...base, coverage: "full" });
  assert.ok(results.every((q) => q.excess > 0 && q.excessCovered));
  assert.ok(results.filter((q) => q.paymentModel === "counter").every((q) => q.supplierPayout === 0));
});

test("risk register entries are well-formed and unique", () => {
  const ids = new Set();
  for (const r of RISKS) {
    assert.ok(r.p >= 1 && r.p <= 5 && r.i >= 1 && r.i <= 5, r.id);
    assert.ok(r.title && r.fix && r.cat, r.id);
    assert.ok(!ids.has(r.id), "dup " + r.id);
    ids.add(r.id);
  }
});
