import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Editor } from "@/components/publish/editor";
import { db } from "@/db";
import { Link } from "@/i18n/client";
import { publish } from "@/i18n/publish";
import { getLocale } from "@/i18n/server";
import { mine, photosOf } from "@/lib/listing-core";
import { listingPath } from "@/lib/format";
import { effectiveStatus } from "@/lib/listing-rules";
import { myDealer, requireUser } from "@/lib/session";

export async function generateMetadata(): Promise<Metadata> { return { title: publish[await getLocale()].editTitle, robots: { index: false } }; }
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const u = await requireUser(), t = publish[await getLocale()], raw = (await params).id, id = /^\d{1,9}$/.test(raw) ? Number(raw) : 0;
  const l = await db.query.listings.findFirst({ where: mine(u.id, id) });
  if (!l || l.status === "sold" || l.status === "removed") notFound();
  const [photos, dealer] = await Promise.all([photosOf(id), myDealer(u.id)]), st = effectiveStatus(l);
  const note = { active: t.liveNote, pending: t.pendingNote, paused: t.pausedNote, expired: t.pausedNote, rejected: t.rejectedNote }[st];
  return (
    <div className="wrap grid gap-5 py-5 md:py-8">
      <div className="flex flex-wrap items-center justify-between gap-3"><h1>{st === "draft" ? t.title : t.editTitle}</h1>{st === "active" && <Link href={listingPath(l)} className="btn btn-line">{t.preview}</Link>}</div>
      {note && <div className={`note ${st === "rejected" ? "note-bad" : ""}`}><p>{note}</p>{st === "rejected" && <>{l.statusReason && <p className="mt-1"><strong>{t.reason}:</strong> {l.statusReason}</p>}<Link href="/cuenta/decisiones" className="inline-block py-1 font-bold underline">{t.decision}</Link></>}</div>}
      {/* A new key restarts the form when the ad moves between autosave (draft) and explicit save (published) */}
      <Editor key={st === "draft" || st === "rejected" ? "draft" : "live"} listing={l} photos={photos} dealer={!!dealer} status={st} />
    </div>
  );
}
