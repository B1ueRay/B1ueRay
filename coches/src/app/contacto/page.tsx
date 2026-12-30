import type { Metadata } from "next";
import { ContactForm } from "@/components/content/contact-form";
import { ToolPage } from "@/components/tools/page";
import { Link } from "@/i18n/client";
import { content } from "@/i18n/content";
import { alternates, getLocale } from "@/i18n/server";
import { isDemo, operator } from "@/lib/brand";
import { currentUser } from "@/lib/session";
export async function generateMetadata(): Promise<Metadata> {
  const t = content[await getLocale()].contact;
  return { title: t.title, description: t.intro, alternates: await alternates("/contacto") };
}
export default async function Page() {
  const l = await getLocale(), t = content[l].contact, u = await currentUser(), o = operator();
  const mail = o.email ? <a href={`mailto:${o.email}`} className="break-all text-via underline underline-offset-3">{o.email}</a> : <strong className="text-bad">{t.notSet}</strong>;
  const quick = [["/denunciar", t.links.report], ["/desistir", t.links.withdraw], ["/compra-segura", t.links.safety]] as const;
  return (
    <ToolPage title={t.title} intro={t.intro}>
      <div className="grid gap-8 lg:grid-cols-[1.5fr_1fr]">
        <div className="min-w-0"><ContactForm name={u?.name} email={u?.email} demo={isDemo()} /></div>
        <div className="grid content-start gap-8">
          <section><h2>{t.faster}</h2><ul className="mt-2">{quick.map(([h, n]) => <li key={h} className="border-b border-line"><Link href={h} className="flex min-h-11 items-center font-bold text-via hover:underline">{n}</Link></li>)}</ul><p className="mt-3"><strong>{t.links.appeal}.</strong> {t.appealNote}</p></section>
          <section><h2>{t.dsa}</h2><dl className="mt-3 grid gap-4">
            <div><dt className="font-bold">{t.dsaAuth}</dt><dd>{mail}</dd><dd className="text-mute">{t.dsaLang}</dd></div>
            <div><dt className="font-bold">{t.dsaUsers}</dt><dd>{mail}</dd><dd className="text-mute">{t.dsaUsersText}</dd></div>
            {o.address && <div><dt className="font-bold">{t.postal}</dt><dd>{o.name && <>{o.name}<br /></>}{o.address}</dd></div>}
            {o.phone && <div><dt className="font-bold">{t.phone}</dt><dd><a href={`tel:${o.phone.replace(/[^+\d]/g, "")}`} className="text-via underline underline-offset-3">{o.phone}</a></dd></div>}
          </dl></section>
        </div>
      </div>
    </ToolPage>
  );
}
