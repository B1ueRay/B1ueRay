import type { Metadata } from "next";
import { and, eq, isNull, sql } from "drizzle-orm";
import { AccountNav } from "@/components/account/nav";
import { unreadCount } from "@/components/header";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/session";
export const metadata: Metadata = { robots: { index: false, follow: false } };
/** Pages below call requireUser themselves too: a layout is not re-run on every navigation. */
export default async function Layout({ children }: { children: React.ReactNode }) {
  const u = await requireUser(), N = schema.notifications;
  const [unread, [{ n }]] = await Promise.all([unreadCount(u.id), db.select({ n: sql<number>`count(*)::int` }).from(N).where(and(eq(N.userId, u.id), isNull(N.readAt)))]);
  return <div className="wrap grid items-start gap-5 py-5 lg:grid-cols-[240px_minmax(0,1fr)] lg:gap-8 lg:py-8"><AccountNav unread={unread} alerts={n} /><div className="min-w-0">{children}</div></div>;
}
