import type { Metadata } from "next";
import { count, desc, eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { setRole, unblockUser } from "@/actions/admin";
import { Dl, RestrictForm } from "@/components/admin/parts";
import { ActionForm, SelectField } from "@/components/pay/form";
import { provinceName } from "@/data/provinces";
import { db, schema } from "@/db";
import { adminDict } from "@/i18n/admin";
import { Link } from "@/i18n/client";
import { label, labels } from "@/i18n/labels";
import { reportsDict } from "@/i18n/reports";
import { getLocale } from "@/i18n/server";
import { day, listingTitle } from "@/lib/format";
import { myDealer, requireStaff } from "@/lib/session";
export const metadata: Metadata = { title: "Admin" };
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const me = await requireStaff(), u = await db.query.user.findFirst({ where: eq(schema.user.id, (await params).id.slice(0, 80)) });
  if (!u) notFound();
  const l = await getLocale(), t = adminDict[l], r = reportsDict[l], L = schema.listings, R = schema.decisions, O = schema.orders;
  const [ads, decisions, [{ n }], dealer] = await Promise.all([db.select().from(L).where(eq(L.sellerId, u.id)).orderBy(desc(L.id)).limit(50), db.select().from(R).where(eq(R.userId, u.id)).orderBy(desc(R.id)).limit(20), db.select({ n: count() }).from(O).where(eq(O.userId, u.id)), myDealer(u.id)]);
  const mayBlock = u.id !== me.id && (u.role === "user" || me.role === "admin");
  return (
    <div className="grid gap-6"><div className="flex flex-wrap items-center gap-3"><h1>{u.name}</h1>{u.role !== "user" && <span className="tag tag-via">{t.us.roles[u.role as "admin"]}</span>}{u.blockedAt && <span className="tag tag-bad">{t.us.blocked}</span>}</div>
      <section className="panel"><Dl rows={[[t.ls.email, u.email], [t.us.verified, u.emailVerified ? t.yes : t.no], [t.created, day(l, u.createdAt)], [t.ls.phone, u.phone ?? t.none], [t.us.province, u.province ? provinceName(u.province) : t.none], [t.us.orders, me.role === "admin" ? <Link key="o" href={`/admin/pedidos?q=${encodeURIComponent(u.email)}`} className="underline">{n}</Link> : String(n)], ...(dealer ? [[labels[l].seller.profesional, <Link key="d" href={`/admin/concesionarios?q=${encodeURIComponent(dealer.nif)}`} className="underline">{dealer.name}</Link>] as [string, React.ReactNode]] : [])]} />{u.blockedReason && <p className="note note-bad mt-4">{u.blockedReason}</p>}</section>
      {ads.length > 0 && <section><h2 className="mb-2 text-lg">{t.us.listings}</h2><ul className="overflow-hidden rounded-box border border-line bg-paper">{ads.map((a) => <li key={a.id} className="border-b border-line last:border-0"><Link href={`/admin/anuncios/${a.id}`} className="flex min-h-11 items-center justify-between gap-3 px-4 py-2 hover:bg-via-soft"><span className="truncate">{listingTitle(a) || `#${a.id}`}</span><span className="tag">{label(labels[l].status, a.status)}</span></Link></li>)}</ul></section>}
      {decisions.length > 0 && <section><h2 className="mb-2 text-lg">{t.ls.history}</h2><ul className="grid gap-2">{decisions.map((d) => <li key={d.id} className="note">{day(l, d.createdAt)}: <strong>{label(r.target, d.targetType)}, {label(r.action, d.action).toLowerCase()}</strong>. {label(r.grounds, d.ground)}. {d.facts}</li>)}</ul></section>}
      {me.role === "admin" && me.id !== u.id && !u.blockedAt && <section className="panel"><ActionForm action={setRole} submit={t.us.save} tone="btn-line"><input type="hidden" name="id" value={u.id} /><SelectField name="role" label={t.us.role} defaultValue={u.role} options={(["user", "moderator", "admin"] as const).map((k) => [k, t.us.roles[k]] as const)} className="max-w-xs" /></ActionForm></section>}
      {u.blockedAt ? <ActionForm action={unblockUser} submit={t.us.unblock} tone="btn-line"><input type="hidden" name="id" value={u.id} /></ActionForm> : mayBlock && <section className="panel grid gap-3"><p>{t.us.blockText}</p><RestrictForm type="user" id={u.id} label={t.us.block} locale={l} /></section>}
    </div>
  );
}
