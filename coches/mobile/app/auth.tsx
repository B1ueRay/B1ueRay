import { useRef, useState } from "react";
import { View, type TextInput } from "react-native";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { authT } from "@/i18n/auth";
import { common } from "@/i18n/common";
import { localePath } from "@/i18n";
import { TERMS_VERSION } from "@/lib/brand";
import { ApiError, authCall } from "~/api";
import { useSession } from "~/session";
import { Btn, CheckRow, Empty, errorText, Input, Note, Screen, Tap, Txt } from "~/ui";

type Mode = "login" | "signup" | "forgot";
export default function Auth() {
  const p = useLocalSearchParams<{ mode?: Mode; next?: string }>(), { locale: l, begin } = useSession(), t = authT[l], c = common[l], pass = useRef<React.ComponentRef<typeof TextInput>>(null), mail = useRef<React.ComponentRef<typeof TextInput>>(null);
  const [mode, setMode] = useState<Mode>(p.mode ?? "login"), [name, setName] = useState(""), [email, setEmail] = useState(""), [password, setPassword] = useState(""), [adult, setAdult] = useState(false), [terms, setTerms] = useState(false), [news, setNews] = useState(false), [err, setErr] = useState(""), [busy, setBusy] = useState(false), [done, setDone] = useState<"mail" | "sent" | null>(null), [tried, setTried] = useState(false);
  const bad = { name: mode === "signup" && name.trim().length < 2, email: !/^\S+@\S+\.\S+$/.test(email.trim()), password: mode !== "forgot" && password.length < (mode === "signup" ? 10 : 1), adult: mode === "signup" && !adult, terms: mode === "signup" && !terms }, swap = (m: Mode) => { setMode(m); setErr(""); setTried(false); };
  const go = async () => {
    setTried(true); setErr("");
    if (Object.values(bad).some(Boolean)) return;
    setBusy(true);
    try {
      const mailTo = email.trim().toLowerCase();
      if (mode === "forgot") { await authCall("request-password-reset", { email: mailTo, redirectTo: localePath(l, "/nueva-contrasena") }); setDone("sent"); return; }
      const r = mode === "login" ? await authCall("sign-in/email", { email: mailTo, password }) : await authCall("sign-up/email", { email: mailTo, password, name: name.trim(), locale: l, termsVersion: TERMS_VERSION, marketingOptIn: news, callbackURL: localePath(l, "/cuenta") });
      if (!r.token) { setDone("mail"); return; }
      await begin(r.token);
      if (p.next) router.replace(p.next as never); else if (router.canGoBack()) router.back(); else router.replace("/");
    } catch (e) {
      const x = e as ApiError, k = x.code ?? "";
      setErr(x.status === 429 || x.status === 0 ? errorText(l, x) : k === "ACCOUNT_BLOCKED" ? t.blocked : k === "EMAIL_NOT_VERIFIED" ? t.notVerified : k === "INVALID_EMAIL_OR_PASSWORD" ? t.bad : k.startsWith("USER_ALREADY_EXISTS") ? t.exists : c.error);
    } finally { setBusy(false); }
  };
  const link = (label: string, onPress: () => void) => <Tap onPress={onPress} style={{ minHeight: 44, justifyContent: "center" }}><Txt bold tone="via">{label}</Txt></Tap>;
  return (
    <Screen>
      <Stack.Screen options={{ title: mode === "login" ? t.login : mode === "signup" ? t.signup : t.resetT, headerLeft: () => <Tap onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))} style={{ minHeight: 44, justifyContent: "center", paddingHorizontal: 8 }}><Txt tone="via">{c.cancel}</Txt></Tap> }} />
      {done ? <Empty icon="check" title={done === "mail" ? t.checkMail : t.resetT} text={done === "mail" ? t.checkMailX : t.resetSent}><Btn label={t.login} onPress={() => { setDone(null); swap("login"); }} /></Empty> : <>
        {mode === "forgot" && <Txt>{t.resetX}</Txt>}
        {mode === "signup" && <Input label={t.name} hint={t.nameHint} value={name} onChangeText={setName} maxLength={60} autoComplete="name" textContentType="name" returnKeyType="next" submitBehavior="submit" onSubmitEditing={() => mail.current?.focus()} error={tried && bad.name ? c.required : undefined} />}
        <Input inputRef={mail} label={t.email} value={email} onChangeText={setEmail} autoCapitalize="none" autoCorrect={false} keyboardType="email-address" autoComplete="email" textContentType={mode === "login" ? "username" : "emailAddress"} returnKeyType={mode === "forgot" ? "send" : "next"} submitBehavior={mode === "forgot" ? undefined : "submit"} onSubmitEditing={() => (mode === "forgot" ? void go() : pass.current?.focus())} error={tried && bad.email ? c.required : undefined} />
        {mode !== "forgot" && <Input inputRef={pass} label={t.password} hint={mode === "signup" ? t.passHint : undefined} value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" maxLength={128} autoComplete={mode === "login" ? "current-password" : "new-password"} textContentType={mode === "login" ? "password" : "newPassword"} returnKeyType="go" onSubmitEditing={() => void go()} error={tried && bad.password ? (mode === "signup" ? t.passHint : c.required) : undefined} />}
        {mode === "signup" && <View>
          <CheckRow label={t.adult} value={adult} onChange={setAdult} error={tried && bad.adult ? c.required : undefined} />
          <CheckRow label={t.terms.join(" ")} value={terms} onChange={setTerms} error={tried && bad.terms ? c.required : undefined}><Txt size="sub">{t.terms[0]} <Txt size="sub" tone="via" accessibilityRole="link" onPress={() => router.push("/legal/condiciones")} style={{ textDecorationLine: "underline" }}>{t.terms[1]}</Txt> {t.terms[2]} <Txt size="sub" tone="via" accessibilityRole="link" onPress={() => router.push("/legal/privacidad")} style={{ textDecorationLine: "underline" }}>{t.terms[3]}</Txt>{t.terms[4]}</Txt></CheckRow>
          <CheckRow label={t.marketing} value={news} onChange={setNews} />
        </View>}
        {!!err && <Note tone="bad" icon="warn">{err}</Note>}
        <Btn label={mode === "login" ? t.login : mode === "signup" ? t.signup : t.sendLink} busy={busy} onPress={() => void go()} />
        <View style={{ alignItems: "center" }}>
          {mode === "login" && link(t.forgot, () => swap("forgot"))}
          {mode === "login" ? link(`${t.noAccount} ${t.signup}`, () => swap("signup")) : link(`${t.hasAccount} ${t.login}`, () => swap("login"))}
        </View></>}
    </Screen>
  );
}
