import { Link } from "@/i18n/client";
import { pay } from "@/i18n/pay";
import { label } from "@/i18n/labels";
import type { Locale } from "@/i18n";
import type { Listing } from "@/db/schema";
import { day, eurCents, listingTitle } from "@/lib/format";
import { withdrawal, type Order } from "@/lib/payments";
import { findProduct } from "@/lib/products";
export const orderStatus = (o: Order) => (o.status === "paid" && o.refundCents != null ? "refunding" : o.status);
export function OrderCard({ o, listing, locale: l }: { o: Order; listing: Listing | null; locale: Locale }) {
  const t = pay[l], p = findProduct(o.product), s = orderStatus(o), w = withdrawal(o, listing), free = o.provider === "plan";
  return (
    <li className="panel grid gap-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-lg">{p?.name[l] ?? o.product}{listing && <span className="font-normal text-mute">, {listingTitle(listing)}</span>}</h2>
        <span className={`tag ${s === "paid" ? "tag-ok" : s === "failed" ? "tag-bad" : ""}`}>{free ? t.included : label(t.status, s)}</span>
      </div>
      <p className="text-mute">{t.order(o.id)}, {day(l, o.paidAt ?? o.createdAt)}. {!free && <><strong className="text-ink">{eurCents(l, o.amountCents)}</strong> ({t.vatPart(eurCents(l, o.vatCents))})</>}</p>
      {o.refundCents != null && <p>{t.refundOf(eurCents(l, o.refundCents))}</p>}
      {o.provider === "demo" && <p className="hint">{t.demoNote}</p>}
      {w.state === "ok" && <div className="flex flex-wrap items-center gap-x-4 gap-y-2"><Link href={`/desistir/confirmar?pedido=${o.id}`} className="btn btn-line">{t.withdrawBtn}</Link><span className="hint">{t.withdrawUntil(day(l, w.deadline!))}</span></div>}
      {w.state === "expired" && <p className="hint">{t.withdrawGone(day(l, w.deadline!))}</p>}
      {w.state === "used" && <p className="hint">{t.withdrawUsed}</p>}
    </li>
  );
}
