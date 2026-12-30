import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const box = vi.hoisted(() => {
  process.env.PGLITE_DIR = "memory://money";
  process.env.STRIPE_SECRET_KEY = "sk_test_x"; process.env.STRIPE_WEBHOOK_SECRET = "whsec_test"; process.env.CRON_SECRET = "cron-secret";
  delete process.env.DATABASE_URL; delete process.env.E2E; delete process.env.SMTP_URL;
  return { user: null as string | null, refunds: [] as Record<string, unknown>[], failRefund: false, sessions: 0 };
});
vi.mock("next/headers", () => ({ headers: async () => new Headers({ "x-locale": "es" }), cookies: async () => ({ get: () => undefined }) }));
vi.mock("next/cache", () => ({ refresh: () => {}, revalidatePath: () => {} }));
vi.mock("next/navigation", () => ({ notFound: () => { throw new Error("NOT_FOUND"); }, redirect: (u: string) => { throw new Error(`REDIRECT ${u}`); } }));
vi.mock("next/server", () => ({ after: (f: () => unknown) => f() }));
vi.mock("react", async (o) => ({ ...(await o<typeof import("react")>()), cache: <T,>(f: T) => f }));
vi.mock("@/lib/auth", () => ({ auth: { api: { getSession: async () => (box.user ? { user: { id: box.user } } : null) } } }));
vi.mock("stripe", async (o) => {
  const Real = (await o<{ default: typeof import("stripe").default }>()).default;
  return { default: class {
    webhooks = new Real("sk_test_x").webhooks;
    checkout = { sessions: { create: async () => ({ id: `cs_${++box.sessions}`, url: "https://checkout.stripe.com/x" }), retrieve: async (id: string) => ({ id, payment_intent: `pi_${id}` }) } };
    refunds = {
      list: async ({ payment_intent }: { payment_intent: string }) => ({ data: box.refunds.filter((r) => r.payment_intent === payment_intent) }),
      create: async (p: Record<string, unknown>) => { if (box.failRefund) throw new Error("bank down"); const r = { ...p, id: `re_${box.refunds.length}`, status: "succeeded" }; box.refunds.push(r); return r; },
    };
  } };
});

import { eq } from "drizzle-orm";
import { migrate } from "drizzle-orm/pglite/migrator";
import Stripe from "stripe";
import { db, schema } from "@/db";
import { decode, parseCsv, readRows, TEMPLATE } from "@/components/dealer/csv";
import { POST as cron } from "@/app/api/cron/route";
import { POST as webhook } from "@/app/api/stripe/webhook/route";
import * as admin from "@/actions/admin";
import { runJobs } from "@/lib/jobs";
import * as mod from "@/lib/moderation";
import * as pay from "@/lib/payments";
import { findProduct, vatOf } from "@/lib/products";

const DAY = 86_400_000, { user: U, listings: L, orders: O, outbox: X, dealers: D } = schema;
let n = 0;
async function person(role = "user", extra: Partial<typeof U.$inferInsert> = {}) { const id = `u${++n}`; const [u] = await db.insert(U).values({ id, name: `Persona ${n}`, email: `${id}@example.com`, emailVerified: true, role, ...extra }).returning(); return u; }
async function ad(sellerId: string, extra: Partial<typeof L.$inferInsert> = {}) {
  const [l] = await db.insert(L).values({ sellerId, status: "active", make: "seat", model: "leon", modelName: "León", year: 2020, km: 50000, price: 15000, fuel: "gasolina", transmission: "manual", body: "compacto", province: "madrid", city: "Madrid", publishedAt: new Date(), bumpedAt: new Date(Date.now() - DAY), expiresAt: new Date(Date.now() + 50 * DAY), ...extra }).returning();
  return l;
}
const order = async (id: number) => (await db.query.orders.findFirst({ where: eq(O.id, id) }))!;
const listing = async (id: number) => (await db.query.listings.findFirst({ where: eq(L.id, id) }))!;
const mails = async (to: string) => (await db.select().from(X).where(eq(X.to, to)));
async function buy(u: typeof U.$inferSelect, listingId: number, product = "destacado") {
  const r = await pay.createOrder({ user: u, productId: product, listingId, consent: true, locale: "es" });
  if ("error" in r) throw new Error(r.error);
  return (await db.select().from(O).where(eq(O.userId, u.id))).sort((a, b) => b.id - a.id)[0];
}
async function send(type: string, object: Record<string, unknown>, secret = "whsec_test") {
  const payload = JSON.stringify({ id: `evt_${Math.random()}`, object: "event", type, data: { object } });
  const sig = await new Stripe("sk_test_x").webhooks.generateTestHeaderStringAsync({ payload, secret });
  return webhook(new Request("http://x/api/stripe/webhook", { method: "POST", body: payload, headers: { "stripe-signature": sig } }));
}
const session = (o: typeof O.$inferSelect, extra = {}) => ({ id: o.providerRef, metadata: { orderId: String(o.id) }, amount_total: o.amountCents, currency: "eur", payment_status: "paid", ...extra });
const form = (o: Record<string, string>) => { const f = new FormData(); for (const [k, v] of Object.entries(o)) f.set(k, v); return f; };

beforeAll(async () => { await migrate(db as never, { migrationsFolder: "./drizzle" }); });
beforeEach(() => { box.user = null; box.failRefund = false; });

describe("payments", () => {
  it("takes the price from the server, requires consent and ownership", async () => {
    const u = await person(), other = await person(), l = await ad(u.id);
    expect(await pay.createOrder({ user: u, productId: "destacado", listingId: l.id, consent: false, locale: "es" })).toEqual({ error: "consent" });
    expect(await pay.createOrder({ user: other, productId: "destacado", listingId: l.id, consent: true, locale: "es" })).toEqual({ error: "listing" });
    const o = await buy(u, l.id);
    expect(o).toMatchObject({ amountCents: 999, vatCents: vatOf(999), status: "pending", provider: "stripe" });
    expect(o.immediateConsentAt).toBeTruthy();
  });
  it("ignores a repeated webhook", async () => {
    const u = await person(), l = await ad(u.id), o = await buy(u, l.id);
    expect(await (await send("checkout.session.completed", session(o))).json()).toMatchObject({ result: "fulfilled" });
    const first = await listing(l.id);
    expect(await (await send("checkout.session.completed", session(o))).json()).toMatchObject({ result: "already done" });
    expect((await listing(l.id)).topUntil).toEqual(first.topUntil);
    expect(first.bumpedAt!.getTime()).toBeGreaterThan(Date.now() - 60_000);
    expect(Math.round((first.topUntil!.getTime() - Date.now()) / DAY)).toBe(14);
    expect((await mails(u.email)).length).toBe(1);
  });
  it("rejects a bad signature, a wrong amount, another currency and an unpaid session", async () => {
    const u = await person(), l = await ad(u.id), o = await buy(u, l.id);
    expect((await send("checkout.session.completed", session(o), "whsec_other")).status).toBe(400);
    for (const x of [{ amount_total: 1 }, { currency: "usd" }, { payment_status: "unpaid" }, { id: "cs_other" }]) await send("checkout.session.completed", session(o, x));
    expect((await order(o.id)).status).toBe("pending");
    expect((await listing(l.id)).topUntil).toBeNull();
    await send("checkout.session.async_payment_succeeded", session(o));
    expect((await order(o.id)).status).toBe("paid");
  });
  it("applies effects once when two fulfilments race, and stacks separate purchases", async () => {
    const u = await person(), l = await ad(u.id), a = await buy(u, l.id), paid = { amountCents: 999, currency: "eur" };
    expect((await Promise.all([pay.fulfilOrder(a.id, paid), pay.fulfilOrder(a.id, paid), pay.fulfilOrder(a.id, paid)])).filter(Boolean)).toHaveLength(1);
    const b = await buy(u, l.id); await pay.fulfilOrder(b.id, paid);
    expect(Math.round(((await listing(l.id)).topUntil!.getTime() - Date.now()) / DAY)).toBe(28);
  });
  it("marks failed payments and dashboard refunds", async () => {
    const u = await person(), l = await ad(u.id), o = await buy(u, l.id);
    await send("checkout.session.expired", session(o));
    expect((await order(o.id)).status).toBe("failed");
    const p = await buy(u, l.id); await pay.fulfilOrder(p.id, { amountCents: 999, currency: "eur" });
    await send("charge.refunded", { metadata: { orderId: String(p.id) }, amount_refunded: 999 });
    expect(await order(p.id)).toMatchObject({ status: "refunded", refundCents: 999 });
    expect((await listing(l.id)).topUntil).toBeNull();
  });
  it("converts the days left when a dealer changes plan", async () => {
    const u = await person(), [d] = await db.insert(D).values({ ownerId: u.id, slug: `d${n}`, name: "Autos", legalName: "Autos SL", nif: "B12345674", address: "Calle 1", postalCode: "28001", city: "Madrid", province: "madrid", phone: "910000000", email: "a@example.com", status: "verified", plan: "basico", planUntil: new Date(Date.now() + 10 * DAY) }).returning();
    const r = await pay.createOrder({ user: u, productId: "plan-pro", consent: false, locale: "es" });
    expect("url" in r).toBe(true);
    const [o] = await db.select().from(O).where(eq(O.dealerId, d.id));
    await pay.fulfilOrder(o.id, { amountCents: o.amountCents, currency: "eur" });
    const [x] = await db.select().from(D).where(eq(D.id, d.id)), days = (x.planUntil!.getTime() - Date.now()) / DAY;
    expect(x.plan).toBe("pro"); expect(days).toBeCloseTo(30 + (10 * findProduct("plan-basico")!.cents) / findProduct("plan-pro")!.cents, 2);
    // Included top ads: five per 30 days, not six
    const l = await ad(u.id, { dealerId: d.id }), got = [];
    for (let i = 0; i < 6; i++) got.push(await pay.applyIncludedTop(u, l.id));
    expect(got).toEqual(["ok", "ok", "ok", "ok", "ok", "none"]);
  });
});

describe("withdrawal", () => {
  it("refunds the unused part once, even when submitted twice at the same time", async () => {
    const u = await person(), l = await ad(u.id), o = await buy(u, l.id);
    await pay.fulfilOrder(o.id, { amountCents: 999, currency: "eur" });
    await db.update(L).set({ topUntil: new Date(Date.now() + 7 * DAY), highlightUntil: new Date(Date.now() + 7 * DAY) }).where(eq(L.id, l.id));
    const before = box.refunds.length, r = await Promise.all([pay.withdrawOrder(o.id, u.id), pay.withdrawOrder(o.id, u.id)]);
    expect(r.map((x) => x.state).sort()).toEqual(["done", "ok"]);
    expect(box.refunds.length - before).toBe(1);
    expect(box.refunds.at(-1)).toMatchObject({ amount: 500 });
    expect(await order(o.id)).toMatchObject({ status: "refunded", refundCents: 500 });
    expect((await listing(l.id)).topUntil).toBeNull();
    expect((await mails(u.email)).filter((m) => m.subject.includes("Desistimiento"))).toHaveLength(1);
    await send("charge.refunded", { metadata: { orderId: String(o.id) }, amount_refunded: 500 });
    expect(await order(o.id)).toMatchObject({ status: "refunded", refundCents: 500 });
  });
  it("is not marked refunded until the bank accepts, and the job retries without paying twice", async () => {
    const u = await person(), l = await ad(u.id), o = await buy(u, l.id);
    await pay.fulfilOrder(o.id, { amountCents: 999, currency: "eur" });
    box.failRefund = true;
    expect(await pay.withdrawOrder(o.id, u.id)).toMatchObject({ state: "ok", settled: false });
    expect(await order(o.id)).toMatchObject({ status: "paid", refundCents: 999 });
    box.failRefund = false;
    const before = box.refunds.length;
    await runJobs(); await runJobs();
    expect(box.refunds.length - before).toBe(1);
    expect((await order(o.id)).status).toBe("refunded");
  });
  it("is refused to strangers, businesses and after 14 days", async () => {
    const u = await person(), v = await person(), l = await ad(u.id), o = await buy(u, l.id);
    await pay.fulfilOrder(o.id, { amountCents: 999, currency: "eur" });
    expect((await pay.withdrawOrder(o.id, v.id)).state).toBe("unpaid");
    const x = await order(o.id), y = await listing(l.id);
    expect(pay.withdrawal({ ...x, paidAt: new Date(Date.now() - 16 * DAY) }, y).state).toBe("expired");
    expect(pay.withdrawal({ ...x, dealerId: 1 }, y).state).toBe("business");
    expect(pay.withdrawal({ ...x, product: "impulso" }, { ...y, highlightUntil: null, topUntil: null }).state).toBe("used");
    expect(pay.withdrawalDeadline(new Date("2026-01-10T10:00:00Z")).toISOString()).toBe("2026-01-24T22:59:59.999Z");
    expect(pay.checkSignature("withdraw", o.id, pay.signId("withdraw", o.id))).toBe(true);
    expect(pay.checkSignature("withdraw", o.id, pay.signId("appeal", o.id))).toBe(false);
  });
});

describe("NIF", () => {
  it("checks the control character of DNI, NIE and company numbers", () => {
    for (const s of ["12345678Z", "12.345.678-z", "X1234567L", "A58818501", "B12345674", "ES B12345674", "P1234567D"]) expect(mod.isValidNif(s), s).toBe(true);
    for (const s of ["12345678A", "X1234567A", "B12345675", "A58818502", "P12345674", "1234567Z", "", "BBBBBBBBB"]) expect(mod.isValidNif(s), s).toBe(false);
  });
});

describe("moderation", () => {
  const why = { ground: "terms_photos", facts: "Las fotos son de otro coche distinto." };
  it("lets only staff act", async () => {
    const u = await person(), m = await person("moderator"), l = await ad(u.id, { status: "pending", publishedAt: null, bumpedAt: null, expiresAt: null }), f = form({ id: String(l.id) });
    await expect(admin.approveListing(null, f)).rejects.toThrow("NOT_FOUND");
    box.user = u.id;
    await expect(admin.approveListing(null, f)).rejects.toThrow("NOT_FOUND");
    box.user = m.id;
    await expect(admin.setRole(null, form({ id: u.id, role: "admin" }))).rejects.toThrow("NOT_FOUND");
    await expect(admin.refund(null, form({ id: "1", reason: "Porque sí" }))).rejects.toThrow("NOT_FOUND");
    expect(await admin.approveListing(null, f)).toEqual({ ok: true });
    const x = await listing(l.id);
    expect(x.status).toBe("active"); expect(Math.round((x.expiresAt!.getTime() - Date.now()) / DAY)).toBe(60);
    // Blocking takes effect at once, whatever the session says
    await db.update(U).set({ blockedAt: new Date() }).where(eq(U.id, m.id));
    await expect(admin.approveListing(null, f)).rejects.toThrow("NOT_FOUND");
    await db.update(U).set({ role: "user" }).where(eq(U.id, m.id));
  });
  it("needs reasons, tells the seller and lets someone else decide the appeal", async () => {
    const u = await person(), a = await person("moderator"), b = await person("moderator"), l = await ad(u.id, { status: "pending" });
    box.user = a.id;
    expect(await admin.restrict(null, form({ type: "listing", id: String(l.id) }))).toMatchObject({ fields: { ground: expect.any(String), facts: expect.any(String) } });
    expect(await admin.restrict(null, form({ type: "listing", id: String(l.id), ...why }))).toEqual({ ok: true });
    expect((await listing(l.id)).status).toBe("rejected");
    const [d] = await db.select().from(schema.decisions).where(eq(schema.decisions.userId, u.id));
    expect(d).toMatchObject({ action: "rejected", automated: false, moderatorId: a.id });
    expect((await mails(u.email))[0].text).toContain("/denunciar/reclamar?d=");
    expect(await mod.submitAppeal(d.id, b.id, "x".repeat(30))).toBe("gone");
    expect(await mod.submitAppeal(d.id, u.id, "Las fotos son mías y del mismo coche.")).toBe("ok");
    expect(await mod.submitAppeal(d.id, u.id, "Otra vez, por si acaso no llegó.")).toBe("gone");
    expect(await mod.resolveAppeal(a, d.id, true, "Revisado de nuevo, correcto.")).toBe("other");
    expect(await mod.resolveAppeal(b, d.id, true, "Revisado de nuevo, correcto.")).toBe("ok");
    expect((await listing(l.id)).status).toBe("active");
  });
  it("blocks accounts: sessions closed, ads down, ranks respected", async () => {
    const u = await person(), m = await person("moderator"), boss = await person("admin"), l = await ad(u.id);
    await db.insert(schema.session).values({ id: `s${n}`, token: `t${n}`, userId: u.id, expiresAt: new Date(Date.now() + DAY) });
    expect(await mod.blockUser(m, boss.id, "terms_spam", "x")).toBe("rank");
    expect(await mod.blockUser(boss, boss.id, "terms_spam", "x")).toBe("self");
    expect(await mod.setRole(boss, boss.id, "user")).toBe("self");
    expect(await mod.blockUser(m, u.id, "law_fraud", "Pide dinero por adelantado.")).toBe("ok");
    expect((await listing(l.id)).status).toBe("removed");
    expect(await db.select().from(schema.session).where(eq(schema.session.userId, u.id))).toHaveLength(0);
    expect(await mod.unblockUser(boss, u.id)).toBe("ok");
    expect((await listing(l.id)).status).toBe("paused");
  });
  it("flags duplicates, low prices and scam words", async () => {
    const u = await person("user", { createdAt: new Date(Date.now() - 30 * DAY) }), v = await person(), vin = "VSSZZZ5FZKR000001";
    const other = await ad(v.id, { vin, phone: "600111222" }), l = await ad(u.id, { vin, phone: "600111222", price: 3000, marketPrice: 15000, description: "Estoy en el extranjero, pago por adelantado con Western Union." });
    const f = await mod.listingFlags(l, u), codes = f.map((x) => x.code);
    expect(codes).toEqual(expect.arrayContaining(["vin", "cheap", "words", "phone"])); expect(codes).not.toContain("newAccount");
    expect(f.find((x) => x.code === "vin")!.info).toBe(`#${other.id}`);
  });
});

describe("cron", () => {
  const call = (auth?: string) => cron(new Request("http://x/api/cron", { method: "POST", headers: auth ? { authorization: auth } : {} }));
  it("needs the secret", async () => {
    expect((await call()).status).toBe(401); expect((await call("Bearer nope")).status).toBe(401);
    delete process.env.CRON_SECRET; expect((await call("Bearer undefined")).status).toBe(404); process.env.CRON_SECRET = "cron-secret";
  });
  it("sends each alert and reminder once, and respects switches", async () => {
    const seller = await person(), a = await person(), b = await person("user", { emailAlerts: false }), old = new Date(Date.now() - 2 * 3_600_000), path = "/coches/dacia/sandero";
    await db.insert(schema.savedSearches).values([{ userId: a.id, name: "Sandero", path, lastCheckedAt: old }, { userId: b.id, name: "Sandero", path, lastCheckedAt: old }, { userId: a.id, name: "Off", path: `${path}?km_max=90000`, alerts: false, lastCheckedAt: old }]);
    await ad(seller.id, { make: "dacia", model: "sandero", modelName: "Sandero", publishedAt: new Date(Date.now() - 60_000), expiresAt: new Date(Date.now() + 2 * DAY) });
    await ad(seller.id, { make: "dacia", model: "sandero", modelName: "Sandero", publishedAt: new Date(Date.now() - 5 * DAY) });
    const late = await ad(seller.id, { expiresAt: new Date(Date.now() - 1000) });
    const r = await (await call("Bearer cron-secret")).json();
    expect(r).toMatchObject({ ok: true, failed: [], done: { searchAlerts: 2, remindExpiring: 1 } });
    await runJobs(); await Promise.all([runJobs(), runJobs()]);
    expect((await mails(a.email)).map((m) => m.subject)).toEqual(["Anuncios nuevos: Sandero"]);
    expect((await mails(a.email))[0].text.match(/anuncio\//g)).toHaveLength(1);
    expect(await mails(b.email)).toHaveLength(0);
    expect(await db.select().from(schema.notifications).where(eq(schema.notifications.userId, b.id))).toHaveLength(1);
    expect((await mails(seller.email)).filter((m) => m.subject.includes("caduca"))).toHaveLength(1);
    expect((await listing(late.id)).status).toBe("expired");
  });
});

describe("CSV", () => {
  it("reads the template and explains errors by row", () => {
    const ok = readRows(parseCsv(TEMPLATE));
    expect(ok.errors).toEqual([]); expect(ok.items[0]).toMatchObject({ make: "seat", model: "leon", price: 18900, province: "madrid", condition: "used", badge: "C" });
    const head = "marca;modelo;anio;km;precio;combustible;cambio;carroceria;bastidor;descripcion;garantia_meses";
    const bad = readRows(parseCsv(`${head}\nSeat;León;2020;10;9000;Gasolina;Manual;Compacto;;"=HYPERLINK(""x"");\nhola";12\nNada;X;20x;;1;vapor;manual;compacto;123;;6`));
    expect(bad.items[0].description).toBe('HYPERLINK("x");\nhola');
    expect(bad.errors.every((e) => e.row === 3)).toBe(true);
    expect(bad.errors.map((e) => `${e.col}:${e.code}`)).toEqual(expect.arrayContaining(["marca:make", "km:required", "combustible:choice", "precio:range", "bastidor:vin", "garantia_meses:warranty"]));
    expect(readRows(parseCsv("marca;modelo\na;b"))).toMatchObject({ error: "header" });
    expect(decode(new Uint8Array([0x4c, 0x65, 0xf3, 0x6e]))).toBe("León");
  });
});
