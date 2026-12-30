import type { Metadata } from "next";
import { asc, count, desc, eq } from "drizzle-orm";
import { approveAd } from "@/actions/admin";
import { Pager, pageOf } from "@/components/admin/pager";
import { Dl, RestrictForm, Tabs } from "@/components/admin/parts";
import { AdPreview } from "@/components/dealer/ad-preview";
import { ActionForm } from "@/components/pay/form";
import { Empty } from "@/components/ui";
import { makeName } from "@/data/catalog";
import { provinceName } from "@/data/provinces";
import { db, schema } from "@/db";
import { adminDict } from "@/i18n/admin";
import { dealerDict } from "@/i18n/dealer";
import { Link } from "@/i18n/client";
import { label } from "@/i18n/labels";
import { getLocale } from "@/i18n/server";
import { day, num } from "@/lib/format";
import { requireStaff } from "@/lib/session";
export const metadata: Metadata = { title: "Admin" };
const STATUS = ["pending", "active", "paused", "draft", "rejected", "ended"] as const;
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireStaff();
  const l = await getLocale(), t = adminDict[l], c0 = dealerDict[l].camp, sp = await searchParams, A = schema.adCampaigns, size = 15, st = (STATUS as readonly string[]).includes(sp.estado!) ? sp.estado! : "pending";
  const [rows, [{ n }]] = await Promise.all([db.select().from(A).where(eq(A.status, st)).orderBy(st === "pending" ? asc(A.id) : desc(A.id)).limit(size).offset((pageOf(sp) - 1) * size), db.select({ n: count() }).from(A).where(eq(A.status, st))]);
  return (
    <div className="grid gap-5"><h1>{t.nav.ads}</h1><p>{t.ad.check}</p><Tabs path="/admin/publicidad" sp={sp} current={st} items={STATUS.map((s) => [s, c0.status[s]] as const)} />
      {!rows.length ? <Empty title={t.nothing} /> : <ul className="grid gap-4">{rows.map((c) => (
        <li key={c.id} className="panel grid gap-4"><AdPreview c={c} locale={l} />
          <Dl rows={[[c0.advertiser, c.advertiser], [c0.payer, c.payer], [c0.url, <a key="u" href={/^https:\/\//.test(c.url) ? c.url : undefined} target="_blank" rel="nofollow noopener noreferrer" className="break-all underline">{c.url}</a>], [c0.placement, label(dealerDict[l].ads.places, c.placement)], [c0.make, c.make ? makeName(c.make) : c0.any], [c0.province, c.province ? provinceName(c.province) : c0.any], [t.ad.budget, `${num(l, c.impressions)} / ${num(l, c.impressionsBought)}`], [c0.clicks, num(l, c.clicks)], ...(c.endsAt ? [[t.status, c0.until(day(l, c.endsAt))] as [string, string]] : [])]} />
          {c.ownerId && <p><Link href={`/admin/usuarios/${c.ownerId}`} className="underline">{t.us.view}</Link></p>}{c.statusReason && <p className="note">{c.statusReason}</p>}
          <div className="flex flex-wrap items-start gap-3">{st === "pending" && <ActionForm action={approveAd} submit={t.ad.approve}><input type="hidden" name="id" value={c.id} /></ActionForm>}{["pending", "active", "paused"].includes(st) && <RestrictForm type="ad" id={c.id} label={st === "pending" ? t.ad.reject : t.ad.stop} locale={l} />}</div>
        </li>))}</ul>}
      <Pager path="/admin/publicidad" sp={sp} total={n} size={size} />
    </div>
  );
}
