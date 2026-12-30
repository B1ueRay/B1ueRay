"use client";
import { useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { Scale } from "lucide-react";
import { Link, useLocale } from "@/i18n/client";
import { common } from "@/i18n/common";
/** Up to 4 ids in localStorage: a function the user asks for, so no consent is needed. */
const KEY = "compare", MAX = 4, subs = new Set<() => void>();
let raw = "";
const read = () => { try { return localStorage.getItem(KEY) || ""; } catch { return raw; } };
const write = (ids: number[]) => { raw = ids.join(","); try { localStorage.setItem(KEY, raw); } catch {} subs.forEach((f) => f()); };
const sub = (f: () => void) => { subs.add(f); window.addEventListener("storage", f); return () => { subs.delete(f); window.removeEventListener("storage", f); }; };
export function useCompare() {
  const s = useSyncExternalStore(sub, read, () => "");
  const ids = s.split(",").map(Number).filter((n) => n > 0);
  return { ids, full: ids.length >= MAX, toggle: (id: number) => write(ids.includes(id) ? ids.filter((x) => x !== id) : ids.length < MAX ? [...ids, id] : ids), clear: () => write([]) };
}
export function CompareButton({ id }: { id: number }) {
  const { ids, toggle, full } = useCompare(), t = common[useLocale()], on = ids.includes(id);
  return <button type="button" aria-pressed={on} disabled={!on && full} onClick={() => toggle(id)} className={`inline-flex min-h-11 items-center gap-1.5 rounded px-2 text-sm font-bold hover:bg-field disabled:opacity-40 ${on ? "text-via" : ""}`}><Scale size={18} aria-hidden />{on ? t.comparing : t.compare}</button>;
}
export function CompareBar() {
  const { ids, clear } = useCompare(), t = common[useLocale()], here = usePathname().endsWith("/comparar");
  if (!ids.length || here) return null;
  return (
    <div className="no-print fixed bottom-16 right-4 z-40 flex items-center gap-1 rounded-box border-2 border-white bg-via p-1 pl-3 text-white md:bottom-4">
      <Link href={`/comparar?ids=${ids.join(",")}`} className="flex min-h-11 items-center gap-2 font-bold"><Scale size={20} aria-hidden />{t.compare} ({ids.length})</Link>
      <button onClick={clear} className="grid h-11 w-11 place-items-center rounded hover:bg-via-dark" aria-label={t.delete}>×</button>
    </div>
  );
}
