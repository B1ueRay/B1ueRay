import type { Metadata } from "next";
import { eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { deleteArticle, publishArticle, saveArticle } from "@/actions/admin";
import { ActionForm, AreaField, SelectField, TextField } from "@/components/pay/form";
import { db, schema } from "@/db";
import { LOCALE_NAMES, LOCALES, localePath, isLocale } from "@/i18n";
import { adminDict } from "@/i18n/admin";
import { content } from "@/i18n/content";
import { Link } from "@/i18n/client";
import { getLocale } from "@/i18n/server";
import { requireStaff } from "@/lib/session";
export const metadata: Metadata = { title: "Admin" };
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const u = await requireStaff(), raw = (await params).id, l = await getLocale(), t = adminDict[l].ar;
  const a = /^\d{1,9}$/.test(raw) ? await db.query.articles.findFirst({ where: eq(schema.articles.id, Number(raw)) }) : undefined;
  if (!a && raw !== "nuevo") notFound();
  const topics = content[l].guides.topics as Record<string, string>;
  return (
    <div className="grid max-w-4xl gap-5"><div className="flex flex-wrap items-center gap-3"><h1 className="mr-auto">{a?.title ?? t.new}</h1>{a?.publishedAt && <a href={localePath(isLocale(a.locale) ? a.locale : "es", `/guias/${a.slug}`)} className="btn btn-line">{t.view}</a>}</div>
      <ActionForm key={a?.id ?? "new"} action={saveArticle} submit={t.save} className="panel grid gap-4 sm:grid-cols-2">{a && <input type="hidden" name="id" value={a.id} />}
        <TextField name="title" label={t.titleF} defaultValue={a?.title} maxLength={160} className="sm:col-span-2" /><TextField name="slug" label={t.slug} hint={t.slugHint} defaultValue={a?.slug} maxLength={120} className="sm:col-span-2" />
        <SelectField name="locale" label={t.locale} defaultValue={a?.locale ?? l} options={LOCALES.map((x) => [x, LOCALE_NAMES[x]] as const)} /><SelectField name="topic" label={t.topic} defaultValue={a?.topic ?? "comprar"} options={(["comprar", "vender", "tramites", "problemas"] as const).map((k) => [k, topics[k]] as const)} />
        <AreaField name="excerpt" label={t.excerpt} defaultValue={a?.excerpt} maxLength={400} rows={2} className="sm:col-span-2" /><AreaField name="body" label={t.body} hint={t.bodyHint} defaultValue={a?.body} rows={24} className="sm:col-span-2" />
      </ActionForm>
      {a && <div className="flex flex-wrap items-start gap-3"><ActionForm action={publishArticle} submit={a.publishedAt ? t.unpublish : t.publish} tone={a.publishedAt ? "btn-line" : "btn-main"}><input type="hidden" name="id" value={a.id} /><input type="hidden" name="to" value={a.publishedAt ? "off" : "on"} /></ActionForm>{u.role === "admin" && <ActionForm action={deleteArticle} submit={t.del} tone="btn-bad" confirm={t.delAsk}><input type="hidden" name="id" value={a.id} /></ActionForm>}</div>}
      <Link href="/admin/articulos" className="btn btn-text justify-self-start">{adminDict[l].back}</Link>
    </div>
  );
}
