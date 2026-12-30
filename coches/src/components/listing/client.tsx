"use client";
import { useEffect, useRef, useState, useTransition } from "react";
import { usePathname, useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, Phone, Share2, X } from "lucide-react";
import { countView, revealPhone } from "@/actions/listing-public";
import { startConversation } from "@/actions/chat";
import { isLocale, localePath } from "@/i18n";
import { Link, useLocale } from "@/i18n/client";
import { listing } from "@/i18n/listing";
import { common } from "@/i18n/common";
import { media } from "@/lib/media";

export function ViewCounter({ id }: { id: number }) {
  const done = useRef(false);
  useEffect(() => { if (!done.current) { done.current = true; void countView(id); } }, [id]);
  return null;
}
export function Gallery({ photos, title }: { photos: { key: string; width: number; height: number }[]; title: string }) {
  const [i, setI] = useState(0), l = useLocale(), t = listing[l], d = useRef<HTMLDialogElement>(null), strip = useRef<HTMLDivElement>(null), n = photos.length;
  if (!n) return <div className="grid aspect-[4/3] place-items-center rounded-box bg-line font-bold text-mute">{common[l].noPhoto}</div>;
  const go = (k: number) => { const j = (k + n) % n; setI(j); strip.current?.scrollTo({ left: strip.current.clientWidth * j }); };
  const nav = "absolute top-1/2 grid h-12 w-12 -translate-y-1/2 place-items-center rounded-full bg-white/90 text-ink hover:bg-white";
  const arrows = n > 1 && <><button type="button" className={`${nav} left-3`} aria-label={common[l].prev} onClick={() => go(i - 1)}><ChevronLeft aria-hidden /></button><button type="button" className={`${nav} right-3`} aria-label={common[l].next} onClick={() => go(i + 1)}><ChevronRight aria-hidden /></button></>;
  const keys = (e: React.KeyboardEvent) => { if (e.key === "ArrowLeft") go(i - 1); if (e.key === "ArrowRight") go(i + 1); };
  return (
    <div onKeyDown={keys}>
      <div className="relative overflow-hidden rounded-box bg-ink">
        <div ref={strip} className="flex snap-x snap-mandatory overflow-x-auto [scrollbar-width:none]" onScroll={(e) => { const el = e.currentTarget; const j = Math.round(el.scrollLeft / el.clientWidth); if (j !== i) setI(j); }}>
          {photos.map((p, k) => <button type="button" key={p.key} tabIndex={k === i ? 0 : -1} className="aspect-[4/3] w-full flex-none snap-center" onClick={() => d.current?.showModal()} aria-label={t.photoN(k + 1, n)}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={media(p.key, "l")} width={p.width} height={p.height} alt={`${title}, ${t.photoN(k + 1, n).toLowerCase()}`} loading={k ? "lazy" : "eager"} fetchPriority={k ? "auto" : "high"} className="h-full w-full object-contain" /></button>)}
        </div>
        {arrows}<span className="absolute bottom-3 right-3 rounded bg-ink/80 px-2 pt-0.5 text-sm font-bold text-white">{i + 1} / {n}</span>
      </div>
      {n > 1 && <ul className="mt-2 flex gap-2 overflow-x-auto p-1">{photos.map((p, k) => <li key={p.key} className="flex-none"><button type="button" onClick={() => go(k)} aria-label={t.photoN(k + 1, n)} aria-current={k === i} className={`block rounded border-3 ${k === i ? "border-via" : "border-transparent"}`}>{/* eslint-disable-next-line @next/next/no-img-element */}<img src={media(p.key)} alt="" loading="lazy" className="h-14 w-20 rounded-sm object-cover" /></button></li>)}</ul>}
      <dialog ref={d} className="m-0 h-dvh max-h-none w-screen max-w-none bg-black" aria-label={title}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={media(photos[i].key, "l")} alt={`${title}, ${t.photoN(i + 1, n).toLowerCase()}`} className="h-full w-full object-contain" />{arrows}
        <button type="button" className="absolute right-3 top-3 grid h-12 w-12 place-items-center rounded-full bg-white text-ink" aria-label={common[l].close} onClick={() => d.current?.close()}><X aria-hidden /></button>
      </dialog>
    </div>
  );
}
export function Contact({ id, hasPhone, loggedIn }: { id: number; hasPhone: boolean; loggedIn: boolean }) {
  const l = useLocale(), t = listing[l], c = common[l], [phone, setPhone] = useState(""), [err, setErr] = useState(""), [chat, setChat] = useState<number | string>(""), [pending, start] = useTransition(), r = useRouter(), p = usePathname();
  const login = () => { const seg = p.split("/")[1]; r.push(localePath(l, `/entrar?volver=${encodeURIComponent(isLocale(seg) ? p.slice(3) : p)}`)); };
  return (
    <div className="grid gap-3">
      {hasPhone && (phone ? <a href={`tel:${phone.replace(/\s/g, "")}`} className="btn btn-main text-lg"><Phone size={20} aria-hidden />{phone}</a>
        : <button type="button" className="btn btn-main" disabled={pending} onClick={() => start(async () => { const x = await revealPhone(id); if (x.phone) setPhone(x.phone); else setErr(x.error === "limit" ? c.tooMany : c.error); })}><Phone size={20} aria-hidden />{t.showPhone}</button>)}
      {chat ? <p className="note note-ok" role="status">{t.sent}. <Link href={`/cuenta/mensajes/${chat}`} className="font-bold underline">{t.openChat}</Link></p>
        : !loggedIn ? <button type="button" className="btn btn-line" onClick={login}>{t.write}</button>
        : <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); const fd = new FormData(e.currentTarget), o = Number(fd.get("offer")) || undefined; setErr(""); start(async () => { const x = await startConversation(id, String(fd.get("body")), o); if (x?.ok && x.data?.id) setChat(x.data.id); else setErr(x?.error || c.error); }); }}>
            <div className="field"><label htmlFor="c-body">{t.msg}</label><textarea id="c-body" name="body" required maxLength={2000} rows={3} className="input" defaultValue={t.msgDefault} /></div>
            <div className="field"><label htmlFor="c-offer">{t.offerLabel}</label><input id="c-offer" name="offer" type="number" min={1} max={5000000} inputMode="numeric" className="input" /></div>
            <button className="btn btn-line" disabled={pending}>{t.sendMsg}</button>
          </form>}
      {err && <p className="err" role="alert">{err}</p>}
      <p className="hint">{t.phoneNote}</p>
    </div>
  );
}
export function Share({ title }: { title: string }) {
  const t = listing[useLocale()], [ok, setOk] = useState(false);
  return <button type="button" className="btn btn-line" onClick={async () => { const url = location.href.split("?")[0]; try { if (navigator.share) await navigator.share({ title, url }); else { await navigator.clipboard.writeText(url); setOk(true); } } catch {} }}><Share2 size={19} aria-hidden /><span role="status">{ok ? t.copied : t.share}</span></button>;
}
