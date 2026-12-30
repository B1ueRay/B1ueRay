"use client";
import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { isLocale } from "@/i18n";
import { Link, useLocale } from "@/i18n/client";
import { adminDict } from "@/i18n/admin";
const ITEMS = [["home", "/admin"], ["listings", "/admin/anuncios"], ["dgt", "/admin/informes"], ["dealers", "/admin/concesionarios"], ["reports", "/admin/denuncias"], ["appeals", "/admin/reclamaciones"], ["reviews", "/admin/opiniones"], ["ads", "/admin/publicidad"], ["users", "/admin/usuarios"], ["articles", "/admin/articulos"], ["orders", "/admin/pedidos"], ["outbox", "/admin/correo"], ["log", "/admin/registro"]] as const;
const ADMIN_ONLY = ["orders", "outbox", "log"];
export function AdminNav({ admin, counts }: { admin: boolean; counts: Record<string, number> }) {
  const t = adminDict[useLocale()], raw = usePathname(), path = isLocale(raw.split("/")[1]) ? raw.slice(3) : raw, ref = useRef<HTMLElement>(null);
  useEffect(() => { const n = ref.current, a = n?.querySelector<HTMLElement>("[aria-current]"); if (n && a) n.scrollLeft = a.offsetLeft - 16; }, [path]);
  return (
    <nav ref={ref} aria-label={t.title} className="relative -mx-4 overflow-x-auto px-4 lg:mx-0 lg:px-0"><ul className="flex gap-1 lg:grid">
      {ITEMS.filter(([k]) => admin || !ADMIN_ONLY.includes(k)).map(([k, h]) => { const on = h === "/admin" ? path === h : path.startsWith(h); return (
        <li key={k}><Link href={h} aria-current={on ? "page" : undefined} className={`flex min-h-11 items-center gap-2 whitespace-nowrap rounded px-3 pt-0.5 ${on ? "bg-via font-bold text-white" : "font-semibold hover:bg-line/60"}`}>{t.nav[k]}{counts[k] > 0 && <span className={`ml-auto grid h-6 min-w-6 place-items-center rounded-full px-1.5 pt-0.5 text-xs font-extrabold ${on ? "bg-white text-via" : "bg-ink text-white"}`}>{counts[k]}</span>}</Link></li>); })}
    </ul></nav>
  );
}
