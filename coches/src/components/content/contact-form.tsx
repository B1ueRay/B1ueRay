"use client";
import { useState } from "react";
import { sendContact } from "@/app/contacto/actions";
import { CONTACT_TOPICS } from "@/content/contact";
import { Field } from "@/components/ui";
import { content } from "@/i18n/content";
import { Link, useLocale } from "@/i18n/client";
import { useForm } from "./use-form";
type P = { name?: string; email?: string; demo: boolean };
export function ContactForm(p: P) {
  const [n, setN] = useState(0);
  return <Form key={n} {...p} again={() => setN(n + 1)} />;
}
function Form({ name, email, demo, again }: P & { again: () => void }) {
  const t = content[useLocale()].contact, { state, pending, err, form, aria } = useForm(sendContact);
  if (state?.ok) return <div className="note note-ok" role="status"><p className="text-lg font-extrabold">{t.sent}</p><p className="mt-1">{t.ref(String(state.data?.ref))}</p>{demo && <p className="mt-1 font-bold">{t.sentDemo}</p>}<button type="button" className="btn btn-line mt-3" onClick={again}>{t.again}</button></div>;
  return (
    <form {...form} className="panel grid gap-4">
      {state?.error && <p className="note note-bad" role="alert" tabIndex={-1} data-form-error>{state.error}</p>}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="name" label={t.name} error={err("name")}><input {...aria("name")} className="input" autoComplete="name" maxLength={100} required defaultValue={name} /></Field>
        <Field id="email" label={t.email} error={err("email")}><input {...aria("email")} type="email" className="input" autoComplete="email" maxLength={200} required defaultValue={email} /></Field>
      </div>
      <Field id="topic" label={t.topic} error={err("topic")}><select {...aria("topic")} className="input" required defaultValue=""><option value="" disabled>{t.choose}</option>{CONTACT_TOPICS.map((k) => <option key={k} value={k}>{t.topics[k]}</option>)}</select></Field>
      <Field id="message" label={t.message} hint={t.messageHint} error={err("message")}><textarea {...aria("message", true)} className="input" rows={7} maxLength={4000} required /></Field>
      <p className="hint">{t.privacy[0]} <Link href="/legal/privacidad" className="underline">{t.privacy[1]}</Link>.</p>
      <button className="btn btn-main justify-self-start" disabled={pending}>{t.send}</button>
    </form>
  );
}
