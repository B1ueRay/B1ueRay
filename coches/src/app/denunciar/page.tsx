import type { Metadata } from "next";
import { Link } from "@/i18n/client";
import { label } from "@/i18n/labels";
import { reportsDict, TARGETS } from "@/i18n/reports";
import { alternates, getLocale } from "@/i18n/server";
import { ReportForm } from "@/components/pay/report-form";
import { describeTarget } from "@/lib/moderation";
import { currentUser } from "@/lib/session";
export async function generateMetadata(): Promise<Metadata> { const t = reportsDict[await getLocale()]; return { title: t.title, description: t.intro, alternates: await alternates("/denunciar") }; }
export default async function Page({ searchParams }: { searchParams: Promise<{ tipo?: string; id?: string }> }) {
  const l = await getLocale(), t = reportsDict[l], sp = await searchParams, u = await currentUser();
  const type = typeof sp.tipo === "string" && ([...TARGETS, "dealer"] as string[]).includes(sp.tipo) ? sp.tipo : undefined, id = typeof sp.id === "string" ? sp.id.slice(0, 80) : undefined;
  const info = type && id ? await describeTarget(type, id, u?.id) : null;
  return (
    <div className="wrap max-w-2xl py-8">
      <h1>{t.title}</h1><p className="mt-3">{t.intro}</p><p className="mt-2 font-bold">{t.urgent}</p>
      {type && id && !info && <p className="note note-bad mt-5">{type === "message" && !u ? <>{t.msgLogin} <Link className="underline" href={`/entrar?volver=${encodeURIComponent(`/denunciar?tipo=message&id=${id}`)}`}>{t.what}</Link></> : t.notFound}</p>}
      <div className="panel mt-5 grid gap-5">
        {info && <div className="note"><p className="text-sm font-bold">{t.what}</p><p>{label(t.target, type)}: {info.href ? <Link href={info.href} className="underline">{info.title}</Link> : info.title}</p></div>}
        <ReportForm type={info ? type : undefined} id={info ? id : undefined} signedIn={!!u} />
      </div>
    </div>
  );
}
