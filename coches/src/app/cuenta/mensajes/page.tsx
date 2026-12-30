import type { Metadata } from "next";
import { pageOf } from "@/components/account/pager";
import { Empty } from "@/components/ui";
import { chat } from "@/i18n/chat";
import { Link } from "@/i18n/client";
import { getLocale } from "@/i18n/server";
import { inbox } from "@/lib/chat-core";
import { dateTime, eur, listingTitle } from "@/lib/format";
import { media } from "@/lib/media";
import { requireUser } from "@/lib/session";

export async function generateMetadata(): Promise<Metadata> { return { title: chat[await getLocale()].title }; }
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const u = await requireUser(), l = await getLocale(), t = chat[l], page = pageOf((await searchParams).pagina), { items, more } = await inbox(u.id, page);
  return (
    <div className="grid gap-5"><h1>{t.title}</h1>
      {!items.length && page === 1 ? <Empty title={t.empty} text={t.emptyText}><Link href="/coches" className="btn btn-main">{t.find}</Link></Empty> : <ul className="overflow-hidden rounded-box border border-line bg-paper">
        {items.map((c) => (
          <li key={c.id} className="border-b border-line last:border-0"><Link href={`/cuenta/mensajes/${c.id}`} prefetch={false} className={`flex gap-3 p-3 hover:bg-field sm:gap-4 sm:p-4 ${c.unread ? "bg-via-soft" : ""}`}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {c.photo ? <img src={media(c.photo)} alt="" loading="lazy" className="h-14 w-18 flex-none rounded object-cover sm:h-16 sm:w-22" /> : <span className="h-14 w-18 flex-none rounded bg-field sm:h-16 sm:w-22" />}
            <span className="grid min-w-0 flex-1 gap-0.5">
              <span className="flex items-baseline justify-between gap-2"><strong className="truncate">{c.name || t.user}</strong>{c.last && <time dateTime={c.last.at} className="flex-none text-sm text-mute">{dateTime(l, c.last.at)}</time>}</span>
              <span className="truncate text-sm">{c.buyer ? t.buying : t.selling}: {listingTitle(c.listing)}</span>
              <span className={`flex items-center gap-2 text-[.95rem] ${c.unread ? "font-bold" : "text-mute"}`}><span className="truncate">{c.last?.mine && `${t.you} `}{c.last?.kind === "offer" ? t.offerLine(eur(l, c.last.amount ?? 0)) : c.last?.body}</span>{c.unread && <span className="ml-auto h-2.5 w-2.5 flex-none rounded-full bg-via"><span className="sr-only">{t.unread}</span></span>}</span>
            </span>
          </Link></li>
        ))}
      </ul>}
      {(more || page > 1) && <nav className="flex gap-3" aria-label={t.title}>{page > 1 && <Link className="btn btn-line" href={`/cuenta/mensajes?pagina=${page - 1}`}>{t.newer}</Link>}{more && <Link className="btn btn-line" href={`/cuenta/mensajes?pagina=${page + 1}`}>{t.more}</Link>}</nav>}
    </div>
  );
}
