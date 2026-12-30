"use client";
import { useState } from "react";
import { useLocale } from "@/i18n/client";
import { tools } from "@/i18n/tools";
import { instalment, parseDecimal, parseWhole, money } from "./calc";
import { NumberInput, ResultSign, Rows } from "./fields";
export function FinanceCalc({ price = "" }: { price?: string }) {
  const l = useLocale(), t = tools[l].finance;
  const [v, set] = useState({ price, down: "", months: "48", tin: "" });
  const on = (k: keyof typeof v) => (n: string) => set((s) => ({ ...s, [k]: n }));
  const p = parseWhole(v.price) ?? 0, d = parseWhole(v.down) ?? 0, tin = parseDecimal(v.tin), months = parseWhole(v.months) ?? 0;
  const over = p > 0 && d >= p, r = !over && tin != null && tin <= 100 && months <= 240 ? instalment(p - d, months, tin) : null, m = (n: number) => money(l, n);
  return (
    <div className="grid items-start gap-6 lg:grid-cols-2">
      <form className="panel grid gap-4 sm:grid-cols-2" onSubmit={(e) => e.preventDefault()}>
        <NumberInput id="price" label={t.price} value={v.price} onChange={on("price")} />
        <NumberInput id="down" label={t.down} value={v.down} onChange={on("down")} error={over ? t.tooBig : null} />
        <NumberInput id="months" label={t.months} value={v.months} onChange={on("months")} />
        <NumberInput id="tin" decimal label={t.tin} hint={t.tinHint} value={v.tin} onChange={on("tin")} />
      </form>
      <div className="grid gap-4">
        {r ? <ResultSign label={t.monthly} value={m(r.monthly)}><Rows rows={[[t.financed, m(p - d)], [t.interest, m(r.interest)], [t.total, m(r.total + d)]]} /></ResultSign> : <p className="panel text-mute">{t.empty}</p>}
        <p className="note">{t.note}</p>
      </div>
    </div>
  );
}
