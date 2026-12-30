"use client";
import { useState, useTransition } from "react";
import { removeFavorite, markNotifications } from "@/actions/account";
import { deleteSearch, setSearchAlerts } from "@/actions/searches";
import { account } from "@/i18n/account";
import { Link, useLocale } from "@/i18n/client";
import { common } from "@/i18n/common";

export function RemoveFavorite({ id, title }: { id: number; title: string }) {
  const t = account[useLocale()].favorites, [p, start] = useTransition();
  return <button type="button" className="btn btn-text" disabled={p} aria-label={`${t.remove}: ${title}`} onClick={() => start(async () => { await removeFavorite(id); })}>{t.remove}</button>;
}
export function SearchControls({ id, alerts, name }: { id: number; alerts: boolean; name: string }) {
  const l = useLocale(), t = account[l].searches, [on, setOn] = useState(alerts), [msg, setMsg] = useState(""), [p, start] = useTransition();
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
      <label className="check min-h-11 items-center"><input type="checkbox" checked={on} disabled={p} onChange={(e) => { const v = e.target.checked; setOn(v); start(async () => { const r = await setSearchAlerts(id, v); if (!r?.ok) setOn(!v); setMsg(r?.ok ? t.saved : common[l].error); }); }} /><span className="pt-0.5">{t.alerts}</span></label>
      <button type="button" className="btn btn-text !text-bad" disabled={p} aria-label={`${t.delete}: ${name}`} onClick={() => start(async () => { await deleteSearch(id); })}>{t.delete}</button>
      <span role="status" className="hint">{msg}</span>
    </div>
  );
}
export function MarkAll() {
  const t = account[useLocale()].alerts, [p, start] = useTransition();
  return <button type="button" className="btn btn-line" disabled={p} onClick={() => start(async () => { await markNotifications(); })}>{t.all}</button>;
}
/** Opening a notice marks it as read. */
export function NoticeLink({ id, href, unread, children }: { id: number; href: string | null; unread: boolean; children: React.ReactNode }) {
  const [, start] = useTransition(), read = () => { if (unread) start(async () => { await markNotifications([id]); }); }, cls = "flex min-h-14 w-full items-start gap-3 p-3 text-left hover:bg-field sm:px-4";
  return href ? <Link href={href} className={cls} onClick={read} prefetch={false}>{children}</Link> : unread ? <button type="button" className={cls} onClick={read}>{children}</button> : <div className={cls}>{children}</div>;
}
