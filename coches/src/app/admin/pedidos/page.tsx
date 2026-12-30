import type { Metadata } from "next";
import { and, count, desc, eq, isNotNull, ne } from "drizzle-orm";
import { refund, retryRefund } from "@/actions/admin";
import { Pager, pageOf } from "@/components/admin/pager";
import { SearchBox, Tabs } from "@/components/admin/parts";
import { ActionForm, TextField } from "@/components/pay/form";
import { orderStatus } from "@/components/pay/order-card";
import { Empty } from "@/components/ui";
import { db, schema } from "@/db";
import { adminDict } from "@/i18n/admin";
import { pay } from "@/i18n/pay";
import { Link } from "@/i18n/client";
import { label } from "@/i18n/labels";
import { getLocale } from "@/i18n/server";
import { dateTime, eurCents } from "@/lib/format";
import { findProduct } from "@/lib/products";
import { requireStaff } from "@/lib/session";
export const metadata: Metadata = { title: "Admin" };
const STATUS = ["paid", "refunding", "refunded", "pending", "failed"] as const;
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireStaff("admin");
  const l = await getLocale(), t = adminDict[l], ps = pay[l].status as Record<string, string>, sp = await searchParams, O = schema.orders, U = schema.user, size = 25, q = (sp.q ?? "").trim().toLowerCase().slice(0, 200), st = (STATUS as readonly string[]).includes(sp.estado!) ? sp.estado! : "all";
  const w = and(ne(O.provider, "plan"), st === "all" ? undefined : st === "refunding" ? and(eq(O.status, "paid"), isNotNull(O.refundCents)) : eq(O.status, st), q ? (/^\d{1,9}$/.test(q) ? eq(O.id, Number(q)) : eq(U.email, q)) : undefined);
  const [rows, [{ n }]] = await Promise.all([db.select({ o: O, email: U.email }).from(O).leftJoin(U, eq(U.id, O.userId)).where(w).orderBy(desc(O.id)).limit(size).offset((pageOf(sp) - 1) * size), db.select({ n: count() }).from(O).leftJoin(U, eq(U.id, O.userId)).where(w)]);
  return (
    <div className="grid gap-5"><h1>{t.nav.orders}</h1><SearchBox path="/admin/pedidos" label={t.or.search} sp={sp} locale={l} /><Tabs path="/admin/pedidos" sp={sp} current={st} items={[["all", t.all], ...STATUS.map((s) => [s, ps[s]] as const)]} />
      {!rows.length ? <Empty title={t.empty} /> : <ul className="grid gap-3">{rows.map(({ o, email }) => { const p = findProduct(o.product), s = orderStatus(o), lost = (p?.kind === "listing" && !o.listingId) || (p?.kind === "dealer" && !o.dealerId); return (
        <li key={o.id} className="panel grid gap-2"><div className="flex flex-wrap items-baseline justify-between gap-2"><h2 className="text-lg">#{o.id}, {p?.name[l] ?? o.product}</h2><span className={`tag ${s === "paid" ? "tag-ok" : s === "failed" || s === "refunding" ? "tag-bad" : ""}`}>{label(ps, s)}</span></div>
          <p><strong>{eurCents(l, o.amountCents)}</strong> ({o.provider}). {o.userId ? <Link href={`/admin/usuarios/${o.userId}`} className="underline">{email}</Link> : t.none}. {dateTime(l, o.paidAt ?? o.createdAt)}</p>
          {o.withdrawnAt && <p>{t.or.withdrawn}: {dateTime(l, o.withdrawnAt)}</p>}{o.refundCents != null && <p>{pay[l].refundOf(eurCents(l, o.refundCents))}</p>}{lost && s === "paid" && <p className="note note-obra">{t.or.orphan}</p>}
          {s === "refunding" && <ActionForm action={retryRefund} submit={t.or.retry} tone="btn-line" done={t.or.settled}><input type="hidden" name="id" value={o.id} /></ActionForm>}
          {s === "paid" && o.amountCents > 0 && <details><summary className="py-2 font-bold text-bad">{t.or.refund}</summary><ActionForm action={refund} submit={`${t.or.refund} (${eurCents(l, o.amountCents)})`} tone="btn-bad" confirm={t.or.refundText} done={t.or.settled} className="mt-2 grid gap-3"><p>{t.or.refundText}</p><input type="hidden" name="id" value={o.id} /><TextField name="reason" label={t.or.reason} maxLength={500} /></ActionForm></details>}
        </li>); })}</ul>}
      <Pager path="/admin/pedidos" sp={sp} total={n} size={size} />
    </div>
  );
}
