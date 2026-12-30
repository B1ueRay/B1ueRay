import type { Metadata } from "next";
import { eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { Dl, ReasonFields } from "@/components/admin/parts";
import { ResolveForm } from "@/components/admin/resolve-form";
import { db, schema } from "@/db";
import { adminDict } from "@/i18n/admin";
import { Link } from "@/i18n/client";
import { label } from "@/i18n/labels";
import { reportsDict } from "@/i18n/reports";
import { getLocale } from "@/i18n/server";
import { dateTime } from "@/lib/format";
import { describeTarget } from "@/lib/moderation";
import { requireStaff } from "@/lib/session";
export const metadata: Metadata = { title: "Admin" };
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  await requireStaff();
  const raw = (await params).id, r = /^\d{1,9}$/.test(raw) ? await db.query.reports.findFirst({ where: eq(schema.reports.id, Number(raw)) }) : null;
  if (!r) notFound();
  const l = await getLocale(), t = adminDict[l], d = reportsDict[l], info = await describeTarget(r.targetType, r.targetId, r.reporterId);
  return (
    <div className="grid gap-5"><div><h1>{label(d.reasons, r.reason)}</h1><p className="mt-1 text-mute">#{r.id}, {dateTime(l, r.createdAt)}</p></div>
      <p className={`note ${r.reason === "child_abuse" ? "note-bad font-bold" : "note-obra"}`}>{r.reason === "child_abuse" ? t.rp.child : t.rp.danger}</p>
      <section className="panel grid gap-3"><h2 className="text-lg">{t.rp.said}</h2><p className="whitespace-pre-line break-words">{r.details}</p><Dl rows={[[t.rp.reporter, r.reporterId ? <Link key="u" href={`/admin/usuarios/${r.reporterId}`} className="underline">{r.reporterName}</Link> : (r.reporterName ?? t.rp.anon)], [t.ls.email, r.reporterEmail ?? t.none]]} /></section>
      <section className="panel grid gap-2"><h2 className="text-lg">{t.rp.target}: {label(d.target, r.targetType)}</h2>{info ? <><p className="font-bold">{info.adminHref || info.href ? <Link href={info.adminHref ?? info.href!} className="underline">{info.title}</Link> : info.title}</p>{info.text && <p className="whitespace-pre-line break-words">{info.text}</p>}{info.ownerId && <p>{t.by}: <Link href={`/admin/usuarios/${info.ownerId}`} className="underline">{info.ownerName}</Link></p>}</> : <p className="text-mute">{t.rp.gone}</p>}</section>
      {r.status === "open" ? <ResolveForm id={r.id} canAct={!!info}><ReasonFields locale={l} /></ResolveForm> : <p className="note"><strong>{r.status === "actioned" ? t.rp.act : t.rp.dismiss}.</strong> {r.resolution}</p>}
    </div>
  );
}
