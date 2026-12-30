"use client";
import { useState } from "react";
import { useLocale } from "@/i18n/client";
import { tools } from "@/i18n/tools";
import { labels } from "@/i18n/labels";
import { CATEGORIES, FUELS } from "@/data/catalog";
import { estimateBadge } from "@/lib/badge";
import { BadgeChip } from "@/components/ui";
import { parseWhole } from "./calc";
import { NumberInput, SelectInput, yearsBack } from "./fields";
export const DGT_BADGE_URL = "https://sede.dgt.gob.es/es/vehiculos/informacion-de-vehiculos/distintivo-ambiental/";
export function ZbeCheck({ year }: { year: number }) {
  const l = useLocale(), t = tools[l], z = t.zbe, lab = labels[l];
  const [v, set] = useState({ category: "coches", fuel: "", year: "", range: "" }), on = (k: keyof typeof v) => (n: string) => set((s) => ({ ...s, [k]: n }));
  const b = v.fuel && v.year ? estimateBadge(v.fuel, Number(v.year), parseWhole(v.range), v.category) : null;
  return (
    <div className="grid items-start gap-6 lg:grid-cols-2">
      <form className="panel grid gap-4 sm:grid-cols-2" onSubmit={(e) => e.preventDefault()}>
        <SelectInput id="category" label={z.category} value={v.category} onChange={on("category")} options={CATEGORIES.map((c) => [c, lab.category[c]] as const)} />
        <SelectInput id="fuel" label={t.fuel} empty={t.choose} value={v.fuel} onChange={on("fuel")} options={FUELS.map((f) => [f, lab.fuel[f]] as const)} />
        <SelectInput id="year" label={t.year} empty={t.choose} value={v.year} onChange={on("year")} options={yearsBack(year)} />
        {v.fuel === "phev" && <NumberInput id="range" label={z.range} hint={z.rangeHint} value={v.range} onChange={on("range")} />}
      </form>
      <div className="grid gap-4" aria-live="polite">
        {!b ? <p className="panel text-mute">{z.empty}</p> : (
          <div className="panel grid justify-items-start gap-3"><p className="text-mute">{z.result}</p><h2 className="flex items-center gap-3 text-3xl"><span aria-hidden className="origin-left scale-150 pr-4"><BadgeChip value={b} title="" /></span>{lab.badge[b]}</h2><p>{z.text[b]}</p>{(v.category === "furgonetas" || v.category === "autocaravanas") && <p className="text-mute">{z.vanNote}</p>}</div>
        )}
        <a className="btn btn-line justify-self-start" href={DGT_BADGE_URL} target="_blank" rel="noopener">{z.check}</a>
      </div>
    </div>
  );
}
