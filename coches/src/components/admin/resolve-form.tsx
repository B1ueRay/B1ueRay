"use client";
import { useState, type ReactNode } from "react";
import { resolveReport } from "@/actions/admin";
import { ActionForm, AreaField } from "@/components/pay/form";
import { adminDict } from "@/i18n/admin";
import { useLocale } from "@/i18n/client";
export function ResolveForm({ id, canAct, children }: { id: number; canAct: boolean; children: ReactNode }) {
  const t = adminDict[useLocale()], [act, setAct] = useState(false);
  return (
    <ActionForm action={resolveReport} submit={t.rp.resolve} confirm={act ? t.dec.confirm : undefined} className="panel grid gap-4">
      <input type="hidden" name="id" value={id} />
      <fieldset><legend className="mb-2 font-bold">{t.rp.outcome}</legend><div className="flex flex-wrap gap-x-6">{([["dismiss", t.rp.dismiss], ["act", t.rp.act]] as const).map(([v, n]) => <label key={v} className="check"><input type="radio" name="outcome" value={v} checked={act === (v === "act")} disabled={v === "act" && !canAct} onChange={() => setAct(v === "act")} />{n}</label>)}</div></fieldset>
      {act && children}
      <AreaField name="answer" label={t.rp.answer} hint={t.rp.answerHint} maxLength={3000} />
    </ActionForm>
  );
}
