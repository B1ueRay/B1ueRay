"use client";
import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { deleteListing, moveListing } from "@/actions/listings";
import type { Move } from "@/lib/listing-core";
import { account } from "@/i18n/account";
import { Link, useLocale } from "@/i18n/client";
import { common } from "@/i18n/common";

export function AdActions({ id, status, renewable, viewHref }: { id: number; status: string; renewable: boolean; viewHref: string }) {
  const l = useLocale(), t = account[l].ads, c = common[l], [pending, start] = useTransition(), [err, setErr] = useState(""), [ask, setAsk] = useState<"sold" | "delete" | null>(null), d = useRef<HTMLDialogElement>(null), r = useRouter();
  const run = (m: Move | "delete") => start(async () => { const x = m === "delete" ? await deleteListing(id) : await moveListing(id, m); d.current?.close(); setErr(x?.ok ? "" : [x?.error || c.error, ...Object.values(x?.fields ?? {})].join(" ")); r.refresh(); });
  const open = (a: "sold" | "delete") => { setAsk(a); d.current?.showModal(); };
  const b = (label: string, go: () => void, cls = "btn-line") => <button type="button" className={`btn ${cls}`} disabled={pending} onClick={go}>{label}</button>;
  const edit = <Link href={`/publicar/${id}`} className={`btn ${status === "draft" || status === "rejected" ? "btn-main" : "btn-line"}`}>{status === "draft" ? t.finish : t.edit}</Link>;
  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap gap-2">
        {status === "active" && <Link href={`/cuenta/promocionar?anuncio=${id}`} className="btn btn-obra">{t.promote}</Link>}
        {renewable && b(t.renew, () => run("renew"), status === "active" ? "btn-line" : "btn-main")}
        {status === "paused" && !renewable && b(t.resume, () => run("resume"), "btn-main")}
        {status !== "sold" && status !== "removed" && edit}
        {status === "active" && <Link href={viewHref} className="btn btn-line">{t.view}</Link>}
        {status === "active" && b(t.pause, () => run("pause"))}
        {status === "pending" && b(t.withdraw, () => run("withdraw"))}
        {["active", "paused", "expired"].includes(status) && b(t.sold, () => open("sold"))}
        {status !== "removed" && <button type="button" className="btn btn-text !text-bad" disabled={pending} onClick={() => open("delete")}>{t.delete}</button>}
      </div>
      {err && <p className="err" role="alert">{err}</p>}
      <dialog ref={d} className="m-auto w-[min(440px,92vw)] rounded-box p-5 backdrop:bg-ink/50" aria-label={ask === "sold" ? t.sold : t.delete}>
        <p className="mb-4">{ask === "sold" ? t.askSold : t.askDelete}</p>
        <div className="flex flex-wrap gap-2">{ask && b(ask === "sold" ? t.sold : t.delete, () => run(ask), ask === "sold" ? "btn-main" : "btn-bad")}<button type="button" className="btn btn-text" onClick={() => d.current?.close()}>{c.cancel}</button></div>
      </dialog>
    </div>
  );
}
