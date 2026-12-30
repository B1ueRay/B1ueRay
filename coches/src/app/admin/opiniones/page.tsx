import type { Metadata } from "next";
import { asc, count, desc, eq } from "drizzle-orm";
import { approveReview } from "@/actions/admin";
import { Pager, pageOf } from "@/components/admin/pager";
import { RestrictForm, Tabs } from "@/components/admin/parts";
import { ActionForm } from "@/components/pay/form";
import { Empty } from "@/components/ui";
import { makeName } from "@/data/catalog";
import { db, schema } from "@/db";
import { adminDict } from "@/i18n/admin";
import { Link } from "@/i18n/client";
import { labels } from "@/i18n/labels";
import { getLocale } from "@/i18n/server";
import { dateTime } from "@/lib/format";
import { requireStaff } from "@/lib/session";
export const metadata: Metadata = { title: "Admin" };
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireStaff();
  const l = await getLocale(), t = adminDict[l], s = labels[l].status, sp = await searchParams, M = schema.modelReviews, U = schema.user, size = 15, st = ["active", "rejected"].includes(sp.estado!) ? sp.estado! : "pending";
  const [rows, [{ n }]] = await Promise.all([db.select({ m: M, name: U.name }).from(M).innerJoin(U, eq(U.id, M.authorId)).where(eq(M.status, st)).orderBy(st === "pending" ? asc(M.id) : desc(M.id)).limit(size).offset((pageOf(sp) - 1) * size), db.select({ n: count() }).from(M).where(eq(M.status, st))]);
  return (
    <div className="grid gap-5"><h1>{t.nav.reviews}</h1><Tabs path="/admin/opiniones" sp={sp} current={st} items={[["pending", s.pending], ["active", s.active], ["rejected", s.rejected]]} />
      {!rows.length ? <Empty title={t.nothing} /> : <ul className="grid gap-4">{rows.map(({ m, name }) => (
        <li key={m.id} className="panel grid gap-3"><div><h2 className="text-lg">{m.title}</h2><p className="text-mute">{makeName(m.make)} {m.model}, {m.year}. {m.rating}/5. <Link href={`/admin/usuarios/${m.authorId}`} className="underline">{name}</Link>, {dateTime(l, m.createdAt)}</p></div>
          <p><strong>{t.rv.pros}:</strong> {m.pros}</p><p><strong>{t.rv.cons}:</strong> {m.cons}</p>{m.body && <p className="whitespace-pre-line">{m.body}</p>}
          {st !== "rejected" && <div className="flex flex-wrap items-start gap-3">{st === "pending" && <ActionForm action={approveReview} submit={t.rv.approve}><input type="hidden" name="id" value={m.id} /></ActionForm>}<RestrictForm type="model_review" id={m.id} label={st === "pending" ? t.rv.reject : t.ls.remove} locale={l} /></div>}
        </li>))}</ul>}
      <Pager path="/admin/opiniones" sp={sp} total={n} size={size} />
    </div>
  );
}
