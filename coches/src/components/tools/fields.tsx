"use client";
import type { ReactNode } from "react";
import { Field } from "@/components/ui";
type Base = { id: string; label: string; hint?: string; error?: string | null; value: string; onChange: (v: string) => void; className?: string };
const describe = (p: Base) => [p.hint && `${p.id}-hint`, p.error && `${p.id}-err`].filter(Boolean).join(" ") || undefined;
export function NumberInput({ decimal, ...p }: Base & { decimal?: boolean }) {
  return <Field {...p}><input id={p.id} className="input" inputMode={decimal ? "decimal" : "numeric"} autoComplete="off" maxLength={12} value={p.value} onChange={(e) => p.onChange(e.target.value)} aria-invalid={!!p.error || undefined} aria-describedby={describe(p)} /></Field>;
}
export function TextInput({ type = "text", max = 160, ...p }: Base & { type?: "text" | "date" | "datetime-local" | "tel"; max?: number }) {
  return <Field {...p}><input id={p.id} type={type} className="input" autoComplete="off" maxLength={type === "text" || type === "tel" ? max : undefined} value={p.value} onChange={(e) => p.onChange(e.target.value)} aria-describedby={describe(p)} /></Field>;
}
export function SelectInput({ options, empty, ...p }: Base & { options: readonly (readonly [string, string])[]; empty?: string }) {
  return <Field {...p}><select id={p.id} className="input" value={p.value} onChange={(e) => p.onChange(e.target.value)} aria-describedby={describe(p)}>{empty != null && <option value="">{empty}</option>}{options.map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select></Field>;
}
export function Choice({ legend, name, options, value, onChange }: { legend: string; name: string; options: readonly (readonly [string, string])[]; value: string; onChange: (v: string) => void }) {
  return (
    <fieldset className="field"><legend className="mb-1 text-[.925rem] font-bold">{legend}</legend>
      <div className="flex flex-wrap gap-2">{options.map(([v, n]) => <label key={v} className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-md border-2 px-3 font-semibold ${value === v ? "border-via bg-via-soft" : "border-line bg-white hover:border-via"}`}><input type="radio" name={name} className="h-5 w-5 accent-via" checked={value === v} onChange={() => onChange(v)} />{n}</label>)}</div>
    </fieldset>
  );
}
/** The blue road sign with the main result of a calculator. */
export function ResultSign({ label, value, children }: { label: string; value: ReactNode; children?: ReactNode }) {
  return <div className="sign"><div className="sign-in" aria-live="polite"><p className="font-semibold">{label}</p><p className="mt-1 text-[clamp(1.7rem,1.2rem+2vw,2.6rem)] font-black leading-tight">{value}</p>{children}</div></div>;
}
export function Rows({ rows }: { rows: [string, ReactNode][] }) {
  return <dl className="mt-4 grid gap-2 border-t-2 border-white/40 pt-4">{rows.map(([k, v]) => <div key={k} className="flex flex-wrap items-baseline justify-between gap-x-4"><dt>{k}</dt><dd className="font-bold">{v}</dd></div>)}</dl>;
}
export const yearsBack = (now: number, n = 40) => Array.from({ length: n }, (_, i) => [String(now - i), String(now - i)] as const);
