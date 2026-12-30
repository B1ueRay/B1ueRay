import type { Metadata } from "next";
import { and, count, eq, gt, isNotNull, sql } from "drizzle-orm";
import { pending } from "@/components/admin/data";
import { db, schema } from "@/db";
import { adminDict } from "@/i18n/admin";
import { Link } from "@/i18n/client";
import { getLocale } from "@/i18n/server";
import { eurCents, num } from "@/lib/format";
import { requireStaff } from "@/lib/session";
export const metadata: Metadata = { title: "Admin" };
const HREF = { listings: "/admin/anuncios", dgt: "/admin/informes", dealers: "/admin/concesionarios", reports: "/admin/denuncias", appeals: "/admin/reclamaciones", reviews: "/admin/opiniones", ads: "/admin/publicidad", refunds: "/admin/pedidos?estado=refunding" } as const;
export default async function Page() {
  const u = await requireStaff(), l = await getLocale(), t = adminDict[l], { listings: L, user: U, orders: O, outbox: X } = schema, month = new Date(Date.now() - 30 * 864e5);
  const [p, [a], [us], [nu], [rev], [ml]] = await Promise.all([
    pending(), db.select({ n: count() }).from(L).where(and(eq(L.status, "active"), gt(L.expiresAt, new Date()))), db.select({ n: count() }).from(U), db.select({ n: count() }).from(U).where(gt(U.createdAt, month)),
    db.select({ n: sql<number>`coalesce(sum(${O.amountCents} - coalesce(${O.refundCents},0)),0)::int` }).from(O).where(and(gt(O.paidAt, month), isNotNull(O.paidAt), eq(O.provider, "stripe"))), db.select({ n: count() }).from(X).where(eq(X.status, "failed")),
  ]);
  const keys = (Object.keys(HREF) as (keyof typeof HREF)[]).filter((k) => k !== "refunds" || u.role === "admin");
  const figs: [string, string][] = [[t.fig.active, num(l, a.n)], [t.fig.users, num(l, us.n)], [t.fig.newUsers, num(l, nu.n)], ...(u.role === "admin" ? [[t.fig.revenue, eurCents(l, rev.n)], [t.fig.mails, num(l, ml.n)]] as [string, string][] : [])];
  return (
    <div className="grid gap-8"><h1>{t.title}</h1>
      <section><h2 className="mb-3">{t.todo}</h2><ul className="grid overflow-hidden rounded-box border border-line bg-paper">{keys.map((k) => <li key={k} className="border-b border-line last:border-0"><Link href={HREF[k]} className="flex min-h-14 items-center gap-3 px-4 py-2 hover:bg-via-soft"><strong className={`w-10 shrink-0 text-2xl font-black ${p[k].n ? "" : "text-mute"}`}>{p[k].n}</strong><span className="font-bold">{t.count[k]}</span>{p[k].n > 0 && p[k].t && <span className="ml-auto text-right text-sm text-mute max-sm:max-w-24">{t.oldest(Math.max(0, Math.floor((Date.now() - +new Date(p[k].t!)) / 36e5)))}</span>}</Link></li>)}</ul></section>
      <section><h2 className="mb-3">{t.figures}</h2><dl className="grid grid-cols-2 gap-x-6 gap-y-4 md:grid-cols-3">{figs.map(([k, v]) => <div key={k}><dt className="text-mute">{k}</dt><dd className="text-2xl font-black">{v}</dd></div>)}</dl></section>
    </div>
  );
}
