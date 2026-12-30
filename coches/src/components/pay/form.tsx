"use client";
import { createContext, startTransition, useActionState, useContext, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useLocale } from "@/i18n/client";
import { common } from "@/i18n/common";
import { Field, type ActionState } from "@/components/ui";

type Act = (s: ActionState, fd: FormData) => Promise<ActionState>;
const Ctx = createContext<{ fields: Record<string, string>; uid: string }>({ fields: {}, uid: "" });

/**
 * Form for a server action returning ActionState. Values survive a failed submit, errors are tied to their fields
 * and the first one gets the focus. Works without JavaScript too.
 */
export function ActionForm({ action, children, submit, tone = "btn-main", done, confirm, className = "grid gap-4", hideOnDone, footer }: { action: Act; children?: ReactNode; submit: ReactNode; tone?: string; done?: ReactNode | ((d: Record<string, string | number>) => ReactNode); confirm?: string; className?: string; hideOnDone?: boolean; footer?: ReactNode }) {
  const [state, dispatch, pending] = useActionState(action, null), ref = useRef<HTMLFormElement>(null), uid = useId(), t = common[useLocale()];
  useEffect(() => { if (state?.fields) ref.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(); }, [state]);
  const ok = state?.ok && (typeof done === "function" ? done(state.data ?? {}) : (done ?? t.saved));
  if (ok && hideOnDone) return <div className="note note-ok" role="status">{ok}</div>;
  return (
    <Ctx.Provider value={{ fields: state?.fields ?? {}, uid }}>
      <form ref={ref} action={dispatch} className={className} noValidate onSubmit={(e) => {
        e.preventDefault();
        if (confirm && !window.confirm(confirm)) return;
        const fd = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter);
        startTransition(() => dispatch(fd));
      }}>
        {children}
        <div className="flex flex-wrap items-center gap-3">
          <button className={`btn ${tone}`} disabled={pending} aria-busy={pending}>{pending ? t.loading : submit}</button>
          {footer}
          <span role="status">{ok && !pending && <span className="font-bold text-ok">{ok}</span>}</span>
        </div>
        {(state?.error || state?.fields) && !pending && <p className="err" role="alert">{state.error ?? t.invalid}</p>}
      </form>
    </Ctx.Provider>
  );
}
function useField(name: string) {
  const { fields, uid } = useContext(Ctx), id = `${uid}-${name}`, error = fields[name];
  return { id, error, aria: { id, name, "aria-invalid": error ? true : undefined, "aria-describedby": `${id}-hint ${id}-err` } };
}
type Base = { name: string; label: ReactNode; hint?: ReactNode; className?: string; defaultValue?: string | number | null; required?: boolean };
export function TextField({ name, label, hint, className, defaultValue, ...p }: Base & Omit<React.ComponentProps<"input">, "name" | "defaultValue">) {
  const f = useField(name);
  return <Field id={f.id} label={label} hint={hint} error={f.error} className={className}><input className="input" {...f.aria} defaultValue={defaultValue ?? ""} {...p} /></Field>;
}
export function AreaField({ name, label, hint, className, defaultValue, ...p }: Base & Omit<React.ComponentProps<"textarea">, "name" | "defaultValue">) {
  const f = useField(name);
  return <Field id={f.id} label={label} hint={hint} error={f.error} className={className}><textarea className="input" rows={4} {...f.aria} defaultValue={defaultValue ?? ""} {...p} /></Field>;
}
export function SelectField({ name, label, hint, className, defaultValue, options, empty, required, onPick }: Base & { options: readonly (readonly [string, string])[]; empty?: string; onPick?: (v: string) => void }) {
  const f = useField(name);
  return <Field id={f.id} label={label} hint={hint} error={f.error} className={className}><select className="input" {...f.aria} defaultValue={defaultValue ?? ""} required={required} onChange={onPick && ((e) => onPick(e.target.value))}>{empty !== undefined && <option value="">{empty}</option>}{options.map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select></Field>;
}
export function CheckField({ name, label, defaultChecked }: { name: string; label: ReactNode; defaultChecked?: boolean }) {
  const f = useField(name);
  return <div><label className="check"><input type="checkbox" value="1" {...f.aria} defaultChecked={defaultChecked} /><span>{label}</span></label>{f.error && <p className="err" id={`${f.id}-err`} role="alert">{f.error}</p>}</div>;
}
/** Checks the size in the browser: the server refuses bigger bodies before our code can explain why. */
export function FileField({ name, label, hint, accept, maxBytes, tooBig }: Base & { accept: string; maxBytes: number; tooBig: string }) {
  const f = useField(name), [big, setBig] = useState(false);
  return <Field id={f.id} label={label} hint={hint} error={big ? tooBig : f.error}><input type="file" className="input" accept={accept} {...f.aria} onChange={(e) => { const x = e.target.files?.[0], b = !!x && x.size > maxBytes; setBig(b); if (b) e.target.value = ""; }} /></Field>;
}
