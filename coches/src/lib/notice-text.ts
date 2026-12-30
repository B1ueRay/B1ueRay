import type { Locale } from "@/i18n";
import { account } from "@/i18n/account";
import { labels } from "@/i18n/labels";
import { eur, eurCents } from "./format";
/** Text is built when shown, so it follows the current language. Data keys are documented next to each notify() call. */
export function noticeText(l: Locale, kind: string, d: Record<string, string | number>) {
  const t = account[l].alerts, c = String(d.title ?? d.name ?? ""), st = labels[l].status as Record<string, string>, a = Number(d.amount);
  switch (kind) {
    case "message": return t.message(c);
    case "offer": return (d.answer === "accepted" ? t.accepted : d.answer === "declined" ? t.declined : t.offer)(c, eur(l, a));
    case "price_drop": return t.drop(c, eur(l, Number(d.from)), eur(l, Number(d.to)));
    case "search_match": return t.match(c);
    case "listing_status": return d.status === "expiring" ? t.expiring(c) : st[d.status] ? t.status(c, st[d.status].toLowerCase()) : t.statusPlain(c);
    case "review": return d.reply ? t.reply : t.review(Number(d.rating));
    case "payment": return (d.status === "refunded" || d.status === "withdrawn" ? t.refund : t.payment)(c, eurCents(l, a));
    default: return c || String(d.text ?? "") || t.system;
  }
}
