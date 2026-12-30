import type { Metadata } from "next";
import { and, count, desc, eq, ilike, inArray, isNotNull, or } from "drizzle-orm";
import { Pager, pageOf } from "@/components/admin/pager";
import { SearchBox, Tabs } from "@/components/admin/parts";
import { Empty } from "@/components/ui";
import { db, schema } from "@/db";
import { adminDict } from "@/i18n/admin";
import { Link } from "@/i18n/client";
import { getLocale } from "@/i18n/server";
import { day } from "@/lib/format";
import { requireStaff } from "@/lib/session";
export const metadata: Metadata = { title: "Admin" };
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireStaff();
  const l = await getLocale(), t = adminDict[l], sp = await searchParams, U = schema.user, size = 30, q = (sp.q ?? "").trim().slice(0, 80), like = `%${q.replace(/[\\%_]/g, "\\$&")}%`, st = ["blocked", "staff"].includes(sp.estado!) ? sp.estado! : "all";
  const w = and(q ? or(ilike(U.name, like), ilike(U.email, like)) : undefined, st === "blocked" ? isNotNull(U.blockedAt) : st === "staff" ? inArray(U.role, ["moderator", "admin"]) : undefined);
  const [rows, [{ n }]] = await Promise.all([db.select().from(U).where(w).orderBy(desc(U.createdAt)).limit(size).offset((pageOf(sp) - 1) * size), db.select({ n: count() }).from(U).where(w)]);
  return (
    <div className="grid gap-5"><h1>{t.nav.users}</h1><SearchBox path="/admin/usuarios" label={t.us.search} sp={sp} locale={l} /><Tabs path="/admin/usuarios" sp={sp} current={st} items={[["all", t.all], ["blocked", t.us.blocked], ["staff", `${t.us.roles.moderator}, ${t.us.roles.admin.toLowerCase()}`]]} />
      {!rows.length ? <Empty title={t.empty} /> : <ul className="overflow-hidden rounded-box border border-line bg-paper">{rows.map((u) => <li key={u.id} className="border-b border-line last:border-0"><Link href={`/admin/usuarios/${u.id}`} className="flex min-h-14 flex-wrap items-center gap-x-4 px-4 py-2 hover:bg-via-soft"><span className="min-w-0 flex-1"><strong className="block truncate">{u.name}</strong><span className="block truncate text-mute">{u.email}</span></span>{u.role !== "user" && <span className="tag tag-via">{t.us.roles[u.role as "admin"]}</span>}{u.blockedAt && <span className="tag tag-bad">{t.us.blocked}</span>}<span className="text-sm text-mute">{day(l, u.createdAt)}</span></Link></li>)}</ul>}
      <Pager path="/admin/usuarios" sp={sp} total={n} size={size} />
    </div>
  );
}
