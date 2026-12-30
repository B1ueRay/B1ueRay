import type { Metadata } from "next";
import { and, asc, count, desc, eq, ilike, inArray, or } from "drizzle-orm";
import { verifyDealer } from "@/actions/admin";
import { Pager, pageOf } from "@/components/admin/pager";
import { Dl, RestrictForm, SearchBox, Tabs } from "@/components/admin/parts";
import { DealerLogo } from "@/components/dealer/logo";
import { ActionForm } from "@/components/pay/form";
import { Empty } from "@/components/ui";
import { provinceName } from "@/data/provinces";
import { db, schema } from "@/db";
import { adminDict } from "@/i18n/admin";
import { dealerDict } from "@/i18n/dealer";
import { Link } from "@/i18n/client";
import { getLocale } from "@/i18n/server";
import { day } from "@/lib/format";
import { isValidNif } from "@/lib/moderation";
import { activePlan, PRODUCTS } from "@/lib/products";
import { requireStaff } from "@/lib/session";
export const metadata: Metadata = { title: "Admin" };
const STATUS = ["pending", "verified", "rejected", "suspended"] as const;
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireStaff();
  const l = await getLocale(), t = adminDict[l], a = dealerDict[l].acc, sp = await searchParams, D = schema.dealers, size = 15, q = (sp.q ?? "").trim().slice(0, 80), like = `%${q.replace(/[\\%_]/g, "\\$&")}%`;
  const st = sp.estado === "all" || (STATUS as readonly string[]).includes(sp.estado!) ? sp.estado! : q ? "all" : "pending";
  const w = and(st === "all" ? undefined : eq(D.status, st), q ? or(ilike(D.name, like), ilike(D.legalName, like), ilike(D.nif, like)) : undefined);
  const [rows, [{ n }]] = await Promise.all([db.select().from(D).where(w).orderBy(st === "pending" ? asc(D.id) : desc(D.id)).limit(size).offset((pageOf(sp) - 1) * size), db.select({ n: count() }).from(D).where(w)]);
  const same = rows.length ? await db.select({ id: D.id, nif: D.nif }).from(D).where(inArray(D.nif, rows.map((r) => r.nif))) : [];
  return (
    <div className="grid gap-5"><h1>{t.nav.dealers}</h1><p>{t.dl.checks}</p><SearchBox path="/admin/concesionarios" label={t.dl.search} sp={sp} locale={l} />
      <Tabs path="/admin/concesionarios" sp={sp} current={st} items={[...STATUS.map((s) => [s, a.status[s]] as const), ["all", t.all]]} />
      {!rows.length ? <Empty title={q ? t.empty : t.nothing} /> : <ul className="grid gap-4">{rows.map((d) => (
        <li key={d.id} className="panel grid gap-4">
          <div className="flex items-center gap-3"><DealerLogo logoKey={d.logoKey} name={d.name} className="h-12 w-12" /><h2 className="mr-auto text-lg">{d.name}</h2><span className="tag">{a.status[d.status as "pending"]}</span></div>
          {same.some((s) => s.nif === d.nif && s.id !== d.id) && <p className="note note-bad font-bold">{t.dl.dup}</p>}
          <Dl rows={[[a.legalName, d.legalName], ["NIF", <>{d.nif} {isValidNif(d.nif) && <span className="font-normal text-ok">({t.dl.nifOk})</span>}</>], [a.registry, d.registry ?? t.none], [a.address, `${d.address}, ${d.postalCode} ${d.city}, ${provinceName(d.province)}`], [a.phone, d.phone], [a.email, d.email], [a.web, d.website ? <a key="w" href={/^https:\/\//.test(d.website) ? d.website : undefined} rel="nofollow noopener noreferrer" target="_blank" className="underline">{d.website}</a> : t.none], [t.dl.cert, d.selfCertifiedAt ? day(l, d.selfCertifiedAt) : t.no], [t.dl.plan, PRODUCTS.find((p) => p.plan === activePlan(d))?.name[l] ?? "0 €"], [t.created, day(l, d.createdAt)]]} />
          {d.description && <p className="whitespace-pre-line">{d.description}</p>}{d.statusReason && <p className="note">{d.statusReason}</p>}
          <p><Link href={`/admin/usuarios/${d.ownerId}`} className="underline">{t.ls.seller}</Link></p>
          <div className="flex flex-wrap items-start gap-3">{d.status !== "verified" && <ActionForm action={verifyDealer} submit={t.dl.verify}><input type="hidden" name="id" value={d.id} /></ActionForm>}{(d.status === "pending" || d.status === "verified") && <RestrictForm type="dealer" id={d.id} label={d.status === "pending" ? t.dl.reject : t.dl.suspend} locale={l} />}</div>
        </li>))}</ul>}
      <Pager path="/admin/concesionarios" sp={{ ...sp, estado: st }} total={n} size={size} />
    </div>
  );
}
