"use client";
import { useState } from "react";
import { useLocale } from "@/i18n/client";
import { REASONS, reportsDict } from "@/i18n/reports";
import { sendReport } from "@/actions/reports";
import { ActionForm, AreaField, CheckField, SelectField, TextField } from "./form";
export function ReportForm({ type, id, signedIn }: { type?: string; id?: string; signedIn: boolean }) {
  const t = reportsDict[useLocale()], [reason, setReason] = useState(""), anon = reason === "child_abuse";
  return (
    <ActionForm action={sendReport} submit={t.send} hideOnDone done={(d) => <><strong className="block text-lg">{t.sentTitle}</strong>{t.sentText(Number(d.n))}</>} className="grid gap-5">
      {type && id ? <><input type="hidden" name="type" value={type} /><input type="hidden" name="id" value={id} /></> : <TextField name="url" type="url" label={t.url} hint={t.urlHint} placeholder="https://" />}
      <SelectField name="reason" label={t.reason} empty={t.choose} options={REASONS.map((r) => [r, t.reasons[r]] as const)} onPick={setReason} />
      <AreaField name="details" label={t.details} hint={t.detailsHint} rows={6} maxLength={5000} />
      {!signedIn && (
        <div className="grid gap-4 sm:grid-cols-2">
          <p className="hint sm:col-span-2">{anon ? t.anon : t.contactHint}</p>
          <TextField name="name" label={t.name} autoComplete="name" /><TextField name="email" type="email" label={t.email} autoComplete="email" />
        </div>
      )}
      <CheckField name="faith" label={t.goodFaith} />
    </ActionForm>
  );
}
