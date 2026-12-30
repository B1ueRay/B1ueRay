"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { CATALOG, CATEGORIES, FUELS, type Category } from "@/data/catalog";
import { NumberInput, SelectInput, yearsBack } from "@/components/tools/fields";
import { content } from "@/i18n/content";
import { label, labels } from "@/i18n/labels";
import { localePath } from "@/i18n";
import { useLocale } from "@/i18n/client";
const pairs = (x: { slug: string; name: string }[]) => x.map((m) => [m.slug, m.name] as const);
/** Every make once, with models of all vehicle types: reviews are not split by type. */
const ALL = [...new Map(CATEGORIES.flatMap((c) => CATALOG[c].map((m) => [m.slug, m.name] as const)))].sort((a, b) => a[1].localeCompare(b[1], "es"));
export const makesAll = ALL;
export const modelsOf = (make: string) => [...new Map(CATEGORIES.flatMap((c) => pairs(CATALOG[c].find((m) => m.slug === make)?.models ?? [])))];
export function ReviewSearch() {
  const l = useLocale(), t = content[l].reviews, r = useRouter(), [make, setMake] = useState(""), [model, setModel] = useState("");
  return (
    <form className="panel grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end" onSubmit={(e) => { e.preventDefault(); if (make && model) r.push(localePath(l, `/opiniones/${make}/${model}`)); }}>
      <SelectInput id="rs-make" label={t.make} empty={t.choose} options={ALL} value={make} onChange={(v) => { setMake(v); setModel(""); }} />
      <SelectInput id="rs-model" label={t.model} empty={t.choose} options={modelsOf(make)} value={model} onChange={setModel} />
      <button className="btn btn-main" disabled={!make || !model}>{t.go}</button>
    </form>
  );
}
export type CarQuery = { category: string; make: string; model: string; year: string; km: string; fuel: string };
export function ValuationForm({ initial, year, error }: { initial: CarQuery; year: number; error?: boolean }) {
  const l = useLocale(), t = content[l].valuation, d = labels[l], r = useRouter(), [f, setF] = useState(initial), [bad, setBad] = useState(!!error);
  const set = (k: keyof CarQuery) => (v: string) => setF((o) => ({ ...o, [k]: v, ...(k === "category" ? { make: "", model: "" } : k === "make" ? { model: "" } : {}) }));
  const cat = f.category as Category, km = f.km.replace(/[^\d]/g, "");
  return (
    <form className="panel grid grid-cols-2 gap-4" onSubmit={(e) => {
      e.preventDefault();
      const ok = !!(f.make && f.model && f.year && km);
      setBad(!ok);
      if (ok) r.push(localePath(l, `/tasacion?${new URLSearchParams({ tipo: f.category, marca: f.make, modelo: f.model, anio: f.year, km: String(Math.min(+km, 1_500_000)), ...(f.fuel && { combustible: f.fuel }) })}#resultado`));
    }}>
      {bad && <p className="note note-bad col-span-2" role="alert">{t.err}</p>}
      <SelectInput id="v-cat" className="col-span-2" label={t.category} options={CATEGORIES.map((c) => [c, d.category[c]] as const)} value={f.category} onChange={set("category")} />
      <SelectInput id="v-make" label={t.make} empty={t.choose} options={pairs(CATALOG[cat])} value={f.make} onChange={set("make")} />
      <SelectInput id="v-model" label={t.model} empty={t.choose} options={pairs(CATALOG[cat].find((m) => m.slug === f.make)?.models ?? [])} value={f.model} onChange={set("model")} />
      <SelectInput id="v-year" label={t.year} empty={t.choose} options={yearsBack(year)} value={f.year} onChange={set("year")} />
      <NumberInput id="v-km" label={t.km} value={f.km} onChange={set("km")} />
      <SelectInput id="v-fuel" className="col-span-2" label={t.fuel} empty={t.any} options={FUELS.map((x) => [x, label(d.fuel, x)] as const)} value={f.fuel} onChange={set("fuel")} />
      <button className="btn btn-main col-span-2">{t.go}</button>
    </form>
  );
}
