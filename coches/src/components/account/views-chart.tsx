"use client";
import { useState } from "react";
import type { Locale } from "@/i18n";
import { account } from "@/i18n/account";
import { INTL } from "@/i18n";
import { num } from "@/lib/format";
/** Daily views, one series. Hover, focus or tap a day to read it; the same data is in a table. */
export function ViewsChart({ data, locale: l }: { data: { day: string; views: number }[]; locale: Locale }) {
  const t = account[l].ads, total = data.reduce((a, d) => a + d.views, 0), max = Math.max(...data.map((d) => d.views), 1), [i, setI] = useState<number | null>(null);
  const date = (d: string) => new Intl.DateTimeFormat(INTL[l], { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${d}T00:00:00Z`));
  if (!total) return <p className="hint">{t.noViews}</p>;
  const move = (e: React.PointerEvent<HTMLDivElement>) => { const r = e.currentTarget.getBoundingClientRect(); setI(Math.min(data.length - 1, Math.max(0, Math.floor(((e.clientX - r.left) / r.width) * data.length)))); };
  const key = (e: React.KeyboardEvent) => { const d = e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0; if (d) { e.preventDefault(); setI((v) => Math.min(data.length - 1, Math.max(0, (v ?? data.length) + d))); } };
  const cur = i === null ? null : data[i];
  return (
    <div className="grid gap-2">
      <p className="flex flex-wrap items-baseline justify-between gap-x-4"><span>{t.chartText(num(l, total), num(l, max))}</span><span className="min-h-6 font-bold" aria-live="polite">{cur && `${date(cur.day)}: ${num(l, cur.views)}`}</span></p>
      <div className="relative touch-pan-y rounded" role="img" tabIndex={0} aria-label={`${t.chart}. ${t.chartText(num(l, total), num(l, max))}`} onPointerMove={move} onPointerDown={move} onPointerLeave={() => setI(null)} onKeyDown={key} onBlur={() => setI(null)}>
        <svg viewBox="0 0 300 80" preserveAspectRatio="none" className="block h-24 w-full" aria-hidden>
          <line x1="0" x2="300" y1="0.5" y2="0.5" stroke="var(--color-line)" vectorEffect="non-scaling-stroke" />
          {data.map((d, k) => { const h = d.views ? Math.max(2, (d.views / max) * 78) : 0; return <rect key={d.day} x={k * 10 + 1.5} width={7} y={79 - h} height={h} rx={1.2} fill={k === i ? "var(--color-ink)" : "var(--color-via)"} />; })}
          <line x1="0" x2="300" y1="79.5" y2="79.5" stroke="#8b97a5" vectorEffect="non-scaling-stroke" />
        </svg>
        <span className="absolute left-0 top-1 bg-paper/80 pr-1 text-xs text-mute" aria-hidden>{num(l, max)}</span>
      </div>
      <p className="flex justify-between text-xs text-mute" aria-hidden><span>{date(data[0].day)}</span><span>{date(data[data.length - 1].day)}</span></p>
      <details><summary className="py-1 text-sm underline underline-offset-3">{t.table}</summary>
        <div className="max-h-60 overflow-y-auto"><table className="table text-sm"><thead><tr><th scope="col">{t.day}</th><th scope="col">{t.views}</th></tr></thead><tbody>{data.map((d) => <tr key={d.day}><td>{date(d.day)}</td><td>{num(l, d.views)}</td></tr>)}</tbody></table></div>
      </details>
    </div>
  );
}
