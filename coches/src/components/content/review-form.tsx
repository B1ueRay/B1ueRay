"use client";
import { useState } from "react";
import { createModelReview } from "@/actions/reviews";
import { Field } from "@/components/ui";
import { common } from "@/i18n/common";
import { content } from "@/i18n/content";
import { Link, useLocale } from "@/i18n/client";
import { yearsBack } from "@/components/tools/fields";
import { makesAll, modelsOf } from "./model-picker";
import { useForm } from "./use-form";
type P = { make: string; model: string; year: number };
export function ReviewForm(p: P) {
  const [n, setN] = useState(0);
  return <Form key={n} {...(n ? { ...p, make: "", model: "" } : p)} again={() => setN(n + 1)} />;
}
function Form({ make: m0, model: d0, year, again }: P & { again: () => void }) {
  const l = useLocale(), t = content[l].reviews, [make, setMake] = useState(m0), [model, setModel] = useState(d0), { state, pending, err, form, aria } = useForm(createModelReview);
  if (state?.ok) return <div className="note note-ok max-w-2xl" role="status"><p className="text-lg font-extrabold">{t.sent}</p><p className="mt-1">{t.sentText}</p><button type="button" className="btn btn-line mt-3" onClick={again}>{t.another}</button></div>;
  const score = (n: string, label: string, hint?: string) => (
    <fieldset className="field" aria-describedby={err(n) ? `${n}-err` : hint && `${n}-hint`}><legend className="mb-1 text-[.925rem] font-bold">{label}</legend>
      <div className="flex gap-1.5">{[1, 2, 3, 4, 5].map((v) => <label key={v} className="relative grid h-11 w-11 cursor-pointer place-items-center rounded-md border-2 border-line bg-white font-bold hover:border-via has-checked:border-via has-checked:bg-via has-checked:text-white has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-ink"><input type="radio" name={n} value={v} className="absolute inset-0 cursor-pointer opacity-0" aria-label={t.outOf(String(v))} aria-invalid={err(n) ? true : undefined} />{v}</label>)}</div>
      {hint && <p className="hint" id={`${n}-hint`}>{hint}</p>}{err(n) && <p className="err" id={`${n}-err`} role="alert">{err(n)}</p>}
    </fieldset>
  );
  return (
    <form {...form} className="panel grid max-w-3xl gap-5">
      {state?.error && <p className="note note-bad" role="alert" tabIndex={-1} data-form-error>{state.error}</p>}
      <div className="grid gap-4 sm:grid-cols-3">
        <Field id="make" label={t.make} error={err("make")}><select {...aria("make")} className="input" value={make} onChange={(e) => { setMake(e.target.value); setModel(""); }}><option value="">{t.choose}</option>{makesAll.map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select></Field>
        <Field id="model" label={t.model} error={err("model")}><select {...aria("model")} className="input" value={model} onChange={(e) => setModel(e.target.value)}><option value="">{t.choose}</option>{modelsOf(make).map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select></Field>
        <Field id="year" label={t.year} error={err("year")}><select {...aria("year")} className="input" defaultValue=""><option value="">{t.choose}</option>{yearsBack(year, 45).map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select></Field>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">{score("rating", t.overall)}{score("comfort", t.comfort)}{score("reliability", t.reliability)}{score("costs", t.costs, t.costsHint)}</div>
      <Field id="title" label={t.headline} error={err("title")}><input {...aria("title")} className="input" maxLength={100} /></Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="pros" label={t.pros} error={err("pros")}><textarea {...aria("pros")} className="input" rows={4} maxLength={1000} /></Field>
        <Field id="cons" label={t.cons} error={err("cons")}><textarea {...aria("cons")} className="input" rows={4} maxLength={1000} /></Field>
      </div>
      <Field id="body" label={t.body} hint={t.bodyHint} error={err("body")}><textarea {...aria("body", true)} className="input" rows={6} maxLength={4000} /></Field>
      <p className="hint">{t.rules} <Link href="/legal/condiciones" className="underline">{common[l].footer.terms}</Link></p>
      <button className="btn btn-main justify-self-start" disabled={pending}>{t.send}</button>
    </form>
  );
}
