import { Link } from "@/i18n/client";
import { localePath, type Locale } from "@/i18n";
import { adminDict } from "@/i18n/admin";
import { GROUNDS, reportsDict } from "@/i18n/reports";
import { restrict } from "@/actions/admin";
import { ActionForm, AreaField, SelectField } from "@/components/pay/form";
import { withParams } from "./pager";
type SP = Record<string, string | undefined>;
export function Tabs({ path, sp, name = "estado", items, current }: { path: string; sp: SP; name?: string; items: readonly (readonly [string, string])[]; current: string }) {
  return <nav className="-mx-4 flex gap-1 overflow-x-auto px-4 lg:mx-0 lg:flex-wrap lg:px-0">{items.map(([v, n]) => <Link key={v} href={withParams(path, sp, { [name]: v, pagina: undefined })} aria-current={v === current ? "page" : undefined} className={`flex min-h-11 items-center whitespace-nowrap rounded border-2 px-3 pt-0.5 font-bold ${v === current ? "border-via bg-via-soft text-via-dark" : "border-transparent hover:bg-line/60"}`}>{n}</Link>)}</nav>;
}
export function SearchBox({ path, label, sp, locale }: { path: string; label: string; sp: SP; locale: Locale }) {
  return <form action={localePath(locale, path)} role="search" className="flex items-end gap-2">{sp.estado && <input type="hidden" name="estado" value={sp.estado} />}<div className="field min-w-0 flex-1 sm:max-w-sm"><label htmlFor="q">{label}</label><input id="q" name="q" type="search" className="input" defaultValue={sp.q} maxLength={80} /></div><button className="btn btn-main">{adminDict[locale].search}</button></form>;
}
/** Statement of reasons: used wherever a person restricts something. */
export function ReasonFields({ locale: l }: { locale: Locale }) {
  const t = adminDict[l].dec, g = reportsDict[l].grounds as Record<string, string>;
  return <><SelectField name="ground" label={t.ground} empty={t.choose} options={GROUNDS.map((k) => [k, g[k]] as const)} /><AreaField name="facts" label={t.facts} hint={t.factsHint} maxLength={3000} rows={3} /></>;
}
export function RestrictForm({ type, id, label, locale, open }: { type: string; id: string | number; label: string; locale: Locale; open?: boolean }) {
  return <details open={open} className="w-full"><summary className="btn btn-bad list-none">{label}</summary><ActionForm action={restrict} submit={label} tone="btn-bad" confirm={adminDict[locale].dec.confirm} className="mt-3 grid gap-3 rounded-box border border-line bg-field p-3"><input type="hidden" name="type" value={type} /><input type="hidden" name="id" value={id} /><ReasonFields locale={locale} /></ActionForm></details>;
}
export function Dl({ rows }: { rows: [string, React.ReactNode][] }) {
  return <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-2">{rows.map(([k, v]) => <div key={k} className="flex flex-wrap justify-between gap-x-3 border-b border-line pb-1"><dt className="text-mute">{k}</dt><dd className="min-w-0 break-words font-semibold">{v}</dd></div>)}</dl>;
}
