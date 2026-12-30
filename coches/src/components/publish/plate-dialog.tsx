"use client";
import { useEffect, useRef, useState } from "react";
import type { Photo } from "@/db/schema";
import { useLocale } from "@/i18n/client";
import { common } from "@/i18n/common";
import { publish } from "@/i18n/publish";
import { media } from "@/lib/media";
type Area = { x: number; y: number; w: number; h: number };
const clamp = (n: number, a = 0, b = 1) => Math.min(b, Math.max(a, n));
/** Draw a rectangle over the plate with a finger, a mouse or the arrow keys. Coordinates are fractions of the photo. */
export function PlateDialog({ photo, close, apply }: { photo: Photo; close: () => void; apply: (a: Area) => Promise<void> }) {
  const l = useLocale(), t = publish[l], d = useRef<HTMLDialogElement>(null), from = useRef<{ x: number; y: number } | null>(null), [a, setA] = useState<Area>({ x: 0.38, y: 0.62, w: 0.24, h: 0.08 }), [busy, setBusy] = useState(false);
  useEffect(() => { d.current?.showModal(); }, []);
  const at = (e: React.PointerEvent) => { const r = e.currentTarget.getBoundingClientRect(); return { x: clamp((e.clientX - r.left) / r.width), y: clamp((e.clientY - r.top) / r.height) }; };
  const draw = (e: React.PointerEvent) => { const f = from.current; if (!f) return; const p = at(e); setA({ x: Math.min(f.x, p.x), y: Math.min(f.y, p.y), w: Math.max(0.01, Math.abs(p.x - f.x)), h: Math.max(0.01, Math.abs(p.y - f.y)) }); };
  const key = (e: React.KeyboardEvent) => {
    const k = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (!k) return;
    e.preventDefault(); const s = 0.01;
    setA((v) => (e.shiftKey ? { ...v, w: clamp(v.w + k[0] * s, 0.02, 1 - v.x), h: clamp(v.h + k[1] * s, 0.02, 1 - v.y) } : { ...v, x: clamp(v.x + k[0] * s, 0, 1 - v.w), y: clamp(v.y + k[1] * s, 0, 1 - v.h) }));
  };
  const pc = (n: number) => `${n * 100}%`;
  return (
    <dialog ref={d} onClose={close} aria-label={t.plateTitle} className="m-auto max-h-[96dvh] w-[min(860px,96vw)] overflow-y-auto rounded-box p-4 backdrop:bg-ink/60">
      <h2>{t.plateTitle}</h2><p className="mb-3 mt-1">{t.plateHelp}</p>
      <div className="flex justify-center"><div className="relative touch-none select-none" onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); from.current = at(e); }} onPointerMove={draw} onPointerUp={() => { from.current = null; }} onPointerCancel={() => { from.current = null; }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={media(photo.key, "l")} alt="" draggable={false} width={photo.width} height={photo.height} className="block h-auto max-h-[60dvh] w-auto max-w-full" />
        <div tabIndex={0} role="application" aria-label={t.plateBox} onKeyDown={key} className="absolute border-3 border-obra bg-ink/70" style={{ left: pc(a.x), top: pc(a.y), width: pc(a.w), height: pc(a.h) }} />
      </div></div>
      <p className="hint my-3">{t.platePerm}</p>
      <div className="flex flex-wrap gap-2"><button type="button" className="btn btn-main" disabled={busy} onClick={async () => { setBusy(true); await apply(a); setBusy(false); }}>{busy ? common[l].loading : t.plateApply}</button><button type="button" className="btn btn-text" onClick={() => d.current?.close()}>{common[l].cancel}</button></div>
    </dialog>
  );
}
