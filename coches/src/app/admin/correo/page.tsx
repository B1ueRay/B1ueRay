import type { Metadata } from "next";
import { and, count, desc, eq, ilike } from "drizzle-orm";
import { Pager, pageOf } from "@/components/admin/pager";
import { SearchBox, Tabs } from "@/components/admin/parts";
import { Empty } from "@/components/ui";
import { db, schema } from "@/db";
import { adminDict } from "@/i18n/admin";
import { label } from "@/i18n/labels";
import { getLocale } from "@/i18n/server";
import { dateTime } from "@/lib/format";
import { requireStaff } from "@/lib/session";
export const metadata: Metadata = { title: "Admin", referrer: "no-referrer" };
const STATUS = ["dev", "queued", "sent", "failed"] as const;
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireStaff("admin");
  const l = await getLocale(), t = adminDict[l], sp = await searchParams, X = schema.outbox, size = 25, st = (STATUS as readonly string[]).includes(sp.estado!) ? sp.estado! : "all", q = (sp.q ?? "").trim().slice(0, 80);
  const w = and(st === "all" ? undefined : eq(X.status, st), q ? ilike(X.to, `%${q.replace(/[\\%_]/g, "\\$&")}%`) : undefined);
  const [rows, [{ n }]] = await Promise.all([db.select().from(X).where(w).orderBy(desc(X.id)).limit(size).offset((pageOf(sp) - 1) * size), db.select({ n: count() }).from(X).where(w)]);
  return (
    <div className="grid gap-5"><div><h1>{t.nav.outbox}</h1><p className="mt-2 text-mute">{t.ob.intro}</p></div><SearchBox path="/admin/correo" label={t.ob.to} sp={sp} locale={l} /><Tabs path="/admin/correo" sp={sp} current={st} items={[["all", t.all], ...STATUS.map((s) => [s, t.ob.status[s]] as const)]} />
      {!rows.length ? <Empty title={t.empty} /> : <ul className="grid gap-2">{rows.map((m) => <li key={m.id}><details className="rounded-box border border-line bg-paper px-4 py-2"><summary className="py-1"><strong>{m.subject}</strong> <span className={`tag ${m.status === "failed" ? "tag-bad" : ""}`}>{label(t.ob.status, m.status)}</span><span className="block break-words text-sm text-mute">{m.to}, {dateTime(l, m.createdAt)}</span></summary>{m.error && <p className="err">{m.error}</p>}<p className="whitespace-pre-line break-words py-2">{m.text}</p></details></li>)}</ul>}
      <Pager path="/admin/correo" sp={sp} total={n} size={size} />
    </div>
  );
}
