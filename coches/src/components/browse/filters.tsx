"use client";
import { useEffect, useId, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { SlidersHorizontal, X } from "lucide-react";
import { BADGES, BODIES, CATEGORIES, COLORS, FUELS, TRANSMISSIONS, type Category } from "@/data/catalog";
import { PROVINCES } from "@/data/provinces";
import { localePath } from "@/i18n";
import { useLocale } from "@/i18n/client";
import { browse } from "@/i18n/browse";
import { label, labels } from "@/i18n/labels";
import { common } from "@/i18n/common";
import { num } from "@/lib/format";
import { countActive, filtersToPath, type Filters } from "@/lib/search";

export type MakeOpt = { slug: string; name: string; models: { slug: string; name: string }[] };
export type MakesByCategory = Record<Category, MakeOpt[]>;
const PRICES = [1000, 2000, 3000, 5000, 7500, 10000, 12500, 15000, 20000, 25000, 30000, 40000, 60000, 100000];
const KMS = [10000, 30000, 50000, 80000, 100000, 125000, 150000, 200000, 250000];

export function useCount(path: string, initial?: number) {
  const [n, setN] = useState<number | null>(initial ?? null);
  useEffect(() => {
    const c = new AbortController();
    const t = setTimeout(() => fetch(`/api/count?p=${encodeURIComponent(path)}`, { signal: c.signal }).then((r) => r.json()).then((d) => setN(d.n ?? null)).catch(() => {}), 200);
    return () => { clearTimeout(t); c.abort(); };
  }, [path]);
  return n;
}
function MakeModel({ f, set, makes, id }: { f: Filters; set: (p: Partial<Filters>) => void; makes: MakesByCategory; id: string }) {
  const t = browse[useLocale()], models = makes[f.category].find((m) => m.slug === f.make)?.models ?? [];
  return <>
    <div className="field"><label htmlFor={`${id}-make`}>{t.make}</label><select id={`${id}-make`} name="marca" className="input" value={f.make ?? ""} onChange={(e) => set({ make: e.target.value || undefined, model: undefined })}><option value="">{t.anyF}</option>{makes[f.category].map((m) => <option key={m.slug} value={m.slug}>{m.name}</option>)}</select></div>
    <div className="field"><label htmlFor={`${id}-model`}>{t.model}</label><select id={`${id}-model`} name="modelo" className="input disabled:bg-field" disabled={!f.make} value={f.model ?? ""} onChange={(e) => set({ model: e.target.value || undefined })}><option value="">{t.anyM}</option>{models.map((m) => <option key={m.slug} value={m.slug}>{m.name}</option>)}</select></div>
  </>;
}
function Province({ f, set, id }: { f: Filters; set: (p: Partial<Filters>) => void; id: string }) {
  const t = browse[useLocale()];
  return <div className="field"><label htmlFor={`${id}-prov`}>{t.province}</label><select id={`${id}-prov`} name="provincia" className="input" value={f.province ?? ""} onChange={(e) => set({ province: e.target.value || undefined })}><option value="">{t.allSpain}</option>{PROVINCES.map(([s, n]) => <option key={s} value={s}>{n}</option>)}</select></div>;
}
function NumSelect({ id, label: lb, value, options, onChange, unit }: { id: string; label: string; value?: number; options: number[]; onChange: (n?: number) => void; unit: string }) {
  const l = useLocale(), t = browse[l], o = value && !options.includes(value) ? [...options, value].sort((a, b) => a - b) : options;
  return <div className="field"><label htmlFor={id}>{lb}</label><select id={id} className="input" value={value ?? ""} onChange={(e) => onChange(Number(e.target.value) || undefined)}><option value="">{t.noLimit}</option>{o.map((x) => <option key={x} value={x}>{unit ? `${num(l, x)} ${unit}` : x}</option>)}</select></div>;
}
function ShowButton({ n, pending, className = "btn-obra" }: { n: number | null; pending?: boolean; className?: string }) {
  const l = useLocale(), t = browse[l];
  return <button className={`btn w-full ${className}`} disabled={pending} aria-live="polite">{n == null ? common[l].search : n === 0 ? t.none : n === 1 ? t.one : t.show(num(l, n))}</button>;
}
const empty = (category: Category): Filters => ({ category, fuel: [], body: [], badge: [], sort: "relevancia", page: 1 });

export function HeroSearch({ makes, total }: { makes: MakesByCategory; total: number }) {
  const l = useLocale(), t = browse[l], [f, setF] = useState(empty("coches")), r = useRouter(), id = useId(), [pending, start] = useTransition();
  const set = (p: Partial<Filters>) => setF((o) => ({ ...o, ...p })), path = filtersToPath(f), n = useCount(path, total);
  return (
    <form className="grid grid-cols-2 gap-3 rounded-box bg-paper p-4 text-ink sm:grid-cols-3" action="/coches" onSubmit={(e) => { e.preventDefault(); start(() => r.push(localePath(l, path))); }}>
      <div className="field"><label htmlFor={`${id}-cat`}>{t.type}</label><select id={`${id}-cat`} className="input" value={f.category} onChange={(e) => set({ category: e.target.value as Category, make: undefined, model: undefined })}>{CATEGORIES.map((c) => <option key={c} value={c}>{labels[l].category[c]}</option>)}</select></div>
      <MakeModel {...{ f, set, makes, id }} />
      <NumSelect id={`${id}-pm`} label={t.priceMax} unit="€" value={f.priceMax} options={PRICES} onChange={(priceMax) => set({ priceMax })} />
      <Province {...{ f, set, id }} />
      <div className="col-span-2 self-end sm:col-span-1"><ShowButton n={n} pending={pending} /></div>
    </form>
  );
}
function Checks({ legend, options, value, onChange }: { legend: string; options: [string, string][]; value: string[]; onChange: (v: string[]) => void }) {
  return <fieldset><legend className="mb-1.5 text-[.925rem] font-bold">{legend}</legend><div className="grid gap-1">{options.map(([k, n]) => <label key={k} className="check cursor-pointer"><input type="checkbox" checked={value.includes(k)} onChange={(e) => onChange(e.target.checked ? [...value, k] : value.filter((x) => x !== k))} /><span className="pt-0.5">{n}</span></label>)}</div></fieldset>;
}
function Panel({ f, set, makes, id }: { f: Filters; set: (p: Partial<Filters>) => void; makes: MakesByCategory; id: string }) {
  const l = useLocale(), t = browse[l], d = labels[l], y = new Date().getFullYear(), years = Array.from({ length: 30 }, (_, i) => y - i), [q, setQ] = useState(f.q ?? "");
  const sel = (key: "transmission" | "seller" | "condition" | "color", lb: string, group: Record<string, string>, keys: readonly string[]) => (
    <div className="field"><label htmlFor={`${id}-${key}`}>{lb}</label><select id={`${id}-${key}`} className="input" value={(f[key] as string) ?? ""} onChange={(e) => set({ [key]: e.target.value || undefined })}><option value="">{common[l].all}</option>{keys.map((k) => <option key={k} value={k}>{label(group, k)}</option>)}</select></div>);
  const flags = [["deal", t.deal], ["verified", t.verified], ["noRepair", t.noRepair], ["warranty", t.warranty], ["vat", t.vat], ["exchange", t.exchange]] as const;
  return (
    <div className="grid gap-5">
      <div className="grid gap-3"><MakeModel {...{ f, set, makes, id }} /><Province {...{ f, set, id }} /></div>
      <div className="grid grid-cols-2 gap-3"><NumSelect id={`${id}-p1`} label={t.priceMin} unit="€" value={f.priceMin} options={PRICES} onChange={(priceMin) => set({ priceMin })} /><NumSelect id={`${id}-p2`} label={t.priceMax} unit="€" value={f.priceMax} options={PRICES} onChange={(priceMax) => set({ priceMax })} />
        <NumSelect id={`${id}-y1`} label={`${t.year}: ${t.from.toLowerCase()}`} unit="" value={f.yearMin} options={years} onChange={(yearMin) => set({ yearMin })} /><NumSelect id={`${id}-y2`} label={`${t.year}: ${t.to.toLowerCase()}`} unit="" value={f.yearMax} options={years} onChange={(yearMax) => set({ yearMax })} /></div>
      <NumSelect id={`${id}-km`} label={t.kmMax} unit="km" value={f.kmMax} options={KMS} onChange={(kmMax) => set({ kmMax })} />
      <Checks legend={t.fuel} options={FUELS.map((x) => [x, d.fuel[x]])} value={f.fuel} onChange={(fuel) => set({ fuel })} />
      {sel("transmission", t.gearbox, d.transmission, TRANSMISSIONS)}
      <Checks legend={t.body} options={BODIES[f.category].map((x) => [x, label(d.body, x)])} value={f.body} onChange={(body) => set({ body })} />
      <Checks legend={t.badge} options={BADGES.map((x) => [x, d.badge[x]])} value={f.badge} onChange={(badge) => set({ badge })} />
      <fieldset><legend className="mb-1.5 text-[.925rem] font-bold">{t.extras}</legend>{flags.map(([k, n]) => <label key={k} className="check cursor-pointer"><input type="checkbox" checked={!!f[k]} onChange={(e) => set({ [k]: e.target.checked || undefined })} /><span className="pt-0.5">{n}</span></label>)}</fieldset>
      {sel("seller", t.seller, d.seller, ["particular", "profesional"])}{sel("condition", t.condition, d.condition, ["used", "km0", "new"])}
      <NumSelect id={`${id}-cv`} label={t.power} unit="" value={f.cvMin} options={[50, 75, 100, 125, 150, 200, 250, 300, 400]} onChange={(cvMin) => set({ cvMin })} />
      <NumSelect id={`${id}-seats`} label={t.seats} unit="" value={f.seatsMin} options={[2, 4, 5, 7, 9]} onChange={(seatsMin) => set({ seatsMin })} />
      {sel("color", t.color, d.color, COLORS)}
      <div className="field"><label htmlFor={`${id}-q`}>{t.q}</label><input id={`${id}-q`} className="input" value={q} maxLength={80} placeholder={t.qPh} onChange={(e) => setQ(e.target.value)} onBlur={() => { if (q !== (f.q ?? "")) set({ q: q || undefined }); }} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); set({ q: q || undefined }); } }} /></div>
    </div>
  );
}
/** Desktop: every change applies at once. Phone: a sheet with a live count, applied by its button. */
export function FilterBar({ filters, makes, total, children }: { filters: Filters; makes: MakesByCategory; total: number; children: React.ReactNode }) {
  const l = useLocale(), t = browse[l], r = useRouter(), [pending, start] = useTransition(), dlg = useRef<HTMLDialogElement>(null), key = filtersToPath(filters);
  const [draft, setDraft] = useState(filters), [seen, setSeen] = useState(key);
  if (seen !== key) { setSeen(key); setDraft(filters); }
  const go = (f: Filters) => start(() => r.push(localePath(l, filtersToPath(f)), { scroll: false }));
  const n = useCount(filtersToPath({ ...draft, page: 1 }), total), active = countActive(filters);
  const cleared = empty(filters.category);
  const clear = active > 0 && <button type="button" className="btn-text min-h-11 font-bold" onClick={() => { setDraft(cleared); go({ ...cleared, make: filters.make, model: filters.model }); dlg.current?.close(); }}>{t.clear}</button>;
  return (
    <div className="grid gap-6 lg:grid-cols-[270px_1fr]">
      <aside className="hidden lg:block" aria-label={t.filters}><div className="panel"><div className="mb-3 flex min-h-11 items-center justify-between"><h2 className="text-lg">{t.filters}</h2>{clear}</div><Panel key={key} f={filters} set={(p) => go({ ...filters, ...p, page: 1 })} makes={makes} id="d" /></div></aside>
      <div className={pending ? "opacity-60 transition-opacity" : ""} aria-busy={pending}>
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <button type="button" className="btn btn-line lg:hidden" onClick={() => { setDraft(filters); dlg.current?.showModal(); }}><SlidersHorizontal size={19} aria-hidden />{t.filters}{active > 0 && ` (${active})`}</button>
          <div className="ml-auto flex items-center gap-2"><label htmlFor="sort" className="sr-only sm:not-sr-only sm:font-bold">{t.sort}</label><select id="sort" className="input w-auto max-w-52" value={filters.sort} onChange={(e) => go({ ...filters, sort: e.target.value as Filters["sort"], page: 1 })}>{Object.entries(t.sorts).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
        </div>
        {children}
      </div>
      <dialog ref={dlg} aria-label={t.filters} className="m-0 h-dvh max-h-none w-screen max-w-none bg-paper lg:hidden">
        <form className="flex h-full flex-col" onSubmit={(e) => { e.preventDefault(); dlg.current?.close(); go({ ...draft, page: 1 }); }}>
          <div className="flex items-center justify-between border-b border-line px-4 py-2"><h2>{t.filters}</h2>{clear}<button type="button" className="grid h-11 w-11 place-items-center" aria-label={common[l].close} onClick={() => dlg.current?.close()}><X aria-hidden /></button></div>
          <div className="flex-1 overflow-y-auto p-4"><Panel f={draft} set={(p) => setDraft((o) => ({ ...o, ...p }))} makes={makes} id="m" /></div>
          <div className="border-t border-line p-3 pb-[max(.75rem,env(safe-area-inset-bottom))]"><ShowButton n={n} className="btn-main" /></div>
        </form>
      </dialog>
    </div>
  );
}
