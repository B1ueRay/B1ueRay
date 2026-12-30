import { Heart, MessageSquare, Plus, Search, User as UserIcon, House } from "lucide-react";
import { and, eq, gt, isNull, ne, or, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { common } from "@/i18n/common";
import { labels } from "@/i18n/labels";
import { Link } from "@/i18n/client";
import { getLocale } from "@/i18n/server";
import { CATEGORIES } from "@/data/catalog";
import { currentUser } from "@/lib/session";
import { BRAND } from "@/lib/brand";
import { Logo } from "./logo";
import { LanguageSwitcher, MobileMenu } from "./header-client";

export async function unreadCount(userId: string) {
  const c = schema.conversations, m = schema.messages;
  const [{ n }] = await db.select({ n: sql<number>`count(distinct ${c.id})::int` }).from(c).innerJoin(m, eq(m.conversationId, c.id)).where(and(
    ne(m.senderId, userId),
    or(and(eq(c.buyerId, userId), or(isNull(c.buyerReadAt), gt(m.createdAt, c.buyerReadAt))), and(eq(c.sellerId, userId), or(isNull(c.sellerReadAt), gt(m.createdAt, c.sellerReadAt)))),
  ));
  return n;
}
export async function Header() {
  const l = await getLocale(), t = common[l], u = await currentUser(), unread = u ? await unreadCount(u.id) : 0;
  const nav = [...CATEGORIES.map((c) => [`/${c}`, labels[l].category[c]] as const), ["/tasacion", t.nav.valuation] as const, ["/concesionarios", t.nav.dealers] as const, ["/guias", t.nav.guides] as const, ["/opiniones", t.nav.reviews] as const];
  const dot = unread > 0 && <span className="absolute -right-1 -top-1 grid h-5 min-w-5 place-items-center rounded-full bg-obra px-1 pt-0.5 text-xs font-extrabold text-ink">{unread}</span>;
  return (
    <header className="site border-b border-line bg-paper">
      <div className="wrap flex h-16 items-center gap-2 sm:gap-4">
        <Link href="/" aria-label={BRAND.name} className="mr-auto rounded"><Logo /></Link>
        <LanguageSwitcher />
        <Link href="/cuenta/favoritos" className="hidden h-11 w-11 place-items-center rounded hover:bg-field md:grid" aria-label={t.favorites}><Heart size={22} aria-hidden /></Link>
        <Link href="/cuenta/mensajes" className="relative hidden h-11 w-11 place-items-center rounded hover:bg-field md:grid" aria-label={unread ? `${t.messages} (${unread})` : t.messages}><span className="relative"><MessageSquare size={22} aria-hidden />{dot}</span></Link>
        <Link href={u ? "/cuenta" : "/entrar"} className="hidden min-h-11 items-center gap-2 rounded px-2 font-bold hover:bg-field md:flex"><UserIcon size={22} aria-hidden /><span className="max-w-32 truncate pt-0.5">{u ? u.name.split(" ")[0] : t.login}</span></Link>
        <Link href="/publicar" className="btn btn-obra hidden sm:inline-flex"><Plus size={20} aria-hidden />{t.publish}</Link>
        <MobileMenu items={[...nav, ["/herramientas", t.nav.tools] as const].map(([href, label]) => ({ href, label }))} label={t.menu} close={t.close} />
      </div>
      <nav className="wrap hidden gap-6 pb-2 lg:flex" aria-label={t.menu}>{nav.map(([h, n]) => <Link key={h} href={h} className="border-b-3 border-transparent py-1 font-semibold hover:border-via">{n}</Link>)}</nav>
    </header>
  );
}
/** App-style bottom bar on phones */
export async function TabBar() {
  const l = await getLocale(), t = common[l], u = await currentUser(), unread = u ? await unreadCount(u.id) : 0;
  const items = [["/", t.search === "Buscar" ? "Inicio" : l === "en" ? "Home" : "Главная", House], ["/coches", t.search, Search], ["/publicar", l === "es" ? "Vender" : l === "en" ? "Sell" : "Продать", Plus], ["/cuenta/mensajes", t.messages, MessageSquare], ["/cuenta", l === "es" ? "Cuenta" : l === "en" ? "Account" : "Кабинет", UserIcon]] as const;
  return (
    <nav className="tabbar fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-line bg-paper pb-[env(safe-area-inset-bottom)] md:hidden" aria-label={t.menu}>
      {items.map(([h, n, I]) => <Link key={h} href={h} className="grid min-h-14 place-items-center content-center gap-0.5 text-xs font-semibold"><span className={`relative ${h === "/publicar" ? "rounded-md bg-obra px-3 py-0.5" : ""}`}><I size={22} aria-hidden />{h === "/cuenta/mensajes" && unread > 0 && <span className="absolute -right-2 -top-1 h-3 w-3 rounded-full border-2 border-white bg-bad" />}</span><span className="max-w-full truncate px-1">{n}</span></Link>)}
    </nav>
  );
}
