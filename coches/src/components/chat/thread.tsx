"use client";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { SendHorizontal, TriangleAlert } from "lucide-react";
import { blockConversation, makeOffer, respondOffer, sendMessage } from "@/actions/chat";
import { chat } from "@/i18n/chat";
import { Link, useLocale } from "@/i18n/client";
import { common } from "@/i18n/common";
import type { ChatMessage } from "@/lib/chat-core";
import { dateTime, eur } from "@/lib/format";
import { scamRisks } from "@/lib/scam";

type Blocked = "me" | "other" | null;
const POLL = 5000;
export function Thread({ id, buyer, live, price, initial, blocked: b0 }: { id: number; buyer: boolean; live: boolean; price: string; initial: ChatMessage[]; blocked: Blocked }) {
  const l = useLocale(), t = chat[l], c = common[l], r = useRouter();
  const [list, setList] = useState(initial), [blocked, setBlocked] = useState(b0), [err, setErr] = useState(""), [off, setOff] = useState(false), [offer, setOffer] = useState(false), [pending, start] = useTransition();
  const [text, setText] = useState(""), box = useRef<HTMLDivElement>(null), last = useRef(initial.at(-1)?.id ?? 0), stick = useRef(true), ask = useRef<HTMLDialogElement>(null);
  const merge = useCallback((more: ChatMessage[]) => { if (more.length) { last.current = Math.max(last.current, ...more.map((m) => m.id)); setList((x) => [...x, ...more.filter((m) => !x.some((y) => y.id === m.id))].sort((a, b) => a.id - b.id)); } }, []);

  // Polls only while the tab is visible; each round starts after the previous one ends
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined, stop = false, busy = false;
    const tick = async () => {
      clearTimeout(timer);
      if (stop || busy || document.hidden) return;
      busy = true;
      try {
        const res = await fetch(`/api/conversations/${id}?after=${last.current}`, { cache: "no-store" });
        if (res.status === 401 || res.status === 404) { stop = true; r.refresh(); return; }
        if (!res.ok) throw new Error();
        const d: { messages: ChatMessage[]; offers: { id: number; status: string }[]; blocked: Blocked; read: boolean } = await res.json();
        if (stop) return;
        merge(d.messages); setBlocked(d.blocked); setOff(false);
        setList((x) => (d.offers.some((o) => x.some((m) => m.id === o.id && m.status !== o.status)) ? x.map((m) => { const o = d.offers.find((k) => k.id === m.id); return o ? { ...m, status: o.status } : m; }) : x));
        if (d.read) r.refresh(); // unread counters in the header and menu
      } catch { if (!stop) setOff(true); } finally { busy = false; if (!stop && !document.hidden) timer = setTimeout(tick, POLL); }
    };
    void tick();
    document.addEventListener("visibilitychange", tick);
    return () => { stop = true; clearTimeout(timer); document.removeEventListener("visibilitychange", tick); };
  }, [id, merge, r]);
  useEffect(() => { const e = box.current; if (e && stick.current) e.scrollTop = e.scrollHeight; }, [list]);

  const post = (go: () => ReturnType<typeof sendMessage>, done: () => void) => start(async () => { setErr(""); stick.current = true; try { const x = await go(); if (x.ok) { done(); if (x.message) { const m = x.message; setList((v) => (m.kind === "offer" ? v.map((k) => (k.status === "open" ? { ...k, status: "replaced" } : k)) : v)); merge([m]); } } else setErr(x.error || c.error); } catch { setErr(c.error); } });
  const send = () => { const v = text.trim(); if (v && !pending) post(() => sendMessage(id, v), () => setText("")); };
  const answer = (mid: number, yes: boolean) => post(() => respondOffer(mid, yes), () => setList((x) => x.map((m) => (m.id === mid ? { ...m, status: yes ? "accepted" : "declined" } : m))));
  const block = (on: boolean) => start(async () => { ask.current?.close(); const x = await blockConversation(id, on); if (x?.ok) setBlocked(on ? "me" : null); else setErr(x?.error || c.error); });
  return (
    <>
      <p className="border-b border-line bg-field px-3 py-2 text-sm sm:px-4">{t.safe} <Link href="/compra-segura" className="font-bold text-via underline">{t.safeLink}</Link></p>
      <div ref={box} role="log" aria-label={t.log} tabIndex={0} className="flex h-[min(56dvh,560px)] flex-col gap-3 overflow-y-auto overscroll-contain p-3 sm:p-4" onScroll={(e) => { const x = e.currentTarget; stick.current = x.scrollHeight - x.scrollTop - x.clientHeight < 80; }}>
        <span className="mt-auto" />
        {list.map((m) => {
          const risks = m.mine || !m.body ? [] : scamRisks(m.body);
          return (
            <div key={m.id} className={`grid max-w-[86%] gap-1 sm:max-w-[72%] ${m.mine ? "justify-items-end self-end" : "justify-items-start self-start"}`}>
              <div className={`rounded-box px-3 pb-1.5 pt-2 ${m.mine ? "bg-via text-white" : "bg-field"}`}>
                {m.kind === "offer" && <p className="text-lg font-extrabold">{(m.mine ? t.offerMine : t.offerTheirs)(eur(l, m.amount ?? 0))}</p>}
                {m.body && <p className="whitespace-pre-line [overflow-wrap:anywhere]">{m.body}</p>}
                {m.kind === "offer" && m.status && <p className="text-sm">{t.offerStatus[m.status as keyof typeof t.offerStatus]}</p>}
              </div>
              {m.kind === "offer" && !buyer && m.status === "open" && !blocked && <div className="flex gap-2"><button type="button" className="btn btn-main" disabled={pending} onClick={() => answer(m.id, true)}>{t.accept}</button><button type="button" className="btn btn-line" disabled={pending} onClick={() => answer(m.id, false)}>{t.decline}</button></div>}
              {m.kind === "offer" && m.status === "accepted" && <p className="hint">{t.offerNote} <Link href="/herramientas/contrato" className="underline">{t.contract}</Link></p>}
              {risks.length > 0 && <div className="note note-obra flex gap-2 text-sm"><TriangleAlert size={18} aria-hidden className="mt-0.5 flex-none" /><div className="grid gap-1.5">{risks.map((k) => <p key={k}>{t.risk[k]}</p>)}</div></div>}
              <p className="flex items-center gap-3 text-sm text-mute"><time dateTime={m.at} suppressHydrationWarning>{dateTime(l, m.at)}</time>{!m.mine && <Link href={`/denunciar?tipo=message&id=${m.id}`} prefetch={false} className="py-1 underline underline-offset-3" aria-label={t.report}>{t.reportShort}</Link>}</p>
            </div>
          );
        })}
      </div>
      <div className="grid gap-2 border-t border-line p-3 sm:p-4">
        <div role="status">{off && <p className="hint">{t.offline}</p>}</div>{err && <p className="err" role="alert">{err}</p>}
        {blocked ? <p className="note">{blocked === "me" ? t.blockedMe : t.blockedOther}</p> : <>
          <form className="flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); send(); }}>
            <label htmlFor="msg" className="sr-only">{t.write}</label>
            <textarea id="msg" rows={2} maxLength={2000} className="input resize-none" placeholder={t.write} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && matchMedia("(pointer: fine)").matches) { e.preventDefault(); send(); } }} />
            <button className="btn btn-main min-h-14 flex-none" disabled={pending || !text.trim()} aria-label={t.send}><SendHorizontal size={22} aria-hidden /></button>
          </form>
          {offer && <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); const n = Number(String(new FormData(e.currentTarget).get("amount")).replace(/[^\d]/g, "")); post(() => makeOffer(id, n), () => setOffer(false)); }}>
            <div className="field w-40"><label htmlFor="amount">{t.offerLabel}</label><input id="amount" name="amount" inputMode="numeric" required autoFocus autoComplete="off" className="input" aria-describedby="amount-hint" /></div><button className="btn btn-main" disabled={pending}>{t.offerSend}</button><button type="button" className="btn btn-text" onClick={() => setOffer(false)}>{c.cancel}</button><p className="hint w-full" id="amount-hint">{t.asking(price)}</p>
          </form>}
        </>}
        <div className="flex flex-wrap items-center gap-x-4">
          {buyer && live && !blocked && !offer && <button type="button" className="btn btn-line" onClick={() => setOffer(true)}>{t.makeOffer}</button>}
          {blocked !== "other" && <button type="button" className="btn btn-text ml-auto !text-mute" disabled={pending} onClick={() => (blocked ? block(false) : ask.current?.showModal())}>{blocked ? t.unblock : t.block}</button>}
        </div>
      </div>
      <dialog ref={ask} className="m-auto w-[min(440px,92vw)] rounded-box p-5 backdrop:bg-ink/50" aria-label={t.block}><p className="mb-4">{t.blockAsk}</p><div className="flex gap-2"><button type="button" className="btn btn-bad" onClick={() => block(true)}>{t.block}</button><button type="button" className="btn btn-text" onClick={() => ask.current?.close()}>{c.cancel}</button></div></dialog>
    </>
  );
}
