"use client";
import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { Bell, Building2, Car, ChevronDown, Gavel, Heart, LogOut, Megaphone, MessageSquare, Receipt, Search, UserRound } from "lucide-react";
import { logout } from "@/actions/account";
import { isLocale } from "@/i18n";
import { account } from "@/i18n/account";
import { Link, useLocale } from "@/i18n/client";

export function AccountNav({ unread, alerts }: { unread: number; alerts: number }) {
  const l = useLocale(), t = account[l], raw = usePathname(), box = useRef<HTMLDetailsElement>(null);
  const path = isLocale(raw.split("/")[1]) ? raw.slice(3) : raw;
  const items = [
    ["/cuenta", t.nav.ads, Car, 0], ["/cuenta/mensajes", t.nav.messages, MessageSquare, unread], ["/cuenta/favoritos", t.nav.favorites, Heart, 0], ["/cuenta/busquedas", t.nav.searches, Search, 0], ["/cuenta/avisos", t.nav.alerts, Bell, alerts],
    ["/cuenta/compras", t.nav.orders, Receipt, 0], ["/cuenta/concesionario", t.nav.dealer, Building2, 0], ["/cuenta/publicidad", t.nav.campaigns, Megaphone, 0], ["/cuenta/decisiones", t.nav.decisions, Gavel, 0], ["/cuenta/perfil", t.nav.profile, UserRound, 0],
  ] as const;
  const on = (h: string) => (h === "/cuenta" ? path === h || path.startsWith("/cuenta/promocionar") : path === h || path.startsWith(`${h}/`));
  const now = items.find((i) => on(i[0])) ?? items[0], Now = now[2], total = unread + alerts;
  useEffect(() => { if (box.current) box.current.open = false; }, [path]);
  const count = (n: number) => n > 0 && <span className="grid h-6 min-w-6 place-items-center rounded-full bg-via px-1.5 pt-0.5 text-xs font-extrabold text-white">{n}</span>;
  const list = (
    <ul className="grid">
      {items.map(([h, n, I, c]) => <li key={h}><Link href={h} aria-current={on(h) ? "page" : undefined} className={`flex min-h-11 items-center gap-3 rounded px-3 ${on(h) ? "bg-via-soft font-bold text-via-dark" : "hover:bg-field"}`}><I size={20} aria-hidden className="flex-none" /><span className="mr-auto pt-0.5">{n}</span>{count(c)}</Link></li>)}
      <li className="mt-1 border-t border-line pt-1"><form action={logout}><button className="flex min-h-11 w-full items-center gap-3 rounded px-3 text-left hover:bg-field"><LogOut size={20} aria-hidden /><span className="pt-0.5">{t.logout}</span></button></form></li>
    </ul>
  );
  return (
    <nav aria-label={t.nav.label} className="no-print">
      <details ref={box} className="group rounded-box border border-line bg-paper lg:hidden">
        <summary className="flex min-h-12 list-none items-center gap-3 px-3 font-bold [&::-webkit-details-marker]:hidden"><Now size={20} aria-hidden /><span className="mr-auto pt-0.5">{now[1]}</span>{count(total)}<ChevronDown size={20} aria-hidden className="group-open:rotate-180" /></summary>
        <div className="border-t border-line p-1">{list}</div>
      </details>
      <div className="hidden rounded-box border border-line bg-paper p-2 lg:block">{list}</div>
    </nav>
  );
}
