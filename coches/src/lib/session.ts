import "server-only";
import { cache } from "react";
import { headers } from "next/headers";
import { redirect, notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import type { User } from "@/db/schema";
import { auth } from "./auth";
import { lp } from "@/i18n/server";

/** Fresh user row (role and block status are never trusted from the cookie). */
export const currentUser = cache(async (): Promise<User | null> => {
  const s = await auth.api.getSession({ headers: await headers() });
  if (!s) return null;
  const u = await db.query.user.findFirst({ where: eq(schema.user.id, s.user.id) });
  return u && !u.blockedAt ? u : null;
});
/** For pages: redirects to login and back. */
export async function requireUser(): Promise<User> {
  const u = await currentUser();
  if (u) return u;
  const path = (await headers()).get("x-path") || "/cuenta";
  redirect(await lp(`/entrar?volver=${encodeURIComponent(path)}`));
}
/** For pages, actions and route handlers of the back office: 404 for everyone else. */
export async function requireStaff(role: "moderator" | "admin" = "moderator"): Promise<User> {
  const u = await currentUser();
  if (!u || !(u.role === "admin" || (role === "moderator" && u.role === "moderator"))) notFound();
  return u;
}
export const myDealer = cache(async (userId: string) =>
  (await db.query.dealers.findFirst({ where: eq(schema.dealers.ownerId, userId) })) ?? null);
