"use client";
import { useActionState, startTransition, useId, useState } from "react";
import { Link, useLocale } from "@/i18n/client";
import { common } from "@/i18n/common";
import { dealerDict } from "@/i18n/dealer";
import { Field } from "@/components/ui";
import { importCsv } from "@/actions/dealer";
export function ImportForm() {
  const l = useLocale(), t = dealerDict[l].acc, [s, go, busy] = useActionState(importCsv, null), id = useId(), [big, setBig] = useState(false);
  const rows = typeof s?.data?.errors === "string" ? s.data.errors.split("\n") : [];
  return (
    <form action={go} className="grid gap-3" onSubmit={(e) => { e.preventDefault(); const fd = new FormData(e.currentTarget); if (!big) startTransition(() => go(fd)); }}>
      <Field id={id} label={t.file} hint={t.fileHint} error={big ? t.csvErr.file : s?.fields?.file}><input id={id} name="file" type="file" accept=".csv,text/csv" className="input" onChange={(e) => setBig((e.target.files?.[0]?.size ?? 0) > 1024 * 1024)} /></Field>
      <div className="flex flex-wrap gap-3"><button className="btn btn-main" disabled={busy}>{busy ? common[l].loading : t.import}</button><a href="/cuenta/concesionario/plantilla" download className="btn btn-line">{t.template}</a></div>
      <div role="status">
        {s?.error && !busy && <p className="err">{s.error}</p>}
        {!!rows.length && !busy && <div className="note note-bad"><p className="font-bold">{t.csvAll}</p><ul className="mt-2 max-h-72 overflow-auto">{rows.map((r) => <li key={r}>{r}</li>)}</ul></div>}
        {s?.ok && !busy && <p className="note note-ok">{t.csvDone(Number(s.data?.n))} <Link href="/cuenta?estado=draft" className="font-bold underline">{t.drafts}</Link></p>}
      </div>
    </form>
  );
}
