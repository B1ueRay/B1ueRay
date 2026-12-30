import { redirect } from "next/navigation";
import { AuthForm } from "@/components/auth-form";
import { authT } from "@/i18n/auth";
import { getLocale, lp } from "@/i18n/server";
import { currentUser } from "@/lib/session";
import { safeBack } from "@/lib/safe-back";
export const generateMetadata = async () => ({ title: authT[await getLocale()].login, robots: { index: false } });
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams, back = safeBack(sp.volver);
  if (await currentUser()) redirect(await lp(back));
  const t = authT[await getLocale()];
  return <div className="wrap max-w-lg py-10"><h1 className="mb-5">{t.login}</h1><AuthForm mode="login" back={back} google={!!process.env.GOOGLE_CLIENT_ID} /></div>;
}
