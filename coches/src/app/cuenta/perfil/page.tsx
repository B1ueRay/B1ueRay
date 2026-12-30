import type { Metadata } from "next";
import { and, eq } from "drizzle-orm";
import { DeleteForm, PasswordForm, ProfileForm } from "@/components/account/profile-forms";
import { db, schema } from "@/db";
import { account } from "@/i18n/account";
import { getLocale } from "@/i18n/server";
import { requireUser } from "@/lib/session";
export async function generateMetadata(): Promise<Metadata> { return { title: account[await getLocale()].profile.title }; }
export default async function Page() {
  const u = await requireUser(), t = account[await getLocale()].profile, A = schema.account;
  const pass = !!(await db.query.account.findFirst({ where: and(eq(A.userId, u.id), eq(A.providerId, "credential")), columns: { id: true } }));
  return (
    <div className="grid gap-5"><h1>{t.title}</h1>
      <ProfileForm data={{ name: u.name, email: u.email, phone: u.phone ?? "", province: u.province ?? "", locale: u.locale, emailMessages: u.emailMessages, emailAlerts: u.emailAlerts, marketingOptIn: u.marketingOptIn }} />
      <section className="panel grid gap-3"><h2>{t.password}</h2>{pass ? <PasswordForm /> : <p>{t.noPassword}</p>}</section>
      <section className="panel grid justify-items-start gap-3"><h2>{t.export}</h2><p>{t.exportText}</p><a href="/api/account/export" download className="btn btn-line">{t.exportGo}</a></section>
      <section className="panel grid gap-3"><h2>{t.delete}</h2><p className="max-w-[65ch]">{t.deleteText}</p><details><summary className="inline-flex min-h-11 items-center font-bold text-bad underline">{t.delete}</summary><div className="pt-2"><DeleteForm email={u.email} password={pass} /></div></details></section>
    </div>
  );
}
