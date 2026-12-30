
import { AuthForm } from "@/components/auth-form";
import { authT } from "@/i18n/auth";
import { getLocale } from "@/i18n/server";

import { safeBack } from "@/lib/safe-back";
export const generateMetadata = async () => ({ title: authT[await getLocale()].resetT, robots: { index: false } });
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams, back = safeBack(sp.volver);
  
  const t = authT[await getLocale()];
  return <div className="wrap max-w-lg py-10"><h1 className="mb-5">{t.resetT}</h1><AuthForm mode="forgot" back={back}  /></div>;
}
