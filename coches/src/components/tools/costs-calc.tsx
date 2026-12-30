"use client";
import { useState } from "react";
import { useLocale } from "@/i18n/client";
import { tools } from "@/i18n/tools";
import { parseDecimal, parseWhole, yearlyCosts, type Costs, money } from "./calc";
import { NumberInput, ResultSign, Rows } from "./fields";
const KEYS = ["km", "use", "energy", "insurance", "tax", "itv", "service", "parking", "tolls", "loan", "loss"] as const;
export function CostsCalc() {
  const l = useLocale(), t = tools[l].costs, [v, set] = useState<Record<string, string>>({});
  const c: Costs = Object.fromEntries(KEYS.map((k) => [k, (k === "use" || k === "energy" ? parseDecimal(v[k] ?? "") : parseWhole(v[k] ?? "")) ?? 0]));
  const r = yearlyCosts(c), m = (n: number) => money(l, n);
  return (
    <div className="grid items-start gap-6 lg:grid-cols-[3fr_2fr]">
      <form className="panel grid gap-4 sm:grid-cols-2" onSubmit={(e) => e.preventDefault()}>
        {KEYS.map((k) => <NumberInput key={k} id={k} decimal={k === "use" || k === "energy"} label={t[k]} hint={k === "loss" ? t.lossHint : undefined} value={v[k] ?? ""} onChange={(n) => set((s) => ({ ...s, [k]: n }))} />)}
      </form>
      <div className="grid gap-4 lg:sticky lg:top-4">
        {r.total > 0 ? <ResultSign label={t.total} value={m(r.total)}><Rows rows={[[t.month, m(r.month)], ...(r.perKm != null ? [[t.perKm, m(r.perKm)] as [string, string]] : []), ...(r.energy ? [[t.energyRow, m(r.energy)] as [string, string]] : [])]} /></ResultSign> : <p className="panel text-mute">{t.empty}</p>}
        <p className="note">{t.note}</p>
      </div>
    </div>
  );
}
