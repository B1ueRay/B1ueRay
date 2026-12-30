"use client";
import { useActionState, useEffect } from "react";
import { changePassword, deleteAccount, saveProfile } from "@/actions/account";
import { Field, type ActionState } from "@/components/ui";
import { PROVINCES } from "@/data/provinces";
import { isLocale, LOCALE_NAMES, LOCALES, localePath } from "@/i18n";
import { account } from "@/i18n/account";
import { useLocale } from "@/i18n/client";

export type ProfileData = { name: string; email: string; phone: string; province: string; locale: string; emailMessages: boolean; emailAlerts: boolean; marketingOptIn: boolean };
const aria = (id: string, s: ActionState, hint = false) => ({ "aria-invalid": !!s?.fields?.[id], "aria-describedby": [hint && `${id}-hint`, s?.fields?.[id] && `${id}-err`].filter(Boolean).join(" ") || undefined });
const Note = ({ s, ok }: { s: ActionState; ok: string }) => <div role="status">{s?.ok ? <p className="note note-ok">{ok}</p> : s?.error ? <p className="note note-bad">{s.error}</p> : null}</div>;

export function ProfileForm({ data: d }: { data: ProfileData }) {
  const l = useLocale(), t = account[l].profile, [s, go, p] = useActionState(saveProfile, null), next = s?.data?.locale;
  // A full load: the root layout holds the language and is not rendered again on a client navigation
  useEffect(() => { if (s?.ok && isLocale(next) && next !== l) window.location.assign(localePath(next, "/cuenta/perfil")); }, [s, next, l]);
  // Controlled by `key`: after a save the server sends the stored values, and React would otherwise reset the form to old defaults
  return (
    <form action={go} className="panel grid gap-4" key={JSON.stringify(d)} noValidate>
      <h2>{t.data}</h2>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="name" label={t.name} hint={t.nameHint} error={s?.fields?.name}><input id="name" name="name" className="input" defaultValue={d.name} autoComplete="name" maxLength={60} required {...aria("name", s, true)} /></Field>
        <Field id="email" label={t.email} hint={t.emailHint}><input id="email" className="input !bg-field" value={d.email} readOnly aria-describedby="email-hint" /></Field>
        <Field id="phone" label={t.phone} hint={t.phoneHint} error={s?.fields?.phone}><input id="phone" name="phone" type="tel" className="input" defaultValue={d.phone} autoComplete="tel" {...aria("phone", s, true)} /></Field>
        <Field id="province" label={t.province} error={s?.fields?.province}><select id="province" name="province" className="input" defaultValue={d.province}><option value="">{t.noProvince}</option>{PROVINCES.map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select></Field>
        <Field id="locale" label={t.locale} error={s?.fields?.locale}><select id="locale" name="locale" className="input" defaultValue={d.locale}>{LOCALES.map((x) => <option key={x} value={x} lang={x}>{LOCALE_NAMES[x]}</option>)}</select></Field>
      </div>
      <fieldset className="grid gap-2"><legend className="mb-1 font-bold">{t.mails}</legend>
        {([["emailMessages", t.mMessages], ["emailAlerts", t.mAlerts], ["marketingOptIn", t.mMarketing]] as const).map(([k, n]) => <label key={k} className="check"><input type="checkbox" name={k} defaultChecked={d[k]} /><span>{n}</span></label>)}
        <p className="hint">{t.mNote}</p>
      </fieldset>
      <Note s={s} ok={t.saved} /><button className="btn btn-main justify-self-start" disabled={p}>{t.save}</button>
    </form>
  );
}
export function PasswordForm() {
  const t = account[useLocale()].profile, [s, go, p] = useActionState(changePassword, null);
  return (
    <form action={go} className="grid max-w-md gap-4">
      <Field id="current" label={t.current} error={s?.fields?.current}><input id="current" name="current" type="password" autoComplete="current-password" required className="input" {...aria("current", s)} /></Field>
      <Field id="next" label={t.next} hint={t.nextHint} error={s?.fields?.next}><input id="next" name="next" type="password" autoComplete="new-password" minLength={10} maxLength={128} required className="input" {...aria("next", s, true)} /></Field>
      <Note s={s} ok={t.changed} /><button className="btn btn-line justify-self-start" disabled={p}>{t.change}</button>
    </form>
  );
}
export function DeleteForm({ email, password }: { email: string; password: boolean }) {
  const t = account[useLocale()].profile, [s, go, p] = useActionState(deleteAccount, null);
  return (
    <form action={go} className="grid max-w-md gap-4">
      <Field id="confirm" label={password ? t.deletePass : t.deleteType(email)} error={s?.fields?.confirm}><input id="confirm" name="confirm" type={password ? "password" : "text"} autoComplete={password ? "current-password" : "off"} required className="input" {...aria("confirm", s)} /></Field>
      {s?.error && !s.fields && <p className="err" role="alert">{s.error}</p>}
      <button className="btn btn-bad justify-self-start" disabled={p}>{t.deleteGo}</button>
    </form>
  );
}
