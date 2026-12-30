import type { Metadata } from "next";
import { AdminNav } from "@/components/admin/nav";
import { pending } from "@/components/admin/data";
import { requireStaff } from "@/lib/session";
export const metadata: Metadata = { robots: { index: false, follow: false } };
/** Each page calls requireStaff itself: a layout is not re-run on every navigation. */
export default async function Layout({ children }: { children: React.ReactNode }) {
  const u = await requireStaff(), p = await pending();
  return <div className="wrap grid items-start gap-5 py-5 lg:grid-cols-[200px_minmax(0,1fr)] lg:gap-8 lg:py-8"><AdminNav admin={u.role === "admin"} counts={{ ...Object.fromEntries(Object.entries(p).map(([k, v]) => [k, v.n])), orders: p.refunds.n }} /><div className="min-w-0 *:grid-cols-[minmax(0,1fr)]">{children}</div></div>;
}
