import { NextResponse, type NextRequest } from "next/server";
import { DEFAULT_LOCALE, isLocale } from "@/i18n";

export function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const seg = pathname.split("/")[1];
  // /es/… duplicates the root: send it to the canonical URL
  if (seg === DEFAULT_LOCALE) {
    const u = req.nextUrl.clone();
    u.pathname = pathname.slice(3) || "/";
    return NextResponse.redirect(u, 308);
  }
  const locale = isLocale(seg) ? seg : DEFAULT_LOCALE;
  const nonce = btoa(crypto.randomUUID());
  const dev = process.env.NODE_ENV === "development";
  const csp = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self'", "connect-src 'self'", "worker-src 'self'", "object-src 'none'",
    "frame-ancestors 'none'", "base-uri 'self'", "form-action 'self' https://checkout.stripe.com",
  ].join("; ");
  const h = new Headers(req.headers);
  const path = isLocale(seg) ? pathname.slice(seg.length + 1) || "/" : pathname;
  h.set("x-locale", locale);
  h.set("x-path", path);
  h.set("x-nonce", nonce);
  h.set("content-security-policy", csp);
  const url = req.nextUrl.clone();
  url.pathname = path;
  const res = isLocale(seg) ? NextResponse.rewrite(url, { request: { headers: h } }) : NextResponse.next({ request: { headers: h } });
  res.headers.set("content-security-policy", csp);
  return res;
}
export const config = { matcher: ["/((?!api/|_next/|media/|.*\\.(?:svg|png|ico|webmanifest|js|txt|xml)$).*)"] };
