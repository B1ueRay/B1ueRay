"use server";
import { and, eq, inArray, isNotNull, like, ne } from "drizzle-orm";
import { refresh } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import type { ActionState } from "@/components/ui";
import { decode, MAX_BYTES, parseCsv, readRows } from "@/components/dealer/csv";
import { isProvince } from "@/data/provinces";
import { db, schema } from "@/db";
import { common } from "@/i18n/common";
import { dealerDict } from "@/i18n/dealer";
import { getLocale } from "@/i18n/server";
import { removeImage, saveImage } from "@/lib/images";
import { refreshDerived } from "@/lib/listings";
import { parsePhone } from "@/lib/listing-rules";
import { cleanNif, isValidNif } from "@/lib/moderation";
import { audit } from "@/lib/notify";
import { activePlan, PLAN_LIMITS } from "@/lib/products";
import { rateLimit } from "@/lib/rate-limit";
import { currentUser, myDealer } from "@/lib/session";
import { slugify } from "@/lib/slug";

const D = schema.dealers, L = schema.listings;
const phoneOk = (s: string) => { try { return !!parsePhone(s); } catch { return false; } };
const text = (max: number) => z.string().trim().max(max, "long"), need = (max: number) => text(max).min(1, "required");
const Form = z.object({
  name: need(80), legalName: need(120), nif: need(20).refine(isValidNif, "nif").transform(cleanNif), registry: text(200), address: need(160), postalCode: need(5).regex(/^(0[1-9]|[1-4]\d|5[0-2])\d{3}$/, "postal"), city: need(60),
  province: z.string().refine(isProvince, "province"), phone: need(20).refine(phoneOk, "phone").transform((s) => String(parsePhone(s))), email: z.email("email").max(200, "long"), website: text(200).refine((s) => !s || (/^https:\/\//.test(s) && URL.canParse(s)), "web"),
  description: text(3000), hours: text(200),
});
const KEYS = Object.keys(Form.shape) as (keyof z.infer<typeof Form>)[];
/** What we checked by hand: changing it means checking again. */
const IDENTITY = ["name", "legalName", "nif", "registry", "address", "postalCode", "city", "province"] as const;

export async function saveDealer(_: ActionState, fd: FormData): Promise<ActionState> {
  const l = await getLocale(), u = await currentUser(), t = dealerDict[l].acc.err as Record<string, string>;
  if (!u) return { error: common[l].loginNeeded };
  if (!(await rateLimit(`dealer:${u.id}`, 30, 3600))) return { error: common[l].tooMany };
  const cur = await db.query.dealers.findFirst({ where: eq(D.ownerId, u.id) });
  const p = Form.safeParse(Object.fromEntries(KEYS.map((k) => [k, String(fd.get(k) ?? "").trim()])));
  const fields: Record<string, string> = {};
  if (!p.success) for (const i of p.error.issues) fields[String(i.path[0])] ??= t[i.message] ?? t.required;
  if (!cur && fd.get("cert") !== "1") fields.cert = t.cert;
  if (!p.success || Object.keys(fields).length) return { fields };
  const file = fd.get("logo");
  let logoKey = cur?.logoKey ?? null;
  if (file instanceof File && file.size) {
    if (file.size > 1_600_000) return { fields: { logo: dealerDict[l].acc.tooBig } };
    try { logoKey = (await saveImage(Buffer.from(await file.arrayBuffer()), "logo")).key; } catch { return { fields: { logo: t.image } }; }
  }
  const v = { ...p.data, registry: p.data.registry || null, website: p.data.website || null, hours: p.data.hours || null, logoKey };
  if (cur) {
    const changed = IDENTITY.some((k) => (cur[k] ?? null) !== v[k]);
    // A suspension is only lifted by a person
    const status = cur.status === "suspended" ? cur.status : cur.status === "rejected" || changed ? "pending" : cur.status;
    await db.update(D).set({ ...v, status, ...(status === "pending" && { statusReason: null }) }).where(and(eq(D.id, cur.id), eq(D.ownerId, u.id)));
    if (cur.logoKey && cur.logoKey !== logoKey) await removeImage(cur.logoKey).catch(() => {});
    if (status !== cur.status) await audit(u.id, "dealer.changed", `dealer:${cur.id}`);
  } else {
    const base = slugify(v.name).slice(0, 60), taken = new Set((await db.select({ s: D.slug }).from(D).where(like(D.slug, `${base}%`))).map((r) => r.s));
    let slug = base; for (let i = 2; taken.has(slug); i++) slug = `${base}-${i}`;
    const [d] = await db.insert(D).values({ ...v, ownerId: u.id, slug, selfCertifiedAt: new Date() }).onConflictDoNothing().returning({ id: D.id });
    if (!d) return { error: common[l].error };
    // From now on every ad of this person is shown as a trader's
    await db.update(L).set({ dealerId: d.id }).where(eq(L.sellerId, u.id));
    await audit(u.id, "dealer.created", `dealer:${d.id}`);
  }
  if (!cur || cur.name !== v.name) after(async () => { for (const r of await db.select({ id: L.id }).from(L).where(and(eq(L.sellerId, u.id), inArray(L.status, ["active", "pending", "paused"]))).limit(300)) await refreshDerived(r.id); });
  refresh();
  return { ok: true };
}

export async function importCsv(_: ActionState, fd: FormData): Promise<ActionState> {
  const l = await getLocale(), u = await currentUser(), t = dealerDict[l].acc, e = t.csvErr;
  if (!u) return { error: common[l].loginNeeded };
  const d = await myDealer(u.id);
  if (!d || d.status === "rejected" || d.status === "suspended" || !PLAN_LIMITS[activePlan(d)].csv) return { error: t.csvNo };
  if (!(await rateLimit(`csv:${u.id}`, 20, 3600))) return { error: common[l].tooMany };
  const file = fd.get("file");
  if (!(file instanceof File) || !file.size || file.size > MAX_BYTES) return { fields: { file: e.file } };
  const r = readRows(parseCsv(decode(new Uint8Array(await file.arrayBuffer()))));
  if (r.error) return { error: r.error === "header" ? e.header(r.missing!.join(", ")) : e[r.error] };
  const vins = r.items.map((i) => i.vin).filter((v): v is string => !!v);
  if (vins.length) {
    const used = new Set((await db.select({ v: L.vin }).from(L).where(and(eq(L.sellerId, u.id), isNotNull(L.vin), inArray(L.vin, vins), ne(L.status, "removed"), ne(L.status, "sold")))).map((x) => x.v));
    r.items.forEach((i, n) => { if (i.vin && used.has(i.vin)) r.errors.push({ row: n + 2, col: "bastidor", code: "vinTaken" }); });
  }
  if (r.errors.length) {
    const say = (code: string, info?: string) => { const m = e[code as keyof typeof e]; return typeof m === "function" ? m(info ?? "") : m; };
    return { data: { errors: r.errors.sort((a, b) => a.row - b.row).slice(0, 100).map((x) => `${t.row} ${x.row}, ${x.col}: ${say(x.code, x.info)}`).join("\n") } };
  }
  // Drafts are completed with photos and go through the same checks as any other ad when submitted
  await db.transaction(async (tx) => {
    for (const i of r.items) await tx.insert(L).values({ ...i, sellerId: u.id, dealerId: d.id, status: "draft", make: i.make!, model: i.model!, modelName: i.modelName!, year: i.year!, km: i.km!, price: i.price!, fuel: i.fuel!, transmission: i.transmission!, body: i.body!, province: i.province || d.province, city: i.city || d.city, phone: d.phone, showPhone: true });
  });
  await audit(u.id, "dealer.import", `dealer:${d.id}`, { rows: r.items.length });
  refresh();
  return { ok: true, data: { n: r.items.length } };
}
