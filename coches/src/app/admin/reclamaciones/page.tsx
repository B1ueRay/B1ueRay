import type { Metadata } from "next";
import { asc, count, desc, eq, inArray } from "drizzle-orm";
import { resolveAppeal } from "@/actions/admin";
import { Pager, pageOf } from "@/components/admin/pager";
import { Dl, Tabs } from "@/components/admin/parts";
import { ActionForm, AreaField } from "@/components/pay/form";
import { Empty } from "@/components/ui";
import { db, schema } from "@/db";
import { adminDict } from "@/i18n/admin";
import { Link } from "@/i18n/client";
import { label } from "@/i18n/labels";
import { reportsDict } from "@/i18n/reports";
import { getLocale } from "@/i18n/server";
import { dateTime } from "@/lib/format";
import { describeTarget, otherReviewerNeeded } from "@/lib/moderation";
import { requireStaff } from "@/lib/session";
export const metadata: Metadata = { title: "Admin" };
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const me = await requireStaff(), l = await getLocale(), t = adminDict[l], d = reportsDict[l], sp = await searchParams, R = schema.decisions, U = schema.user, size = 10, done = sp.estado === "done";
  const w = done ? inArray(R.appealStatus, ["upheld", "reversed"]) : eq(R.appealStatus, "open");
  const [rows, [{ n }]] = await Promise.all([db.select({ r: R, name: U.name, blocked: U.blockedAt }).from(R).leftJoin(U, eq(U.id, R.userId)).where(w).orderBy(done ? desc(R.appealAt) : asc(R.appealAt)).limit(size).offset((pageOf(sp) - 1) * size), db.select({ n: count() }).from(R).where(w)]);
  const items = await Promise.all(rows.map(async (x) => ({ ...x, info: await describeTarget(x.r.targetType, x.r.targetId, x.r.userId), other: await otherReviewerNeeded(me, x.r) })));
  return (
    <div className="grid gap-5"><h1>{t.nav.appeals}</h1><Tabs path="/admin/reclamaciones" sp={sp} current={done ? "done" : "open"} items={[["open", t.rp.openTab], ["done", t.rp.past]]} />
      {!items.length ? <Empty title={t.nothing} /> : <ul className="grid gap-4">{items.map(({ r, name, blocked, info, other }) => (
        <li key={r.id} className="panel grid gap-4"><h2 className="text-lg">{label(d.target, r.targetType)}: {info?.adminHref ? <Link href={info.adminHref} className="underline">{info.title}</Link> : (info?.title ?? t.rp.gone)}</h2>
          <Dl rows={[[t.ap.original, label(d.action, r.action)], [d.ground, label(d.grounds, r.ground)], [d.when, dateTime(l, r.createdAt)], [t.by, name ?? t.none]]} /><p><strong>{d.facts}:</strong> {r.facts}</p>{blocked && <p className="hint">{t.ap.late}</p>}
          <div className="note"><p className="font-bold">{t.ap.text}</p><p className="whitespace-pre-line break-words">{r.appeal}</p></div>
          {done ? <p><strong>{label(d.appealState, r.appealStatus)}.</strong> {r.appealResponse}</p> : other ? <p className="note note-obra">{t.dec.other}</p> : <ActionForm action={resolveAppeal} submit={t.ap.uphold} tone="btn-line" footer={<button className="btn btn-main" name="outcome" value="reverse">{t.ap.reverse}</button>}><input type="hidden" name="id" value={r.id} /><AreaField name="answer" label={t.ap.answer} maxLength={3000} rows={3} /></ActionForm>}
        </li>))}</ul>}
      <Pager path="/admin/reclamaciones" sp={sp} total={n} size={size} />
    </div>
  );
}
