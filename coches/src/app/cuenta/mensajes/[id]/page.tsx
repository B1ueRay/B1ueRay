import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { ChevronLeft } from "lucide-react";
import { ReplyForm, ReviewForm } from "@/components/chat/review-form";
import { Thread } from "@/components/chat/thread";
import { db, schema } from "@/db";
import { chat } from "@/i18n/chat";
import { Link } from "@/i18n/client";
import { getLocale } from "@/i18n/server";
import { getConversation, thread, twoWay } from "@/lib/chat-core";
import { day, eur, listingPath, listingTitle } from "@/lib/format";
import { getListing, isLive } from "@/lib/listings";
import { media } from "@/lib/media";
import { dayInSpain, REVIEW_DAYS } from "@/lib/review-rules";
import { requireUser } from "@/lib/session";

export async function generateMetadata(): Promise<Metadata> { return { title: chat[await getLocale()].title }; }
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const u = await requireUser(), l = await getLocale(), t = chat[l], c = await getConversation(u.id, Number((await params).id));
  if (!c) notFound();
  const buyer = c.buyerId === u.id, other = buyer ? c.sellerId : c.buyerId, R = schema.sellerReviews;
  const [car, data, person, dealer, review, both] = await Promise.all([
    getListing(c.listingId), thread(u.id, c.id), db.query.user.findFirst({ where: eq(schema.user.id, other), columns: { name: true } }),
    buyer ? db.query.dealers.findFirst({ where: eq(schema.dealers.ownerId, other), columns: { name: true } }) : undefined, db.query.sellerReviews.findFirst({ where: eq(R.conversationId, c.id) }), twoWay(c.id),
  ]);
  if (!car) notFound();
  const live = isLive(car), title = listingTitle(car);
  return (
    <div className="grid gap-4">
      <Link href="/cuenta/mensajes" className="inline-flex min-h-11 items-center gap-1 justify-self-start font-bold text-via"><ChevronLeft size={20} aria-hidden />{t.back}</Link>
      <section className="overflow-hidden rounded-box border border-line bg-paper">
        <header className="flex items-center gap-3 border-b border-line p-3 sm:px-4">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {car.photos[0] && <img src={media(car.photos[0].key)} alt="" className="h-14 w-18 flex-none rounded object-cover" />}
          <div className="min-w-0 flex-1"><h1 className="truncate text-xl">{dealer?.name || person?.name || t.user}</h1><p className="truncate">{live ? <Link href={listingPath(car)} className="text-via underline underline-offset-3">{title}</Link> : title}, {eur(l, car.price)}</p></div>
        </header>
        {!live && <p className="note note-obra">{t.notLive}</p>}
        <Thread id={c.id} buyer={buyer} live={live} price={eur(l, car.price)} initial={data.messages} blocked={c.blockedBy === u.id ? "me" : c.blockedBy ? "other" : null} />
      </section>
      {review ? (
        <section className="panel grid gap-3">
          <h2>{buyer ? t.review.mine : t.review.theirs}</h2>
          {review.hiddenAt && <p className="note note-obra">{t.review.hidden}</p>}
          <p className="font-bold">{t.review.stars(review.rating)} <span className="font-normal text-mute">{day(l, review.createdAt)}</span></p><p className="whitespace-pre-line [overflow-wrap:anywhere]">{review.body}</p>
          {review.reply ? <div className="note"><p className="font-bold">{t.review.replied}</p><p className="whitespace-pre-line [overflow-wrap:anywhere]">{review.reply}</p></div> : !buyer && !review.hiddenAt && <ReplyForm id={review.id} />}
          <Link href={`/denunciar?tipo=review&id=${review.id}`} className="justify-self-start py-1 text-sm text-mute underline">{t.review.report}</Link>
        </section>
      ) : buyer && both && <ReviewForm id={c.id} min={dayInSpain(REVIEW_DAYS)} max={dayInSpain()} />}
    </div>
  );
}
