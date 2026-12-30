"use client";
import { useRef, useState, useTransition } from "react";
import { BellPlus, Check } from "lucide-react";
import { useRouter } from "next/navigation";
import { saveSearch } from "@/actions/searches";
import { useLocale } from "@/i18n/client";
import { localePath } from "@/i18n";
import { browse } from "@/i18n/browse";
import { common } from "@/i18n/common";
export function SaveSearch({ path, name, loggedIn }: { path: string; name: string; loggedIn: boolean }) {
  const l = useLocale(), t = browse[l], c = common[l], d = useRef<HTMLDialogElement>(null), [done, setDone] = useState(""), [err, setErr] = useState(""), [pending, start] = useTransition(), r = useRouter();
  if (done === path) return <p className="inline-flex min-h-11 items-center gap-2 font-bold text-ok" role="status"><Check size={19} aria-hidden />{t.searchSaved}</p>;
  return <>
    <button type="button" className="btn btn-line" onClick={() => loggedIn ? d.current?.showModal() : r.push(localePath(l, `/entrar?volver=${encodeURIComponent(path)}`))}><BellPlus size={19} aria-hidden />{t.saveSearch}</button>
    <dialog ref={d} className="m-auto w-[min(440px,92vw)] rounded-box p-5 backdrop:bg-ink/50" aria-label={t.saveSearch}>
      <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); const fd = new FormData(e.currentTarget); start(async () => { const res = await saveSearch(path, String(fd.get("name")), fd.get("alerts") === "on"); if (res?.ok) { d.current?.close(); setDone(path); } else setErr(res?.error || c.error); }); }}>
        <h2>{t.saveSearch}</h2>
        <div className="field"><label htmlFor="ss-name">{t.nameIt}</label><input id="ss-name" name="name" required maxLength={80} defaultValue={name} className="input" /></div>
        <label className="check"><input type="checkbox" name="alerts" /><span className="pt-0.5">{t.alertOn}</span></label>
        {err && <p className="err" role="alert">{err}</p>}
        <div className="flex gap-2"><button className="btn btn-main" disabled={pending}>{c.save}</button><button type="button" className="btn btn-text" onClick={() => d.current?.close()}>{c.cancel}</button></div>
      </form>
    </dialog></>;
}
