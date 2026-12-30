import type { Metadata } from "next";
import { and, count, desc, eq, gt, gte, inArray, or, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { PROVINCES } from "@/data/provinces";
import { saveDealer } from "@/actions/dealer";
import { spendIncludedTop } from "@/actions/payments";
import { dealerDict } from "@/i18n/dealer";
import { pay } from "@/i18n/pay";
import { Link } from "@/i18n/client";
import { getLocale } from "@/i18n/server";
import { ImportForm } from "@/components/dealer/import-form";
import { DealerLogo } from "@/components/dealer/logo";
import { ActionForm, AreaField, CheckField, FileField, SelectField, TextField } from "@/components/pay/form";
import { PayForm } from "@/components/pay/pay-form";
import { day, eurCents, listingTitle, num } from "@/lib/format";
import { includedTops, paymentProvider } from "@/lib/payments";
import { activePlan, netOf, PLAN_LIMITS, PRODUCTS, vatOf } from "@/lib/products";
import { requireUser } from "@/lib/session";
export const generateMetadata = async (): Promise<Metadata> => ({ title: dealerDict[await getLocale()].acc.title });
export default async function Page({ searchParams }: { searchParams: Promise<{ plan?: string }> }) {
  const u = await requireUser(), l = await getLocale(), t = dealerDict[l].acc, sp = await searchParams, L = schema.listings, S = schema.listingStats;
  const d = await db.query.dealers.findFirst({ where: eq(schema.dealers.ownerId, u.id) });
  const form = (
    <ActionForm action={saveDealer} submit={d ? t.save : t.send} className="grid gap-6">
      <fieldset className="grid gap-4 sm:grid-cols-2"><legend className="mb-3 text-lg font-extrabold">{t.company}</legend>
        <TextField name="legalName" label={t.legalName} defaultValue={d?.legalName} autoComplete="organization" /><TextField name="nif" label={t.nif} hint={t.nifHint} defaultValue={d?.nif} autoComplete="off" />
        <TextField name="registry" label={t.registry} hint={t.registryHint} defaultValue={d?.registry} className="sm:col-span-2" />
        <TextField name="address" label={t.address} defaultValue={d?.address} autoComplete="street-address" className="sm:col-span-2" /><TextField name="postalCode" label={t.postal} defaultValue={d?.postalCode} inputMode="numeric" autoComplete="postal-code" /><TextField name="city" label={t.city} defaultValue={d?.city} autoComplete="address-level2" />
        <SelectField name="province" label={t.province} defaultValue={d?.province ?? u.province} empty="" options={PROVINCES.map(([s, n]) => [s, n] as const)} />
      </fieldset>
      <fieldset className="grid gap-4 sm:grid-cols-2"><legend className="mb-3 text-lg font-extrabold">{t.public}</legend>
        <TextField name="name" label={t.name} defaultValue={d?.name} /><TextField name="phone" type="tel" label={t.phone} defaultValue={d?.phone ?? u.phone} autoComplete="tel" /><TextField name="email" type="email" label={t.email} defaultValue={d?.email} autoComplete="email" /><TextField name="website" type="url" label={t.web} hint={t.webHint} defaultValue={d?.website} />
        <AreaField name="description" label={t.description} defaultValue={d?.description} maxLength={3000} className="sm:col-span-2" /><TextField name="hours" label={t.hours} hint={t.hoursHint} defaultValue={d?.hours} className="sm:col-span-2" />
        <div className="flex items-end gap-3 sm:col-span-2">{d?.logoKey && <DealerLogo logoKey={d.logoKey} name={d.name} />}<div className="flex-1"><FileField name="logo" label={t.logo} hint={t.logoHint} accept="image/jpeg,image/png,image/webp" maxBytes={1_500_000} tooBig={t.tooBig} /></div></div>
      </fieldset>
      {d ? d.status === "verified" && <p className="note">{t.reverify}</p> : <><CheckField name="cert" label={t.cert} /><p className="note">{t.convert}</p></>}
    </ActionForm>
  );
  if (!d) return <div className="grid max-w-3xl gap-5"><div><h1>{t.newTitle}</h1><p className="mt-2">{t.newText}</p></div><div className="panel">{form}</div></div>;

  const now = new Date(), plan = activePlan(d), lim = PLAN_LIMITS[plan], since = new Date(+now - 30 * 864e5).toISOString().slice(0, 10);
  const [[{ used }], stats, tops] = await Promise.all([
    db.select({ used: count() }).from(L).where(and(eq(L.sellerId, u.id), or(eq(L.status, "pending"), and(eq(L.status, "active"), gt(L.expiresAt, now))))),
    db.select({ l: L, views: sql<number>`coalesce(sum(${S.views}),0)::int`, phones: sql<number>`coalesce(sum(${S.phoneViews}),0)::int`, chats: sql<number>`coalesce(sum(${S.chats}),0)::int` }).from(L).leftJoin(S, and(eq(S.listingId, L.id), gte(S.day, since))).where(and(eq(L.sellerId, u.id), inArray(L.status, ["active", "paused"]))).groupBy(L.id).orderBy(desc(sql`coalesce(sum(${S.views}),0)`), desc(L.id)).limit(150),
    includedTops(d),
  ]);
  const sum = (k: "views" | "phones" | "chats") => num(l, stats.reduce((a, s) => a + s[k], 0));
  const planName = PRODUCTS.find((p) => p.plan === plan)?.name[l];
  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-center gap-3"><h1 className="mr-auto">{d.name}</h1>{d.status === "verified" && <Link href={`/concesionario/${d.slug}`} className="btn btn-line">{t.view}</Link>}</div>
      <p className={`note ${d.status === "verified" ? "note-ok" : d.status === "pending" ? "note-obra" : "note-bad"}`}><strong>{t.status[d.status as "pending"]}.</strong> {t.statusText[d.status as "pending"]} {d.statusReason} {["rejected", "suspended"].includes(d.status) && <Link href="/cuenta/decisiones" className="underline">{t.seeDecision}</Link>}</p>

      <section className="grid gap-3"><h2>{t.stats}</h2>
        {stats.length ? <>
          <dl className="grid grid-cols-3 overflow-hidden rounded-box border border-line bg-paper">{([["views", t.views], ["phones", t.phones], ["chats", t.chats]] as const).map(([k, n]) => <div key={k} className="border-r border-line p-3 last:border-0"><dt className="text-sm text-mute">{n}</dt><dd className="text-2xl font-black">{sum(k)}</dd></div>)}</dl>
          {tops.total > 0 && <p>{t.tops(tops.left, tops.total)}</p>}
          <div className="overflow-x-auto rounded-box border border-line bg-paper"><table className="table"><thead><tr><th scope="col">{t.vehicle}</th><th scope="col" className="!text-right">{t.views}</th><th scope="col" className="!text-right">{t.phones}</th><th scope="col" className="!text-right">{t.chats}</th><th scope="col">{t.promo}</th></tr></thead><tbody>
            {stats.map((s) => { const live = s.l.status === "active" && !!s.l.expiresAt && s.l.expiresAt > now; return (
              <tr key={s.l.id}><td className="min-w-48">{listingTitle(s.l)}</td><td className="text-right">{num(l, s.views)}</td><td className="text-right">{num(l, s.phones)}</td><td className="text-right">{num(l, s.chats)}</td>
                <td className="min-w-44">{s.l.topUntil && s.l.topUntil > now ? t.topUntil(day(l, s.l.topUntil)) : live && tops.left > 0 ? <ActionForm action={spendIncludedTop} submit={t.useTop} tone="btn-line" className="grid gap-1"><input type="hidden" name="listing" value={s.l.id} /></ActionForm> : live ? <Link href={`/cuenta/promocionar?anuncio=${s.l.id}`} className="underline">{pay[l].promoTitle}</Link> : ""}</td></tr>); })}
          </tbody></table></div></> : <p className="text-mute">{t.noStats}</p>}
      </section>

      <section className="grid gap-3 scroll-mt-4" id="plan"><h2>{t.plan}</h2>
        <p>{planName ? `${t.planNow(planName)}. ${t.planUntil(day(l, d.planUntil!))}` : t.planFree} {t.used(used, lim.ads)}.</p>
        {d.status === "verified" ? <><p className="text-mute">{t.planExtend} <Link href="/profesionales" className="underline">{dealerDict[l].pro.plans}</Link></p>{paymentProvider() === "demo" && <p className="note note-obra">{pay[l].demoNote}</p>}<PayForm disabled={!paymentProvider()} consumer={false} selected={`plan-${sp.plan ?? plan}`} options={PRODUCTS.filter((p) => p.kind === "dealer").map((p) => ({ id: p.id, name: p.name[l], text: p.text[l], days: p.days, price: eurCents(l, p.cents), priceNote: pay[l].plusVat(eurCents(l, netOf(p.cents)), eurCents(l, vatOf(p.cents))) }))} /></> : <p className="text-mute">{t.planPending}</p>}
      </section>

      <section className="panel grid gap-3"><h2>{t.csvTitle}</h2>{lim.csv ? <><p>{t.csvText}</p><ImportForm /></> : <p>{t.csvNo}</p>}</section>
      <details className="panel" open={d.status === "rejected"}><summary className="text-xl font-extrabold">{t.data}</summary><div className="mt-5">{form}</div></details>
    </div>
  );
}
