"use server";
import { and, eq, gt, inArray, isNull, or, sql } from "drizzle-orm";
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import type { ActionState } from "@/components/ui";
import { makeName } from "@/data/catalog";
import { isProvince } from "@/data/provinces";
import { db, schema } from "@/db";
import { common } from "@/i18n/common";
import { dealerDict } from "@/i18n/dealer";
import { getLocale, lp } from "@/i18n/server";
import { removeImage, saveImage } from "@/lib/images";
import { rateLimit } from "@/lib/rate-limit";
import { currentUser } from "@/lib/session";

const A = schema.adCampaigns;
const id = z.coerce.number().int().positive().max(2147483647);
const need = (max: number) => z.string().trim().min(1, "required").max(max, "long");
const Form = z.object({
  advertiser: need(100), payer: need(100), title: need(60), body: z.string().trim().max(120, "long"), cta: need(24),
  url: need(500).refine((s) => /^https:\/\/[^\s@/]+\.[^\s@/]+/.test(s) && URL.canParse(s) && !new URL(s).username, "web"), placement: z.enum(["home", "results", "listing"], "required"),
  province: z.string().transform((s) => (isProvince(s) ? s : null)), make: z.string().transform((s) => (s && makeName(s) !== s ? s : null)),
});
export async function saveCampaign(_: ActionState, fd: FormData): Promise<ActionState> {
  const l = await getLocale(), u = await currentUser(), t = dealerDict[l].acc.err as Record<string, string>;
  if (!u) return { error: common[l].loginNeeded };
  if (!(await rateLimit(`campaign:${u.id}`, 40, 3600))) return { error: common[l].tooMany };
  const p = Form.safeParse(Object.fromEntries(Object.keys(Form.shape).map((k) => [k, String(fd.get(k) ?? "")])));
  if (!p.success) { const fields: Record<string, string> = {}; for (const i of p.error.issues) fields[String(i.path[0])] ??= t[i.message] ?? t.required; return { fields }; }
  const cid = id.safeParse(fd.get("id")), mine = cid.success ? and(eq(A.id, cid.data), eq(A.ownerId, u.id)) : undefined;
  const cur = mine ? await db.query.adCampaigns.findFirst({ where: mine }) : null;
  if (mine && !cur) return { error: common[l].error };
  const file = fd.get("image");
  let imageKey = cur?.imageKey ?? null;
  if (file instanceof File && file.size) {
    if (file.size > 1_600_000) return { fields: { image: dealerDict[l].acc.tooBig } };
    try { imageKey = (await saveImage(Buffer.from(await file.arrayBuffer()), "ad")).key; } catch { return { fields: { image: t.image } }; }
  }
  const v = { ...p.data, ...(p.data.placement === "home" && { province: null, make: null }), imageKey };
  let to: number;
  if (cur) {
    // Any edit goes back to a person. Decided in SQL from the live counters, not from what we read above.
    const [r] = await db.update(A).set({ ...v, statusReason: null, status: sql`case when ${A.status} = 'ended' then 'ended' when ${A.impressionsBought} > ${A.impressions} then 'pending' else 'draft' end` }).where(and(mine, inArray(A.status, ["draft", "pending", "active", "paused", "rejected", "ended"]))).returning({ id: A.id });
    if (!r) return { error: dealerDict[l].camp.cant };
    if (cur.imageKey && cur.imageKey !== imageKey) await removeImage(cur.imageKey).catch(() => {});
    to = r.id;
  } else [{ id: to }] = await db.insert(A).values({ ...v, ownerId: u.id }).returning({ id: A.id });
  redirect(await lp(`/cuenta/publicidad?campana=${to}`));
}
export async function toggleCampaign(_: ActionState, fd: FormData): Promise<ActionState> {
  const l = await getLocale(), u = await currentUser(), n = id.safeParse(fd.get("id")), on = fd.get("to") === "active";
  if (!u || !n.success) return { error: common[l].loginNeeded };
  // `startsAt` is only set on approval, so nothing unreviewed can be resumed
  const [r] = await db.update(A).set({ status: on ? "active" : "paused" }).where(and(eq(A.id, n.data), eq(A.ownerId, u.id), eq(A.status, on ? "paused" : "active"), or(isNull(A.endsAt), gt(A.endsAt, new Date())), sql`${A.startsAt} is not null`)).returning({ id: A.id });
  refresh();
  return r ? { ok: true } : { error: common[l].error };
}
