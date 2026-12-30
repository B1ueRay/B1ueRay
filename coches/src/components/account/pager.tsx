import { Link } from "@/i18n/client";
import { account } from "@/i18n/account";
import { common } from "@/i18n/common";
import type { Locale } from "@/i18n";
export function Pager({ l, page, pages, href }: { l: Locale; page: number; pages: number; href: (n: number) => string }) {
  if (pages < 2) return null;
  return <nav className="mt-5 flex items-center gap-3" aria-label={account[l].page(page, pages)}>{page > 1 && <Link className="btn btn-line" href={href(page - 1)} rel="prev">{common[l].prev}</Link>}<span>{account[l].page(page, pages)}</span>{page < pages && <Link className="btn btn-line" href={href(page + 1)} rel="next">{common[l].next}</Link>}</nav>;
}
export const pageOf = (v: string | string[] | undefined) => { const n = Number(Array.isArray(v) ? v[0] : v); return Number.isInteger(n) && n > 0 && n < 10000 ? n : 1; };
