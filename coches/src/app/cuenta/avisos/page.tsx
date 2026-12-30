import type { Metadata } from "next";
import { count, desc, eq } from "drizzle-orm";
import { Bell, Car, CreditCard, MessageSquare, Search, Star, Tag, TrendingDown } from "lucide-react";
import { MarkAll, NoticeLink } from "@/components/account/controls";
import { pageOf, Pager } from "@/components/account/pager";
import { Empty } from "@/components/ui";
import { db, schema } from "@/db";
import { account } from "@/i18n/account";
import { getLocale } from "@/i18n/server";
import { dateTime } from "@/lib/format";
import { noticeText } from "@/lib/notice-text";
import { requireUser } from "@/lib/session";

export async function generateMetadata(): Promise<Metadata> { return { title: account[await getLocale()].alerts.title }; }
const icons = { message: MessageSquare, offer: Tag, price_drop: TrendingDown, search_match: Search, listing_status: Car, review: Star, payment: CreditCard, system: Bell } as Record<string, typeof Bell>;
const SIZE = 30;
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const u = await requireUser(), l = await getLocale(), t = account[l].alerts, page = pageOf((await searchParams).pagina), N = schema.notifications;
  const [rows, [{ n }]] = await Promise.all([db.select().from(N).where(eq(N.userId, u.id)).orderBy(desc(N.createdAt), desc(N.id)).limit(SIZE).offset((page - 1) * SIZE), db.select({ n: count() }).from(N).where(eq(N.userId, u.id))]);
  return (
    <div className="grid gap-5"><div className="flex flex-wrap items-center justify-between gap-3"><h1>{t.title}</h1>{rows.some((r) => !r.readAt) && <MarkAll />}</div>
      {!n ? <Empty title={t.empty} text={t.emptyText} /> : <ul className="overflow-hidden rounded-box border border-line bg-paper">
        {rows.map((r) => { const I = icons[r.kind] ?? Bell, unread = !r.readAt; return (
          <li key={r.id} className="border-b border-line last:border-0"><NoticeLink id={r.id} href={r.href} unread={unread}>
            <I size={20} aria-hidden className={`mt-0.5 flex-none ${unread ? "text-via" : "text-mute"}`} />
            <span className="grid min-w-0 flex-1"><span className={unread ? "font-bold" : ""}>{noticeText(l, r.kind, r.data)}</span><time dateTime={r.createdAt.toISOString()} className="text-sm text-mute">{dateTime(l, r.createdAt)}</time></span>
            {unread && <span className="mt-2 h-2.5 w-2.5 flex-none rounded-full bg-via"><span className="sr-only">{t.unread}</span></span>}
          </NoticeLink></li>); })}
      </ul>}
      <Pager l={l} page={page} pages={Math.ceil(n / SIZE)} href={(p) => `/cuenta/avisos?pagina=${p}`} />
    </div>
  );
}
