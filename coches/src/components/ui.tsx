import type { ReactNode } from "react";
/** Presentational helpers that work in server and client components. */
export function Field({ id, label, hint, error, children, className = "" }: { id: string; label: ReactNode; hint?: ReactNode; error?: string | null; children: ReactNode; className?: string }) {
  return (
    <div className={`field ${className}`}>
      <label htmlFor={id}>{label}</label>
      {children}
      {hint && <p className="hint" id={`${id}-hint`}>{hint}</p>}
      {error && <p className="err" id={`${id}-err`} role="alert">{error}</p>}
    </div>
  );
}
export function Empty({ title, text, children }: { title: string; text?: string; children?: ReactNode }) {
  return <div className="panel grid justify-items-start gap-3 py-8"><h2>{title}</h2>{text && <p className="max-w-[60ch] text-mute">{text}</p>}{children}</div>;
}
const badge: Record<string, [string, string, string]> = { "0": ["#0a5bb5", "#fff", "0"], ECO: ["linear-gradient(90deg,#1b8a4a 50%,#0a5bb5 50%)", "#fff", "ECO"], C: ["#1b8a4a", "#fff", "C"], B: ["#ffd21f", "#17202c", "B"] };
/** Text chip for the DGT class; deliberately not a reproduction of the official sticker. */
export function BadgeChip({ value, title }: { value: string | null; title: string }) {
  const b = value ? badge[value] : null;
  if (!b) return null;
  return <span title={title} className="inline-grid h-6 min-w-6 place-items-center rounded-full px-1.5 pt-0.5 text-xs font-extrabold" style={{ background: b[0], color: b[1] }}><span aria-hidden>{b[2]}</span><span className="sr-only">{title}</span></span>;
}
export function JsonLd({ data, nonce }: { data: unknown; nonce?: string }) {
  return <script type="application/ld+json" nonce={nonce} suppressHydrationWarning dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }} />;
}
export type ActionState = { ok?: boolean; error?: string; fields?: Record<string, string>; data?: Record<string, string | number> } | null;
