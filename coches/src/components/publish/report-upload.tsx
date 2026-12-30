"use client";
import { useRef, useState } from "react";
import { FileText } from "lucide-react";
import { useLocale } from "@/i18n/client";
import { common } from "@/i18n/common";
import { publish } from "@/i18n/publish";
export function ReportUpload({ id, status }: { id: number; status: string }) {
  const l = useLocale(), t = publish[l], [st, setSt] = useState(status as keyof typeof t.reportStatus), [err, setErr] = useState(""), [busy, setBusy] = useState(false), f = useRef<HTMLInputElement>(null);
  const send = async (file?: File) => {
    if (!file) return;
    setErr("");
    if (file.size > 5 * 1024 * 1024) { setErr(t.up.pdf); return; }
    setBusy(true);
    try {
      const fd = new FormData(); fd.set("file", file);
      const r = await fetch(`/api/listings/${id}/report`, { method: "POST", body: fd });
      if (r.ok) setSt("pending"); else setErr(r.status === 415 ? t.up.pdf : r.status === 429 ? common[l].tooMany : t.up.failed);
    } catch { setErr(t.up.failed); } finally { setBusy(false); if (f.current) f.current.value = ""; }
  };
  return (
    <section className="grid justify-items-start gap-2 rounded-box border border-line p-4">
      <h3 className="flex flex-wrap items-center gap-2"><FileText size={20} aria-hidden />{t.reportTitle}<span className="font-normal text-mute">({t.optional})</span><span role="status" className={`tag ${st === "verified" ? "tag-ok" : st === "rejected" ? "tag-bad" : st === "pending" ? "tag-via" : ""}`}>{t.reportStatus[st]}</span></h3>
      <p>{t.reportText} <a href="https://sede.dgt.gob.es/es/vehiculos/informacion-de-vehiculos/informe-de-un-vehiculo/" target="_blank" rel="noopener" className="underline">{t.reportGet}</a></p>
      <input ref={f} type="file" accept="application/pdf" className="sr-only" tabIndex={-1} aria-hidden onChange={(e) => void send(e.target.files?.[0])} />
      <button type="button" className="btn btn-line" disabled={busy} onClick={() => f.current?.click()}>{busy ? common[l].loading : st === "none" ? t.reportUpload : t.reportReplace}</button>
      {err && <p className="err" role="alert">{err}</p>}
    </section>
  );
}
