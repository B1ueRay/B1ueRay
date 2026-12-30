"use client";
import { startTransition, useActionState, useEffect, useRef, type FormEvent } from "react";
import type { ActionState } from "@/components/ui";
/** Server action form that keeps what was typed when validation fails and moves focus to the first wrong field. */
export function useForm(action: (s: ActionState, f: FormData) => Promise<ActionState>) {
  const [state, run, pending] = useActionState(action, null), ref = useRef<HTMLFormElement>(null);
  useEffect(() => { if (state?.error) (ref.current?.querySelector<HTMLElement>('[aria-invalid="true"]') ?? ref.current?.querySelector<HTMLElement>("[data-form-error]"))?.focus(); }, [state]);
  const err = (n: string) => state?.fields?.[n];
  return {
    state, pending, err,
    form: { ref, action: run, noValidate: true, onSubmit: (e: FormEvent<HTMLFormElement>) => { e.preventDefault(); const f = new FormData(e.currentTarget); startTransition(() => run(f)); } },
    /** Props that tie an input to its error and hint. */
    aria: (n: string, hint = false) => ({ id: n, name: n, "aria-invalid": err(n) ? true : undefined, "aria-describedby": [hint && `${n}-hint`, err(n) && `${n}-err`].filter(Boolean).join(" ") || undefined }),
  };
}
