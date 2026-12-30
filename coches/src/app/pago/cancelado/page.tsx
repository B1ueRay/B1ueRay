import type { Metadata } from "next";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { getLocale } from "@/i18n/server";
import { Link } from "@/i18n/client";
import { pay } from "@/i18n/pay";
import { findProduct } from "@/lib/products";
import { requireUser } from "@/lib/session";
export const metadata: Metadata = { robots: { index: false } };
export default async function Page({ searchParams }: { searchParams: Promise<{ pedido?: string }> }) {
  const u = await requireUser(), t = pay[await getLocale()], id = Number((await searchParams).pedido);
  const o = Number.isSafeInteger(id) && id > 0 && id < 2 ** 31 ? await db.query.orders.findFirst({ where: and(eq(schema.orders.id, id), eq(schema.orders.userId, u.id)) }) : null;
  const k = o && findProduct(o.product)?.kind;
  return (
    <div className="wrap max-w-xl py-8"><div className="panel grid justify-items-start gap-4">
      <h1>{t.cancelTitle}</h1><p>{t.cancelText}</p>
      <Link href={k === "ads" ? "/cuenta/publicidad" : k === "dealer" ? "/cuenta/concesionario" : `/cuenta/promocionar?anuncio=${o?.listingId ?? ""}`} className="btn btn-main">{t.retry}</Link>
    </div></div>
  );
}
