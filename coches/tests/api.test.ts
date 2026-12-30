import { beforeAll, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";

const h = vi.hoisted(() => { process.env.PGLITE_DIR = "memory://api"; delete process.env.DATABASE_URL; return { user: null as null | { id: string } }; });
vi.mock("next/cache", () => ({ revalidatePath: () => {}, refresh: () => {} }));
vi.mock("next/headers", () => ({ headers: async () => new Headers(), cookies: async () => ({ get: () => undefined }) }));
vi.mock("next/navigation", () => ({ redirect: (u: string) => { throw new Error(`REDIRECT ${u}`); }, notFound: () => { throw new Error("NOT_FOUND"); } }));
vi.mock("next/server", () => ({ after: () => {} }));
vi.mock("@/lib/auth", () => ({ auth: { api: {} } }));
vi.mock("@/lib/session", async () => {
  const { db, schema } = await import("@/db");
  const currentUser = async () => (h.user ? ((await db.query.user.findFirst({ where: eq(schema.user.id, h.user.id) })) ?? null) : null);
  return { currentUser, myDealer: async (id: string) => (await db.query.dealers.findFirst({ where: eq(schema.dealers.ownerId, id) })) ?? null };
});
import { db, schema as s } from "@/db";
import { GET, POST } from "@/app/api/v1/[...path]/route";
import { sameOrigin } from "@/app/api/listings/_lib";

const as = (id: string | null) => { h.user = id ? { id } : null; };
const ctx = (p: string) => ({ params: Promise.resolve({ path: p.split("?")[0].split("/") }) });
const get = async (p: string) => { const r = await GET(new Request(`http://localhost/api/v1/${p}`), ctx(p)); return { status: r.status, body: await r.json() }; };
const post = async (p: string, body: object = {}) => { const r = await POST(new Request(`http://localhost/api/v1/${p}`, { method: "POST", headers: { authorization: "Bearer x", "content-type": "application/json" }, body: JSON.stringify(body) }), ctx(p)); return { status: r.status, body: await r.json() }; };
let live = 0, draft = 0;
beforeAll(async () => {
  const { migrate } = await import("drizzle-orm/pglite/migrator"); await migrate(db as never, { migrationsFolder: "./drizzle" });
  for (const id of ["seller", "buyer", "other"]) await db.insert(s.user).values({ id, name: id, email: `${id}@x.test`, emailVerified: true, termsVersion: "1", createdAt: new Date(), updatedAt: new Date() } as never);
  const base = { sellerId: "seller", category: "coches", make: "seat", model: "leon", modelName: "León", title: "SEAT León", slug: "seat-leon", year: 2019, km: 82000, fuel: "gasolina", transmission: "manual", body: "compacto", price: 14500, province: "madrid", city: "Getafe", description: "Texto", phone: "600111222", showPhone: false, vin: "VSSZZZ5FZKR000001", plate: "1234ABC" };
  [live, draft] = (await db.insert(s.listings).values([{ ...base, status: "active", publishedAt: new Date(), expiresAt: new Date(Date.now() + 864e5) }, { ...base, vin: null, status: "draft" }] as never).returning({ id: s.listings.id })).map((x) => x.id);
});

describe("phone API", () => {
  it("asks for a login on private screens", async () => {
    as(null);
    for (const p of ["me", "mine", "favorites", "searches", "inbox", "thread/1", "notifications", "decisions", "export", `edit/${live}`]) expect((await get(p)).status, p).toBe(401);
    for (const p of ["listing.create", "listing.delete", "chat.send", "favorite", "account.delete"]) expect((await post(p, { id: live })).status, p).toBe(401);
  });
  it("refuses names that are not actions", async () => { as("buyer"); for (const p of ["constructor", "__proto__", "toString", "nope"]) { expect((await post(p)).status, p).toBe(404); expect((await get(p)).status, p).toBe(404); } });
  it("shows an ad without private data", async () => {
    as("buyer"); const r = await get(`listing/${live}`), text = JSON.stringify(r.body);
    expect(r.status).toBe(200);
    for (const x of ["VSSZZZ5FZKR000001", "1234ABC", "600111222", "seller@x.test", '"vin"', '"plate"', "sellerId", "reportKey"]) expect(text, x).not.toContain(x);
  });
  it("hides a hidden phone and drafts of other people", async () => {
    as("buyer");
    expect(JSON.stringify((await post("phone", { id: live })).body)).not.toContain("600111222");
    expect((await get(`listing/${draft}`)).status).toBe(404);
    expect((await get(`edit/${live}`)).status).toBe(404);
  });
  it("does not change ads of other people", async () => {
    as("buyer");
    for (const [p, b] of [["listing.save", { id: live, fields: { price: "1" } }], ["listing.move", { id: live, move: "sold" }], ["listing.delete", { id: live }], ["listing.submit", { id: draft }]] as const) expect((await post(p, b)).body.ok, p).not.toBe(true);
    const l = await db.query.listings.findFirst({ where: eq(s.listings.id, live) });
    expect([l?.price, l?.status]).toEqual([14500, "active"]);
  });
  it("keeps a conversation between its two people", async () => {
    as("buyer"); const c = await post("chat.start", { id: live, body: "Hola, ¿sigue disponible?" });
    expect(c.body.ok).toBe(true);
    as("other"); expect((await get(`thread/${c.body.data.id}`)).status).toBe(404); expect((await post("chat.send", { id: c.body.data.id, body: "x" })).body.ok).not.toBe(true);
    as("seller"); const t = await get(`thread/${c.body.data.id}`); expect(t.body.messages).toHaveLength(1); expect(t.body.messages[0].mine).toBe(false);
  });
  it("accepts a token without an Origin, never a cookie without one", () => {
    const r = (h: Record<string, string>) => sameOrigin(new Request("http://localhost/x", { headers: h }));
    expect(r({ authorization: "Bearer t" })).toBe(true); expect(r({ authorization: "Bearer t", cookie: "a=b" })).toBe(false); expect(r({})).toBe(false); expect(r({ authorization: "Basic t" })).toBe(false);
  });
});
