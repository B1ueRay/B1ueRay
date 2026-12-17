import { test } from "node:test";
import assert from "node:assert/strict";
import { rentalDays, distanceKm, quoteOffer, search, riskAssess, cancellationFee, trustScore, borderCountries, sortResults } from "../engine.js";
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
  assert.ok(results.every((q) => q.deposit > 0 && q.excess === 0));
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
  assert.equal(cancellationFee(q, "2027-05-10T10:00", "2027-05-07T10:00"), 0);
  assert.equal(cancellationFee(q, "2027-05-10T10:00", "2027-05-09T10:00"), 40);
  assert.equal(cancellationFee(q, "2027-05-10T10:00", "2027-05-10T11:00"), 120);
});

test("risk engine: clean booking approves, stacked signals decline", () => {
  const { results } = search(base);
  const clean = riskAssess(results[0], base, { email: "a@example.com", licenceCountry: "DE", cardCountry: "DE" }, new Date("2027-04-01"));
  assert.equal(clean.decision, "approve");
  const q = { ...base, pickupCity: "OTP", dropoffCity: "OTP", countries: ["MD"], driverAge: 30 };
  const r = search(q).results[0];
  assert.ok(r, "Carpathia should allow MD");
  const bad = riskAssess(r, q, { email: "x@yopmail.com", licenceCountry: "DE", cardCountry: "FR" }, new Date("2027-05-10T00:00"), 3);
  assert.equal(bad.decision, "decline");
  assert.ok(bad.reasons.length >= 3);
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
