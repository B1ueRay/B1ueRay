"use client";
import { useEffect, useRef } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { Menu, X } from "lucide-react";
import { LOCALES, LOCALE_NAMES, isLocale, localePath, type Locale } from "@/i18n";
import { common } from "@/i18n/common";
import { Link, useLocale } from "@/i18n/client";

export function LanguageSwitcher() {
  const l = useLocale(), raw = usePathname(), sp = useSearchParams().toString();
  const seg = raw.split("/")[1];
  const path = isLocale(seg) ? raw.slice(3) || "/" : raw;
  return (
    <label className="relative">
      <span className="sr-only">{common[l].language}</span>
      <select className="h-11 rounded bg-transparent px-1 pt-1 font-bold hover:bg-field" value={l} onChange={(e) => { window.location.assign(localePath(e.target.value as Locale, path) + (sp ? `?${sp}` : "")); }}>
        {LOCALES.map((x) => <option key={x} value={x} lang={x} title={LOCALE_NAMES[x]}>{x.toUpperCase()}</option>)}
      </select>
    </label>
  );
}
export function MobileMenu({ items, label, close }: { items: { href: string; label: string }[]; label: string; close: string }) {
  const d = useRef<HTMLDialogElement>(null), path = usePathname();
  useEffect(() => { d.current?.close(); }, [path]);
  return (
    <>
      <button className="grid h-11 w-11 place-items-center rounded hover:bg-field lg:hidden" aria-label={label} onClick={() => d.current?.showModal()}><Menu aria-hidden /></button>
      <dialog ref={d} className="ml-auto mr-0 h-dvh max-h-none w-[min(340px,88vw)] max-w-none bg-paper p-5 backdrop:bg-ink/50" onClick={(e) => { if (e.target === d.current) d.current?.close(); }}>
        <button className="ml-auto grid h-11 w-11 place-items-center rounded hover:bg-field" aria-label={close} onClick={() => d.current?.close()}><X aria-hidden /></button>
        <nav className="mt-2 grid">{items.map((i) => <Link key={i.href} href={i.href} className="border-b border-line py-3 text-lg font-bold" onClick={() => d.current?.close()}>{i.label}</Link>)}</nav>
      </dialog>
    </>
  );
}
