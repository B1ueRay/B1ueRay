"use client";
import { useState } from "react";
import { useLocale } from "@/i18n/client";
import { tools } from "@/i18n/tools";
import { labels } from "@/i18n/labels";
import { FUELS } from "@/data/catalog";
import { PROVINCES, provinceCcaa } from "@/data/provinces";
import { CCAA, DGT_FEE, transferCost } from "@/lib/transfer";
import { day, num } from "@/lib/format";
import { Choice, NumberInput, ResultSign, Rows, SelectInput, yearsBack } from "./fields";
import { parseDecimal, parseWhole, money } from "./calc";
export type TransferInitial = { province?: string; price?: string; year?: string; fuel?: string; cc?: string; seller?: string };
export function TransferCalc({ initial, year }: { initial: TransferInitial; year: number }) {
  const l = useLocale(), t = tools[l], x = t.transfer;
  const [v, set] = useState({ province: initial.province ?? "", price: initial.price ?? "", year: initial.year ?? "", fuel: initial.fuel ?? "", cc: initial.cc ?? "", cvf: "", table: "", seller: initial.seller === "profesional" ? "profesional" : "particular" });
  const on = (k: keyof typeof v) => (n: string) => set((s) => ({ ...s, [k]: n }));
  const r = v.province && v.year ? transferCost({ province: v.province, price: parseWhole(v.price) ?? 0, year: Number(v.year), fuel: v.fuel, cc: parseWhole(v.cc), cvf: parseDecimal(v.cvf), tableValue: parseWhole(v.table), seller: v.seller as "particular" }) : null;
  const m = (n: number) => money(l, n), span = (a: { min: number; max: number }) => (a.min === a.max ? m(a.min) : x.from(m(a.min), m(a.max)));
  const cvf = CCAA[provinceCcaa(v.province) ?? ""]?.usesCvf;
  return (
    <div className="grid items-start gap-6 lg:grid-cols-[1fr_1fr]">
      <form className="panel grid gap-4 sm:grid-cols-2" onSubmit={(e) => e.preventDefault()}>
        <div className="sm:col-span-2"><Choice legend={t.seller} name="seller" value={v.seller} onChange={on("seller")} options={[["particular", t.private], ["profesional", t.dealer]]} /></div>
        <SelectInput id="province" label={t.province} hint={t.provinceHint} empty={t.choose} value={v.province} onChange={on("province")} options={PROVINCES.map((p) => [p[0], p[1]] as const)} className="sm:col-span-2" />
        <NumberInput id="price" label={t.price} value={v.price} onChange={on("price")} />
        <SelectInput id="year" label={t.year} empty={t.choose} value={v.year} onChange={on("year")} options={yearsBack(year)} />
        <SelectInput id="fuel" label={t.fuel} empty={t.choose} value={v.fuel} onChange={on("fuel")} options={FUELS.map((f) => [f, labels[l].fuel[f]] as const)} />
        {v.fuel !== "electrico" && <NumberInput id="cc" label={t.cc} hint={t.ccHint} value={v.cc} onChange={on("cc")} />}
        {v.seller === "particular" && <>
          {cvf && <NumberInput id="cvf" decimal label={`${t.cvf}, ${t.optional}`} hint={t.cvfHint} value={v.cvf} onChange={on("cvf")} />}
          <NumberInput id="table" label={t.table} hint={t.tableHint} value={v.table} onChange={on("table")} className="sm:col-span-2" />
        </>}
      </form>
      <div className="grid gap-4">
        {!r ? <p className="panel text-mute">{x.empty}</p> : <>
          <ResultSign label={x.total} value={span(r.total)}>
            <Rows rows={[[x.itp, r.taxable ? span(r.itp) : x.none], ...(r.taxable ? [[x.rate, [...r.rates.map((n) => `${num(l, n)} %`), ...(r.fixed ? [x.fixed] : [])].join(` ${x.or} `)] as [string, string], [x.base, m(r.base)] as [string, string]] : []), [x.dgt, m(r.dgt)]]} />
          </ResultSign>
          <div className={`note ${r.confidence === "official" ? "" : "note-obra"}`}><p className="font-bold">{t.approx}. {r.taxable && `${r.ccaa.name}.`}</p><p>{r.taxable ? x.conf[r.confidence] : x.notes.dealer}</p></div>
          {r.taxable && <div className="panel"><h2 className="text-lg">{x.why}</h2><ul className="mt-2 grid list-disc gap-2 pl-5">{r.notes.map((n) => <li key={n}>{x.notes[n]}</li>)}</ul></div>}
          <div className="grid gap-1 text-sm text-mute">
            <p>{x.dgtNote(m(DGT_FEE.eur))}</p><p>{x.carsOnly}</p><p>{x.checked(day(l, r.checked))}</p>
            {r.taxable && <p className="flex flex-wrap gap-x-4"><a className="inline-block py-2 text-via underline" href={r.ccaa.source} target="_blank" rel="noopener">{x.source}</a><a className="inline-block py-2 text-via underline" href={r.ccaa.office} target="_blank" rel="noopener">{x.office}</a></p>}
          </div>
        </>}
      </div>
    </div>
  );
}
