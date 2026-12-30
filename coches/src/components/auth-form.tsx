"use client";
import { useState } from "react";
import { authClient } from "@/lib/auth-client";
import { TERMS_VERSION } from "@/lib/brand";
import { Link, useLocale } from "@/i18n/client";
import { localePath } from "@/i18n";
import { authT } from "@/i18n/auth";
import { common } from "@/i18n/common";
import { Field } from "./ui";

export function AuthForm({ mode, back, google, token }: { mode: "login" | "signup" | "forgot" | "reset"; back: string; google?: boolean; token?: string }) {
  const l = useLocale(), t = authT[l], c = common[l], [err, setErr] = useState(""), [busy, setBusy] = useState(false), [done, setDone] = useState<null | string>(null);
  const target = localePath(l, back), q = back === "/cuenta" ? "" : `?volver=${encodeURIComponent(back)}`;
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault(); setErr(""); setBusy(true);
    const f = new FormData(e.currentTarget), email = String(f.get("email") ?? "").trim(), password = String(f.get("password") ?? "");
    let error: { code?: string; status?: number } | null = null;
    try {
      if (mode === "login") ({ error } = await authClient.signIn.email({ email, password, callbackURL: target }));
      else if (mode === "signup") {
        const r = await authClient.signUp.email({ email, password, name: String(f.get("name")).trim(), callbackURL: target, locale: l, termsVersion: TERMS_VERSION, marketingOptIn: f.get("marketing") === "on" } as Parameters<typeof authClient.signUp.email>[0]);
        error = r.error;
        if (!error && !r.data?.token) { setDone("mail"); return; }
      } else if (mode === "forgot") { ({ error } = await authClient.requestPasswordReset({ email, redirectTo: localePath(l, "/nueva-contrasena") })); if (!error || error.status !== 429) { setDone("sent"); return; } }
      else { ({ error } = await authClient.resetPassword({ newPassword: password, token: token! })); if (!error) { setDone("changed"); return; } }
      // Full navigation so every server component sees the new session
      if (!error) { window.location.assign(target); return; }
      setErr(error.status === 429 ? c.tooMany : error.code === "ACCOUNT_BLOCKED" ? t.blocked : error.code === "EMAIL_NOT_VERIFIED" ? t.notVerified : error.code === "INVALID_EMAIL_OR_PASSWORD" ? t.bad : error.code?.startsWith("USER_ALREADY_EXISTS") ? t.exists : error.code === "INVALID_TOKEN" ? t.expired : error.code === "PASSWORD_TOO_SHORT" ? t.passHint : c.error);
    } catch { setErr(c.error); } finally { setBusy(false); }
  }
  if (done) return <div className="note note-ok grid gap-2" role="status">{done === "mail" ? <><h2>{t.checkMail}</h2><p>{t.checkMailX}</p></> : <p>{done === "sent" ? t.resetSent : t.changed}</p>}{done === "changed" && <Link href="/entrar" className="btn btn-main justify-self-start">{t.login}</Link>}</div>;
  return (
    <form onSubmit={submit} className="panel grid gap-4">
      {google && (mode === "login") && <button type="button" className="btn btn-line" onClick={() => authClient.signIn.social({ provider: "google", callbackURL: target })}>{t.google}</button>}
      {mode === "forgot" && <p>{t.resetX}</p>}
      {mode === "signup" && <Field id="name" label={t.name} hint={t.nameHint}><input id="name" name="name" className="input" required minLength={2} maxLength={60} autoComplete="name" /></Field>}
      {mode !== "reset" && <Field id="email" label={t.email}><input id="email" name="email" type="email" className="input" required autoComplete="email" /></Field>}
      {mode !== "forgot" && <Field id="password" label={mode === "reset" ? t.newT : t.password} hint={mode === "login" ? undefined : t.passHint}><input id="password" name="password" type="password" className="input" required minLength={mode === "login" ? 1 : 10} maxLength={128} autoComplete={mode === "login" ? "current-password" : "new-password"} /></Field>}
      {mode === "signup" && <div className="grid gap-2">
        <label className="check"><input type="checkbox" required name="adult" /><span>{t.adult}</span></label>
        <label className="check"><input type="checkbox" required name="terms" /><span>{t.terms[0]} <Link href="/legal/condiciones" target="_blank" className="text-via underline">{t.terms[1]}</Link> {t.terms[2]} <Link href="/legal/privacidad" target="_blank" className="text-via underline">{t.terms[3]}</Link>{t.terms[4]}</span></label>
        <label className="check"><input type="checkbox" name="marketing" /><span>{t.marketing}</span></label></div>}
      {err && <p className="err" role="alert">{err}</p>}
      <button className="btn btn-main" disabled={busy}>{mode === "login" ? t.login : mode === "signup" ? t.signup : mode === "forgot" ? t.sendLink : t.change}</button>
      {mode === "login" && <><Link href="/recuperar" className="text-via underline">{t.forgot}</Link><p>{t.noAccount} <Link href={`/registro${q}`} className="font-bold text-via underline">{t.signup}</Link></p></>}
      {mode === "signup" && <p>{t.hasAccount} <Link href={`/entrar${q}`} className="font-bold text-via underline">{t.login}</Link></p>}
    </form>
  );
}
