import type { Metadata } from "next";
import { AlertTriangle } from "lucide-react";
import { and, desc, eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { approveListing } from "@/actions/admin";
import { DgtForm } from "@/components/admin/dgt-form";
import { Dl, RestrictForm } from "@/components/admin/parts";
import { ActionForm } from "@/components/pay/form";
import { provinceName } from "@/data/provinces";
import { db, schema } from "@/db";
import { adminDict } from "@/i18n/admin";
import { Link } from "@/i18n/client";
import { label, labels } from "@/i18n/labels";
import { reportsDict } from "@/i18n/reports";
import { getLocale } from "@/i18n/server";
import { day, eur, listingPath, listingTitle, num } from "@/lib/format";
import { getListing } from "@/lib/listings";
import { media } from "@/lib/media";
import { listingFlags, recentDecisions } from "@/lib/moderation";
import { requireStaff } from "@/lib/session";
export const metadata: Metadata = { title: "Admin" };
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  await requireStaff();
  const raw = (await params).id, x = /^\d{1,9}$/.test(raw) ? await getListing(Number(raw)) : null;
  if (!x) notFound();
  const l = await getLocale(), t = adminDict[l], b = labels[l], R = schema.decisions, u = (await db.query.user.findFirst({ where: eq(schema.user.id, x.sellerId) }))!;
  const [flags, past, history] = await Promise.all([listingFlags(x, u), recentDecisions(u.id), db.select().from(R).where(and(eq(R.targetType, "listing"), eq(R.targetId, String(x.id)))).orderBy(desc(R.id)).limit(10)]);
  const yn = (v: boolean) => (v ? t.yes : t.no), or = (v: unknown) => (v == null || v === "" ? t.none : String(v));
  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-center gap-3"><h1 className="mr-auto">{listingTitle(x) || `#${x.id}`}</h1><span className="tag tag-via">{label(b.status, x.status)}</span>{x.status === "active" && <Link href={listingPath(x)} className="btn btn-line">{t.ls.public}</Link>}</div>
      <section className={`note ${flags.length ? "note-bad" : ""}`}><h2 className="text-lg">{t.ls.signals}</h2>{flags.length ? <ul className="mt-2 grid gap-1">{flags.map((f) => <li key={f.code} className="flex gap-2"><AlertTriangle size={18} aria-hidden className="mt-0.5 flex-none text-bad" /><span><strong>{t.flag[f.code]}</strong>{f.info && `: ${f.info}`}</span></li>)}</ul> : <p>{t.ls.noSignals}</p>}</section>
      <section><h2 className="mb-2">{t.ls.photos} ({x.photos.length})</h2>{x.photos.length ? <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">{x.photos.map((p, i) => <li key={p.key}><a href={media(p.key, "l")} target="_blank" rel="noopener">{/* eslint-disable-next-line @next/next/no-img-element */}<img src={media(p.key)} alt={`${t.ls.photos} ${i + 1}`} className="aspect-[4/3] w-full rounded object-cover" loading="lazy" /></a></li>)}</ul> : <p className="text-mute">{t.ls.noPhotos}</p>}</section>
      <section className="panel grid gap-3"><h2 className="text-lg">{t.ls.vehicle}</h2>
        <p>{[label(b.category, x.category), label(b.condition, x.condition), `${x.month ? `${x.month}/` : ""}${x.year}`, `${num(l, x.km)} km`, label(b.fuel, x.fuel), label(b.transmission, x.transmission), label(b.body, x.body), x.powerCv && `${x.powerCv} CV`, x.displacement && `${x.displacement} cc`, x.badge && label(b.badge, x.badge), x.city, x.province && provinceName(x.province)].filter(Boolean).join(", ")}</p>
        <Dl rows={[[t.ls.price, eur(l, x.price)], [t.ls.market, x.marketPrice ? `${eur(l, x.marketPrice)} (${x.marketSample})` : t.ls.noMarket], ["ITV", x.itvUntil ? day(l, x.itvUntil) : t.none], [t.ls.warranty, or(x.warrantyMonths)], ["CO₂ (g/km)", or(x.co2)], ["ID", `#${x.id}`]]} />
        <h2 className="text-lg">{t.ls.desc}</h2><p className="whitespace-pre-line">{x.description || t.none}</p>
      </section>
      <section className="panel grid gap-3"><h2 className="text-lg">{t.ls.private}</h2><Dl rows={[[t.ls.vin, or(x.vin)], [t.ls.plate, or(x.plate)], [t.ls.phone, or(x.phone)], [t.ls.email, u.email]]} />
        <p>{t.ls.seller}: <Link href={`/admin/usuarios/${u.id}`} className="font-bold underline">{u.name}</Link>{x.dealer && ` (${x.dealer.name}, ${x.dealer.status})`}, {t.ls.since(day(l, u.createdAt))}. {t.us.verified}: {yn(u.emailVerified)}. {past > 0 && <strong className="text-bad">{t.ls.decisions(past)}.</strong>}</p></section>
      {x.reportStatus === "pending" && x.reportKey && <section className="panel grid gap-3"><h2 className="text-lg">{t.nav.dgt}</h2><p>{t.dgt.intro}</p><DgtForm id={x.id} locale={l} /></section>}
      {history.length > 0 && <section><h2 className="mb-2 text-lg">{t.ls.history}</h2><ul className="grid gap-2">{history.map((h) => <li key={h.id} className="note">{day(l, h.createdAt)}: <strong>{label(reportsDict[l].action, h.action)}</strong>. {label(reportsDict[l].grounds, h.ground)}. {h.facts}{h.appealStatus && <span className="block font-bold">{label(reportsDict[l].appealState, h.appealStatus)}</span>}</li>)}</ul></section>}
      {x.statusReason && <p className="note"><strong>{t.ls.reason}:</strong> {x.statusReason}</p>}
      {(x.status === "pending" || ["active", "paused", "expired", "sold"].includes(x.status)) && <div className="sticky bottom-16 z-10 grid gap-3 rounded-box border-2 border-ink bg-paper p-3 md:bottom-3">{x.status === "pending" && <ActionForm action={approveListing} submit={t.ls.approve}><input type="hidden" name="id" value={x.id} /></ActionForm>}<RestrictForm type="listing" id={x.id} label={x.status === "pending" ? t.ls.reject : t.ls.remove} locale={l} /></div>}
    </div>
  );
}
