import type { Metadata } from "next";
import { and, count, desc, eq, ilike, or } from "drizzle-orm";
import { Pager, pageOf } from "@/components/admin/pager";
import { SearchBox } from "@/components/admin/parts";
import { Empty } from "@/components/ui";
import { db, schema } from "@/db";
import { adminDict } from "@/i18n/admin";
import { Link } from "@/i18n/client";
import { getLocale } from "@/i18n/server";
import { dateTime } from "@/lib/format";
import { requireStaff } from "@/lib/session";
export const metadata: Metadata = { title: "Admin" };
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireStaff("admin");
  const l = await getLocale(), t = adminDict[l], sp = await searchParams, G = schema.auditLog, U = schema.user, size = 50, q = (sp.q ?? "").trim().slice(0, 80), like = `%${q.replace(/[\\%_]/g, "\\$&")}%`;
  const w = and(q ? or(ilike(G.action, like), ilike(G.target, like), ilike(U.email, like)) : undefined);
  const [rows, [{ n }]] = await Promise.all([db.select({ g: G, name: U.name }).from(G).leftJoin(U, eq(U.id, G.actorId)).where(w).orderBy(desc(G.id)).limit(size).offset((pageOf(sp) - 1) * size), db.select({ n: count() }).from(G).leftJoin(U, eq(U.id, G.actorId)).where(w)]);
  return (
    <div className="grid gap-5"><h1>{t.nav.log}</h1><SearchBox path="/admin/registro" label={t.search} sp={sp} locale={l} />
      {!rows.length ? <Empty title={t.empty} /> : <div className="overflow-x-auto rounded-box border border-line bg-paper"><table className="table"><thead><tr><th scope="col">{t.lg.when}</th><th scope="col">{t.lg.who}</th><th scope="col">{t.lg.what}</th><th scope="col">{t.lg.on}</th><th scope="col">{t.lg.data}</th></tr></thead><tbody>{rows.map(({ g, name }) => <tr key={g.id}><td className="whitespace-nowrap">{dateTime(l, g.createdAt)}</td><td>{g.actorId ? <Link href={`/admin/usuarios/${g.actorId}`} className="underline">{name ?? g.actorId.slice(0, 8)}</Link> : t.system}</td><td>{g.action}</td><td className="break-all">{g.target}</td><td className="break-all text-sm">{Object.keys(g.data).length ? JSON.stringify(g.data) : ""}</td></tr>)}</tbody></table></div>}
      <Pager path="/admin/registro" sp={sp} total={n} size={size} />
    </div>
  );
}
