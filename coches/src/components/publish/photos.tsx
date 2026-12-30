"use client";
import { useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Camera, EyeOff, ImagePlus, RotateCw, Star, Trash2, X } from "lucide-react";
import type { Photo } from "@/db/schema";
import { useLocale } from "@/i18n/client";
import { common } from "@/i18n/common";
import { publish } from "@/i18n/publish";
import { MAX_PHOTOS } from "@/lib/listing-rules";
import { media } from "@/lib/media";
import { PlateDialog } from "./plate-dialog";

type Job = { key: number; file: File; pct: number; error?: string; final?: boolean };
const TYPES = "image/jpeg,image/png,image/webp", MAX = 15 * 1024 * 1024;
let n = 0;
/** XHR because fetch cannot report upload progress. */
const upload = (id: number, file: File, onPct: (n: number) => void) => new Promise<{ photo?: Photo; status?: string; error?: string }>((done) => {
  const x = new XMLHttpRequest(), fd = new FormData();
  fd.set("file", file); x.open("POST", `/api/listings/${id}/photos`); x.responseType = "json";
  x.upload.onprogress = (e) => e.lengthComputable && onPct(Math.round((e.loaded / e.total) * 100));
  x.onload = () => done(x.status === 201 ? x.response : { error: x.status === 413 ? "tooBig" : x.status === 429 ? "tooMany" : x.response?.error ?? "failed" });
  x.onerror = () => done({ error: "failed" }); x.send(fd);
});
export function Photos({ id, photos, onChange, onStatus }: { id: number; photos: Photo[]; onChange: (f: (p: Photo[]) => Photo[]) => void; onStatus: (s: string) => void }) {
  const l = useLocale(), t = publish[l], [jobs, setJobs] = useState<Job[]>([]), [err, setErr] = useState(""), [over, setOver] = useState(false), [plate, setPlate] = useState<Photo | null>(null), [drag, setDrag] = useState<number | null>(null);
  const pick = useRef<HTMLInputElement>(null), cam = useRef<HTMLInputElement>(null), chain = useRef<Promise<void>>(Promise.resolve()), list = useRef<HTMLUListElement>(null);
  const say = (e?: string) => (e === "tooMany" ? common[l].tooMany : e === "tooBig" ? t.up.tooBig : e === "type" ? t.up.type : e === "many" ? t.up.many(MAX_PHOTOS) : e === "last" ? t.up.last : t.up.failed);
  const edit = (k: number, v: Partial<Job>) => setJobs((j) => j.map((x) => (x.key === k ? { ...x, ...v } : x)));
  // One at a time keeps the order the person chose and works on a slow phone connection
  const run = (job: Job) => { chain.current = chain.current.then(async () => {
    const r = await upload(id, job.file, (pct) => edit(job.key, { pct }));
    if (r.photo) { const p = r.photo; onChange((x) => [...x, p]); setJobs((j) => j.filter((x) => x.key !== job.key)); onStatus(r.status!); } else edit(job.key, { error: say(r.error), pct: 0, final: r.error === "type" || r.error === "tooBig" || r.error === "many" });
  }); };
  const add = (files: FileList | null) => {
    const room = MAX_PHOTOS - photos.length - jobs.length, all = [...(files ?? [])], next = all.slice(0, Math.max(0, room)).map((file): Job => ({ key: ++n, file, pct: 0, final: true, error: file.size > MAX ? t.up.tooBig : !TYPES.includes(file.type || "-") ? t.up.type : undefined }));
    setErr(all.length > room ? t.up.many(MAX_PHOTOS) : ""); setJobs((j) => [...j, ...next]); next.filter((j) => !j.error).forEach(run);
    if (pick.current) pick.current.value = ""; if (cam.current) cam.current.value = "";
  };
  const call = async (path: string, method: string, body?: unknown) => { setErr(""); try { const r = await fetch(`/api/listings/${id}/photos${path}`, { method, headers: body ? { "content-type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined }); const j = await r.json(); if (!r.ok) { setErr(say(r.status === 429 ? "tooMany" : j.error)); return null; } return j; } catch { setErr(say()); return null; } };
  const move = async (from: number, to: number, focus?: string) => {
    if (to < 0 || to >= photos.length || from === to) return;
    const old = photos, next = [...photos]; next.splice(to, 0, ...next.splice(from, 1)); onChange(() => next);
    if (focus) requestAnimationFrame(() => { const li = list.current?.children[to]; (li?.querySelector<HTMLButtonElement>(`[data-b=${focus}]:not(:disabled)`) ?? li?.querySelector("button"))?.focus(); });
    if (!(await call("", "PATCH", { order: next.map((p) => p.id) }))) onChange(() => old);
  };
  const remove = async (p: Photo) => { const r = await call(`/${p.id}`, "DELETE"); if (r) { onChange((x) => x.filter((y) => y.id !== p.id)); onStatus(r.status); } };
  const b = "grid h-11 w-full place-items-center rounded hover:bg-field disabled:opacity-30";
  return (
    <div className="grid gap-4">
      <div onDragOver={(e) => { if (e.dataTransfer.types.includes("Files")) { e.preventDefault(); setOver(true); } }} onDragLeave={() => setOver(false)} onDrop={(e) => { if (e.dataTransfer.files.length) { e.preventDefault(); setOver(false); add(e.dataTransfer.files); } }} className={`grid justify-items-center gap-3 rounded-box border-2 border-dashed p-5 text-center ${over ? "border-via bg-via-soft" : "border-[#8b97a5]"}`}>
        <div className="flex flex-wrap justify-center gap-2"><button type="button" className="btn btn-main" onClick={() => pick.current?.click()}><ImagePlus size={20} aria-hidden />{t.addPhotos}</button><button type="button" className="btn btn-line pointer-fine:hidden" onClick={() => cam.current?.click()}><Camera size={20} aria-hidden />{t.takePhoto}</button></div>
        <p className="hidden text-mute pointer-fine:block">{t.dropHere}</p><p className="hint">{t.photosHint(MAX_PHOTOS)}</p>
        <input ref={pick} type="file" accept={TYPES} multiple className="sr-only" tabIndex={-1} aria-hidden onChange={(e) => add(e.target.files)} />
        <input ref={cam} type="file" accept="image/*" capture="environment" className="sr-only" tabIndex={-1} aria-hidden onChange={(e) => add(e.target.files)} />
      </div>
      {!photos.length && <p>{t.photoTips}</p>}<p className="note">{t.plateTip}</p>
      {err && <p className="err" role="alert">{err}</p>}
      {jobs.length > 0 && <ul className="grid gap-2" aria-live="polite">{jobs.map((j) => <li key={j.key} className="flex items-center gap-3 rounded border border-line p-2"><div className="min-w-0 flex-1"><p className="truncate text-sm">{j.error ? j.file.name : t.uploading(j.file.name)}</p>{j.error ? <p className="err">{j.error}</p> : <progress value={j.pct} max={100} aria-label={j.file.name} className="h-2 w-full accent-via" />}</div>{j.error && <>{!j.final && <button type="button" className="grid h-11 w-11 place-items-center rounded hover:bg-field" aria-label={`${t.up.retry}: ${j.file.name}`} onClick={() => { edit(j.key, { error: undefined, pct: 0 }); run(j); }}><RotateCw size={19} aria-hidden /></button>}<button type="button" className="grid h-11 w-11 place-items-center rounded hover:bg-field" aria-label={`${common[l].close}: ${j.file.name}`} onClick={() => setJobs((x) => x.filter((y) => y.key !== j.key))}><X size={19} aria-hidden /></button></>}</li>)}</ul>}
      {photos.length > 1 && <p className="hint">{t.reorderHelp}</p>}
      <ul ref={list} className="grid grid-cols-2 gap-3 md:grid-cols-3">
        {photos.map((p, i) => (
          <li key={p.id} draggable onDragStart={(e) => { setDrag(i); e.dataTransfer.effectAllowed = "move"; }} onDragEnd={() => setDrag(null)} onDragOver={(e) => { if (drag !== null) e.preventDefault(); }} onDrop={(e) => { if (drag !== null) { e.preventDefault(); void move(drag, i); setDrag(null); } }} className={`overflow-hidden rounded-box border-2 bg-paper ${drag === i ? "opacity-50" : ""} ${i ? "border-line" : "border-via"}`}>
            <div className="relative cursor-grab">{/* eslint-disable-next-line @next/next/no-img-element */}<img src={media(p.key)} alt={t.photoN(i + 1)} draggable={false} className="aspect-[4/3] w-full bg-field object-contain" />{i === 0 && <span className="tag absolute left-2 top-2 !bg-via text-white">{t.cover}</span>}</div>
            <div className="grid grid-cols-2 sm:grid-cols-4" role="group" aria-label={t.photoN(i + 1)}>
              <button type="button" data-b="back" className={b} disabled={i === 0} aria-label={`${t.moveBack}, ${t.photoN(i + 1)}`} title={t.moveBack} onClick={() => void move(i, i - 1, "back")}><ArrowLeft size={19} aria-hidden /></button>
              <button type="button" data-b="on" className={b} disabled={i === photos.length - 1} aria-label={`${t.moveOn}, ${t.photoN(i + 1)}`} title={t.moveOn} onClick={() => void move(i, i + 1, "on")}><ArrowRight size={19} aria-hidden /></button>
              <button type="button" className={b} disabled={i === 0} aria-label={`${t.makeCover}, ${t.photoN(i + 1)}`} title={t.makeCover} onClick={() => void move(i, 0)}><Star size={19} aria-hidden /></button>
              <button type="button" className={`${b} text-bad`} aria-label={`${t.deletePhoto}, ${t.photoN(i + 1)}`} title={t.deletePhoto} onClick={() => void remove(p)}><Trash2 size={19} aria-hidden /></button>
            </div>
            <button type="button" className="flex min-h-11 w-full items-center justify-center gap-1.5 border-t border-line px-1 text-sm font-bold hover:bg-field" onClick={() => setPlate(p)}><EyeOff size={17} aria-hidden className="flex-none" />{t.hidePlate}</button>
          </li>
        ))}
      </ul>
      {plate && <PlateDialog photo={plate} close={() => setPlate(null)} apply={async (a) => { const r = await call(`/${plate.id}`, "POST", a); if (r) onChange((x) => x.map((y) => (y.id === r.photo.id ? r.photo : y))); setPlate(null); }} />}
    </div>
  );
}
