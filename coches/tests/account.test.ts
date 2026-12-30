import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { and, eq, sql } from "drizzle-orm";
import sharp from "sharp";

const h = vi.hoisted(() => {
  process.env.PGLITE_DIR = "memory://account"; delete process.env.DATABASE_URL;
  process.env.STORAGE_DIR = `${process.env.TMPDIR || "/tmp"}/rodavo-test-${process.pid}`;
  return { user: null as null | { id: string }, after: [] as Promise<unknown>[] };
});
vi.mock("next/cache", () => ({ revalidatePath: () => {}, refresh: () => {} }));
vi.mock("next/headers", () => ({ headers: async () => new Headers(), cookies: async () => ({}) }));
vi.mock("next/navigation", () => ({ redirect: (u: string) => { throw new Error(`REDIRECT ${u}`); }, notFound: () => { throw new Error("NOT_FOUND"); } }));
vi.mock("next/server", () => ({ after: (f: () => Promise<unknown>) => { h.after.push(Promise.resolve().then(f)); } }));
vi.mock("@/lib/auth", () => ({ auth: { api: { verifyPassword: async ({ body }: { body: { password: string } }) => { if (body.password !== "right") throw new Error("bad"); }, signOut: async () => {} } } }));
vi.mock("@/lib/session", async () => {
  const { db, schema } = await import("@/db");
  return { currentUser: async () => (h.user ? ((await db.query.user.findFirst({ where: eq(schema.user.id, h.user.id) })) ?? null) : null) };
});

import { db, schema as s } from "@/db";
import { saveListing, submitListing, moveListing, deleteListing } from "@/actions/listings";
import { respondOffer, sendMessage, startConversation, blockConversation, makeOffer } from "@/actions/chat";
import { createModelReview, createSellerReview, replySellerReview } from "@/actions/reviews";
import { saveSearch } from "@/actions/searches";
import { deleteAccount, saveProfile } from "@/actions/account";
import { createDraft } from "@/lib/listing-core";
import { parsePatch } from "@/lib/listing-rules";
import { exportUser } from "@/lib/account-core";
import { dayInSpain } from "@/lib/review-rules";
import { saveImage } from "@/lib/images";
import { getFile } from "@/lib/storage";
import { scamRisks } from "@/lib/scam";
import { GET as poll } from "@/app/api/conversations/[id]/route";
import { DELETE as delPhoto, POST as hidePlate } from "@/app/api/listings/[id]/photos/[photoId]/route";
import { PATCH as reorder, POST as addPhoto } from "@/app/api/listings/[id]/photos/route";
import { POST as addReport } from "@/app/api/listings/[id]/report/route";

const as = (id: string | null) => { h.user = id ? { id } : null; };
const settle = async () => { while (h.after.length) await h.after.shift(); };
const GOOD = { category: "coches", make: "seat", model: "leon", year: "2019", km: "82.000", fuel: "gasolina", transmission: "manual", body: "compacto", price: "14500", province: "madrid", city: "Getafe", description: "Vendo por cambio de coche, revisiones al día y sin golpes.", showPhone: false };
const row = async (id: number) => (await db.query.listings.findFirst({ where: eq(s.listings.id, id) }))!;
let n = 0;
async function user(name = "Ana") { const id = `u${++n}`; await db.insert(s.user).values({ id, name, email: `${id}@example.test` }); return id; }
async function dealer(owner: string, v: Partial<typeof s.dealers.$inferInsert> = {}) { await db.insert(s.dealers).values({ ownerId: owner, slug: owner, name: "Taller SL", legalName: "Taller SL", nif: "B1", address: "x", postalCode: "28001", city: "Madrid", province: "madrid", phone: "911111111", email: "d@example.test", status: "verified", ...v }); }
async function draft(owner: string, v: Record<string, unknown> = {}, photo = true) {
  as(owner);
  const id = await createDraft(owner, "coches");
  expect(await saveListing(id, { ...GOOD, ...v })).toMatchObject({ ok: true });
  if (photo) await db.insert(s.photos).values({ listingId: id, key: `p/t${id}`, width: 10, height: 10 });
  return id;
}
async function live(owner: string, v: Record<string, unknown> = {}) {
  const id = await draft(owner, v);
  expect(await submitListing(id)).toMatchObject({ ok: true });
  await db.update(s.listings).set({ status: "active", publishedAt: new Date(), bumpedAt: new Date(), expiresAt: new Date(Date.now() + 40 * 864e5) }).where(eq(s.listings.id, id));
  return id;
}
const form = (o: Record<string, string | number>) => { const f = new FormData(); for (const [k, v] of Object.entries(o)) f.set(k, String(v)); return f; };
const req = (body?: BodyInit, origin = "http://localhost:3000", method = "POST") => new Request("http://localhost:3000/x", { method, body, headers: { origin, host: "localhost:3000", ...(body instanceof FormData ? { "content-length": "900" } : {}) } });

beforeAll(async () => { const { migrate } = await import("drizzle-orm/pglite/migrator"); await migrate(db as never, { migrationsFolder: "./drizzle" }); });
beforeEach(async () => { h.after.length = 0; await db.delete(s.rateLimits); });

describe("publishing", () => {
  it("keeps valid draft fields and reports the bad ones", async () => {
    const u = await user(); as(u);
    const id = await createDraft(u, "coches"), r = await saveListing(id, { ...GOOD, year: "1700", vin: "WVWZZZ1KZAW00000O", km: "0" });
    expect(Object.keys(r!.fields!).sort()).toEqual(["vin", "year"]);
    expect(await row(id)).toMatchObject({ make: "seat", modelName: "León", price: 14500, km: 0, year: 0, vin: null });
  });
  it("ignores columns that are not seller fields", () => {
    expect(parsePatch({ status: "active", topUntil: "2099-01-01", sellerId: "x", price: "500" })).toEqual({ patch: { price: 500 }, errors: {} });
  });
  it("needs a photo and complete data", async () => {
    const u = await user(), id = await draft(u, { price: "", make: "seat", model: "otro", modelName: "" }, false), r = await submitListing(id);
    expect(Object.keys(r!.fields!).sort()).toEqual(["modelName", "photos", "price"]);
    expect((await row(id)).status).toBe("draft");
  });
  it("accepts a free text model", async () => {
    const id = await draft(await user(), { model: "otro", modelName: "Málaga 1.5" });
    expect(await submitListing(id)).toMatchObject({ ok: true });
    expect(await row(id)).toMatchObject({ status: "pending", model: "otro", modelName: "Málaga 1.5" });
  });
  it("cannot exceed the free quota with simultaneous publishes", async () => {
    const u = await user(), ids: number[] = [];
    for (let i = 0; i < 6; i++) ids.push(await draft(u));
    const r = await Promise.all(ids.map((i) => submitListing(i)));
    expect(r.filter((x) => x?.ok)).toHaveLength(3);
    const [{ c }] = await db.select({ c: sql<number>`count(*)::int` }).from(s.listings).where(and(eq(s.listings.sellerId, u), eq(s.listings.status, "pending")));
    expect(c).toBe(3);
  });
  it("counts resumed ads and honours the dealer plan while it lasts", async () => {
    const u = await user(); await dealer(u, { plan: "basico", planUntil: new Date(Date.now() + 864e5) });
    const w = { warrantyMonths: "12" }, first = await live(u, w);
    expect(await moveListing(first, "pause")).toMatchObject({ ok: true });
    for (let i = 0; i < 3; i++) await live(u, w);
    await db.update(s.dealers).set({ planUntil: new Date(Date.now() - 1000) }).where(eq(s.dealers.ownerId, u));
    expect((await moveListing(first, "resume"))?.error).toMatch(/límite de 3/);
    await db.update(s.dealers).set({ planUntil: new Date(Date.now() + 864e5) }).where(eq(s.dealers.ownerId, u));
    expect(await moveListing(first, "resume")).toMatchObject({ ok: true });
  });
  it("applies dealer rules on warranty, new cars and wording", async () => {
    const u = await user(); await dealer(u);
    expect((await submitListing(await draft(u, { warrantyMonths: "6" })))?.fields).toHaveProperty("warrantyMonths");
    expect(Object.keys((await submitListing(await draft(u, { condition: "new", warrantyMonths: "" })))!.fields!).sort()).toEqual(["co2", "consumption"]);
    expect(await submitListing(await draft(u, { condition: "new", warrantyMonths: "", co2: "120", consumption: "5,4" }))).toMatchObject({ ok: true });
    expect((await submitListing(await draft(u, { warrantyMonths: "12", description: "Se vende sin garantía y a buen precio, urge." })))?.fields).toHaveProperty("description");
    expect((await submitListing(await draft(await user(), { condition: "km0" })))?.fields).toHaveProperty("condition");
  });
  it("refuses a VIN used by another active or pending ad, also when sent at once", async () => {
    const vin = "VSSZZZ5FZKR012345", [a, b] = [await user(), await user()], x = await draft(a, { vin }), y = await draft(b, { vin });
    as(a); const p1 = submitListing(x); as(b); const p2 = submitListing(y);
    const r = [await p1, await p2];
    expect(r.filter((i) => i?.ok)).toHaveLength(1);
    expect(r.find((i) => !i?.ok)?.fields).toHaveProperty("vin");
  });
  it("lets nobody else touch an ad", async () => {
    const id = await live(await user()); as(await user());
    for (const r of [await saveListing(id, { price: "1000" }), await submitListing(id), await moveListing(id, "sold"), await deleteListing(id)]) expect(r?.ok).toBeUndefined();
    as(null); expect((await moveListing(id, "sold"))?.error).toBeTruthy();
    expect(await row(id)).toMatchObject({ status: "active", price: 14500 });
  });
});

describe("edits", () => {
  it("tells people who saved the ad about a real price drop, by email only if they want", async () => {
    const seller = await user(), id = await live(seller), [a, b] = [await user(), await user()];
    await db.update(s.user).set({ emailAlerts: false }).where(eq(s.user.id, b));
    await db.insert(s.favorites).values([a, b, seller].map((userId) => ({ userId, listingId: id, priceWhenSaved: 14500 })));
    as(seller);
    expect(await saveListing(id, { price: "13900" })).toMatchObject({ ok: true, data: { status: "active" } }); await settle();
    const seen = async () => (await db.select().from(s.notifications).where(eq(s.notifications.kind, "price_drop"))).filter((x) => x.data.listingId === id).map((x) => x.userId).sort();
    expect(await seen()).toEqual([a, b].sort());
    const mail = async (u: string) => (await db.select().from(s.outbox).where(eq(s.outbox.to, `${u}@example.test`))).length;
    expect([await mail(a), await mail(b), await mail(seller)]).toEqual([1, 0, 0]);
    // Up and down again above the lowest price: history grows, nobody is told
    await saveListing(id, { price: "15000" }); await saveListing(id, { price: "14000" }); await settle();
    expect(await mail(a)).toBe(1);
    expect((await db.select().from(s.priceHistory).where(eq(s.priceHistory.listingId, id)).orderBy(s.priceHistory.id)).map((x) => x.price)).toEqual([14500, 13900, 15000, 14000]);
  });
  it("sends material changes back to review and leaves the rest live", async () => {
    const id = await live(await user());
    await saveListing(id, { description: "Texto nuevo con más detalles sobre el coche y su historia." }); expect((await row(id)).status).toBe("active");
    await saveListing(id, { km: "45000" }); expect((await row(id)).status).toBe("pending");
  });
  it("does not let a paused ad change the car and come back without review", async () => {
    const id = await live(await user()); await moveListing(id, "pause");
    expect(await saveListing(id, { make: "audi", model: "a3" })).toMatchObject({ data: { status: "draft" } });
    expect((await moveListing(id, "resume"))?.ok).toBeUndefined();
  });
  it("refuses incomplete data on a live ad", async () => {
    const id = await live(await user());
    expect((await saveListing(id, { price: "" }))?.fields).toHaveProperty("price"); expect((await row(id)).price).toBe(14500);
  });
  it("renews only near the end", async () => {
    const id = await live(await user());
    expect((await moveListing(id, "renew"))?.ok).toBeUndefined();
    await db.update(s.listings).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(s.listings.id, id));
    expect(await moveListing(id, "renew")).toMatchObject({ ok: true }); expect(+(await row(id)).expiresAt!).toBeGreaterThan(Date.now() + 59 * 864e5);
  });
});

describe("photos", () => {
  const png = (w = 400, hh = 300) => sharp({ create: { width: w, height: hh, channels: 3, background: "#fff" } }).composite([{ input: Buffer.from(`<svg width="${w}" height="${hh}"><path d="M150 200h2v40h-2zM170 200h2v40h-2zM190 200h2v40h-2z" fill="#000"/></svg>`) }]).png().toBuffer();
  const ctx = (id: number) => ({ params: Promise.resolve({ id: String(id) }) }), pctx = (id: number, p: number) => ({ params: Promise.resolve({ id: String(id), photoId: String(p) }) });
  const file = async (b: Buffer, name = "a.png") => { const f = new FormData(); f.set("file", new File([new Uint8Array(b)], name)); return f; };
  it("checks origin, owner and file type", async () => {
    const u = await user(), id = await draft(u, {}, false), img = await png();
    expect((await addPhoto(req(await file(img), "https://evil.example"), ctx(id))).status).toBe(403);
    expect((await addPhoto(req(await file(Buffer.from("<svg/>"))), ctx(id))).status).toBe(415);
    as(await user()); expect((await addPhoto(req(await file(img)), ctx(id))).status).toBe(404);
    as(u); expect((await addPhoto(req(await file(img)), ctx(id))).status).toBe(201);
  });
  it("reviews a live ad again after a new photo and keeps the last one", async () => {
    const u = await user(), id = await live(u); as(u);
    const { photo } = await (await addPhoto(req(await file(await png())), ctx(id))).json();
    expect((await row(id)).status).toBe("pending");
    const all = await db.select().from(s.photos).where(eq(s.photos.listingId, id)), first = all.find((p) => p.id !== photo.id)!;
    expect((await reorder(req(JSON.stringify({ order: [photo.id, first.id] }), undefined, "PATCH"), ctx(id))).status).toBe(200);
    expect((await db.select().from(s.photos).where(eq(s.photos.id, photo.id)))[0].position).toBe(0);
    expect((await reorder(req(JSON.stringify({ order: [photo.id] }), undefined, "PATCH"), ctx(id))).status).toBe(409);
    expect((await delPhoto(req(undefined, undefined, "DELETE"), pctx(id, first.id))).status).toBe(200);
    expect((await delPhoto(req(undefined, undefined, "DELETE"), pctx(id, photo.id))).status).toBe(409);
  });
  it("destroys the plate area and the original file", async () => {
    const u = await user(), id = await draft(u, {}, false), img = await saveImage(await png());
    const [p] = await db.insert(s.photos).values({ listingId: id, ...img }).returning(); as(u);
    const res = await hidePlate(req(JSON.stringify({ x: 0.3, y: 0.6, w: 0.3, h: 0.25 })), pctx(id, p.id)), { photo } = await res.json();
    expect(photo.key).not.toBe(img.key); expect(await getFile(`${img.key}-l.webp`)).toBeNull(); expect(await getFile(`${img.key}-s.webp`)).toBeNull();
    const { data, info } = await sharp((await getFile(`${photo.key}-l.webp`))!).greyscale().raw().toBuffer({ resolveWithObject: true });
    const line = Array.from({ length: 60 }, (_, i) => data[(220 * info.width + 145 + i) * info.channels]);
    expect(Math.max(...line.slice(1).map((v, i) => Math.abs(v - line[i])))).toBeLessThan(40); // no sharp strokes left
  });
  it("takes only real PDF reports", async () => {
    const id = await draft(await user());
    expect((await addReport(req(await file(Buffer.from("hello"), "a.pdf")), ctx(id))).status).toBe(415);
    expect((await addReport(req(await file(Buffer.from("%PDF-1.7 x"), "a.pdf")), ctx(id))).status).toBe(201);
    expect(await row(id)).toMatchObject({ reportStatus: "pending", reportKey: expect.stringMatching(/^r\/[a-f0-9]+\.pdf$/) });
  });
});

describe("chat", () => {
  const read = async (u: string, c: number, a = 0) => { as(u); return (await poll(new Request(`http://localhost:3000/api/conversations/${c}?after=${a}`), { params: Promise.resolve({ id: String(c) }) })).json(); };
  const mails = async (u: string) => (await db.select().from(s.outbox).where(eq(s.outbox.to, `${u}@example.test`))).length;
  it("starts once per buyer and ad, counts it and emails once until read", async () => {
    const seller = await user(), buyer = await user(), id = await live(seller);
    expect((await startConversation(id, "Hola"))?.error).toBeTruthy(); // own ad
    as(buyer);
    const a = await startConversation(id, "Hola, ¿sigue disponible?"), b = await startConversation(id, "¿Se puede ver hoy?", 13000); await settle();
    expect(b!.data!.id).toBe(a!.data!.id); const c = Number(a!.data!.id);
    expect((await db.select().from(s.listingStats).where(eq(s.listingStats.listingId, id)))[0].chats).toBe(1);
    expect(await mails(seller)).toBe(1);
    expect((await read(seller, c)).messages).toHaveLength(3);
    as(buyer); await sendMessage(c, "¿Hola?"); await settle(); expect(await mails(seller)).toBe(2);
    as(await user()); expect((await sendMessage(c, "intruso")).error).toBeTruthy(); expect(await read(h.user!.id, c)).toEqual({ error: "notFound" });
  });
  it("lets only the seller answer an open offer", async () => {
    const seller = await user(), buyer = await user(), id = await live(seller); as(buyer);
    const c = Number((await startConversation(id, "Hola", 12000))!.data!.id), second = await makeOffer(c, 12500), offers = (await read(buyer, c)).offers as { id: number; status: string }[];
    expect(offers.map((o) => o.status)).toEqual(["replaced", "open"]);
    expect((await respondOffer(second.message!.id, true)).error).toBeTruthy();
    as(seller); expect((await makeOffer(c, 9000)).error).toBeTruthy(); expect((await respondOffer(offers[0].id, true)).error).toBeTruthy();
    expect(await respondOffer(second.message!.id, true)).toMatchObject({ ok: true }); expect((await respondOffer(second.message!.id, false)).error).toBeTruthy();
  });
  it("blocks across all ads of the two people", async () => {
    const seller = await user(), buyer = await user(), [x, y] = [await live(seller), await live(seller)]; as(buyer);
    const c = Number((await startConversation(x, "Hola"))!.data!.id);
    as(seller); await blockConversation(c, true); as(buyer);
    expect((await sendMessage(c, "a")).error).toBeTruthy(); expect((await startConversation(y, "Hola"))?.error).toBeTruthy(); expect((await blockConversation(c, false))?.error).toBeTruthy();
  });
  it("keeps chats and reviews when the seller deletes the ad", async () => {
    const seller = await user(), buyer = await user(), id = await live(seller, { vin: "VSSZZZ5FZKR099999", plate: "1234 BCD" }); as(buyer); await startConversation(id, "Hola");
    as(seller); expect(await deleteListing(id)).toMatchObject({ ok: true });
    expect(await row(id)).toMatchObject({ status: "removed", vin: null, plate: null, description: "" });
    const clean = await draft(seller); expect(await deleteListing(clean)).toMatchObject({ ok: true }); expect(await row(clean)).toBeUndefined();
  });
});

describe("reviews", () => {
  it("needs a two-way chat, the buyer, one time and a recent date", async () => {
    const seller = await user(), buyer = await user(), id = await live(seller); as(buyer);
    const c = Number((await startConversation(id, "Hola, ¿sigue disponible?"))!.data!.id), good = { conversationId: c, rating: 2, body: "El coche no era como en el anuncio.", experienceDate: dayInSpain() };
    expect((await createSellerReview(null, form(good)))?.error).toMatch(/los dos/);
    as(seller); await sendMessage(c, "Sí"); expect((await createSellerReview(null, form(good)))?.error).toMatch(/comprador/);
    as(buyer);
    expect((await createSellerReview(null, form({ ...good, experienceDate: dayInSpain(31) })))?.fields).toHaveProperty("experienceDate");
    expect((await createSellerReview(null, form({ ...good, experienceDate: dayInSpain(-2) })))?.fields).toHaveProperty("experienceDate");
    expect((await createSellerReview(null, form({ ...good, rating: 6 })))?.fields).toHaveProperty("rating");
    const r = await createSellerReview(null, form(good)); expect(r).toMatchObject({ ok: true });
    expect((await createSellerReview(null, form(good)))?.error).toMatch(/Ya has/);
    expect((await replySellerReview(null, form({ reviewId: r!.data!.id, reply: "no" })))?.error).toBeTruthy();
    as(seller); expect(await replySellerReview(null, form({ reviewId: r!.data!.id, reply: "Lo siento." }))).toMatchObject({ ok: true }); expect((await replySellerReview(null, form({ reviewId: r!.data!.id, reply: "Otra" })))?.error).toBeTruthy();
  });
  it("stores model reviews for moderation", async () => {
    as(await user()); const f = { make: "seat", model: "leon", year: 2019, rating: 4, comfort: 4, reliability: 5, costs: 3, title: "Muy contento", pros: "Gasta poco y anda bien", cons: "El maletero es justo", body: "" };
    const r = await createModelReview(null, form(f)); expect(r).toMatchObject({ ok: true });
    expect((await db.select().from(s.modelReviews).where(eq(s.modelReviews.id, Number(r!.data!.id))))[0].status).toBe("pending");
    expect((await createModelReview(null, form(f)))?.error).toBeTruthy(); expect((await createModelReview(null, form({ ...f, model: "nope" })))?.fields).toHaveProperty("model");
  });
});

describe("account", () => {
  it("canonicalises saved searches and never opts in by itself", async () => {
    const u = await user(); as(u);
    expect(await saveSearch("/en/coches/seat/leon?pagina=3&precio_max=15000&utm=x", " León barato ")).toMatchObject({ ok: true });
    expect(await saveSearch("https://evil.example", "x")).toHaveProperty("error"); expect(await saveSearch("/admin", "x")).toHaveProperty("error");
    expect(await saveSearch("/coches/seat/leon?precio_max=15000", "León", true)).toMatchObject({ ok: true });
    const rows = await db.select().from(s.savedSearches).where(eq(s.savedSearches.userId, u));
    expect(rows).toHaveLength(1); expect(rows[0]).toMatchObject({ path: "/coches/seat/leon?precio_max=15000", name: "León", alerts: true });
  });
  it("validates the profile and cannot change the role", async () => {
    const u = await user(); as(u);
    expect((await saveProfile(null, form({ name: "A", phone: "12", locale: "xx" })))?.fields).toMatchObject({ name: expect.any(String), phone: expect.any(String), locale: expect.any(String) });
    expect(await saveProfile(null, form({ name: "Ana Ruiz", phone: "612 345 678", province: "madrid", locale: "ru", role: "admin", emailAlerts: "on" }))).toMatchObject({ ok: true });
    expect(await db.query.user.findFirst({ where: eq(s.user.id, u) })).toMatchObject({ phone: "612345678", role: "user", emailAlerts: true, emailMessages: false, marketingOptIn: false });
  });
  it("exports own data without the other person's id, then erases all but the orders", async () => {
    const seller = await user(), buyer = await user(), id = await live(seller); as(buyer); await startConversation(id, "Hola");
    const img = await saveImage(await sharp({ create: { width: 20, height: 20, channels: 3, background: "red" } }).png().toBuffer()); await db.insert(s.photos).values({ listingId: id, ...img });
    const [o] = await db.insert(s.orders).values({ userId: seller, product: "impulso", amountCents: 499, vatCents: 87, provider: "demo" }).returning();
    await db.insert(s.account).values({ id: `a-${seller}`, accountId: seller, providerId: "credential", userId: seller, password: "SECRET-HASH" });
    const json = JSON.stringify(await exportUser(seller)); expect(json).toContain("Hola"); expect(json).not.toContain(`"${buyer}"`); expect(json).not.toContain("SECRET-HASH");
    as(seller);
    expect((await deleteAccount(null, form({ confirm: "wrong" })))?.fields).toHaveProperty("confirm");
    await expect(deleteAccount(null, form({ confirm: "right" }))).rejects.toThrow("REDIRECT /");
    expect(await row(id)).toBeUndefined(); expect(await getFile(`${img.key}-l.webp`)).toBeNull();
    expect((await db.select().from(s.orders).where(eq(s.orders.id, o.id)))[0]).toMatchObject({ userId: null, amountCents: 499 });
  });
});

describe("scam warnings", () => {
  it.each([
    ["Hazme un Bizum de 200 y te lo guardo", "payment"], ["Tienes que pagar una señal por adelantado", "payment"], ["ES91 2100 0418 4502 0005 1332", "payment"], ["Please send the deposit by bank transfer", "payment"], ["Переведите предоплату на карту", "payment"],
    ["Estoy en el extranjero, lo lleva un transportista", "courier"], ["I am abroad, the courier will bring it", "courier"], ["Машину привезёт курьер", "courier"],
    ["Pásame el código de verificación que te llega", "code"], ["Send me the verification code", "code"], ["Скажите код из СМС", "code"],
    ["Escríbeme por WhatsApp", "link"], ["Mira https://pago-seguro.example/x", "link"], ["wa.me/34600000000", "link"], ["Напишите в телеграм", "link"], ["entra en envio-coches.com", "link"],
  ])("%s", (text, kind) => expect(scamRisks(text)).toContain(kind));
  it.each(["Hola, ¿sigue disponible? ¿Cuántos kilómetros tiene?", "¿La transferencia del coche está incluida en el precio?", "Tiene el depósito lleno y la ITV pasada", "Puedo verlo mañana en Getafe.me viene bien", "Is the service book complete?", "Можно посмотреть завтра? Какой пробег?", "Te lo dejo en 12.500 euros", "http://localhost:3000/anuncio/x-1"])("leaves alone: %s", (text) => expect(scamRisks(text)).toEqual([]));
});
