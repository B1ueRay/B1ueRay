import { useState } from "react";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { common } from "@/i18n/common";
import { REASONS, reportsDict } from "@/i18n/reports";
import { act, type Reply } from "~/api";
import { useSession } from "~/session";
import { Btn, CheckRow, Empty, errorText, Input, Note, Screen, Select, Tap, Txt } from "~/ui";
export default function Report() {
  const p = useLocalSearchParams<{ type: string; id: string }>(), { signedIn, locale: l } = useSession(), t = reportsDict[l], [v, setV] = useState({ reason: "", details: "", name: "", email: "", faith: false }), [st, set] = useState<Reply & { busy?: boolean }>({}), f = st.fields ?? {}, anon = v.reason === "child_abuse";
  const put = (x: Partial<typeof v>) => setV({ ...v, ...x });
  const go = async () => { set({ busy: true }); try { set(await act("report", { type: p.type, id: p.id, ...v })); } catch (e) { set({ error: errorText(l, e) }); } };
  return (
    <Screen footer={st.ok ? undefined : <Btn label={t.send} busy={st.busy} onPress={() => void go()} />}>
      <Stack.Screen options={{ headerLeft: () => <Tap onPress={() => router.back()} style={{ minHeight: 44, justifyContent: "center", paddingHorizontal: 8 }}><Txt tone="via">{st.ok ? common[l].close : common[l].cancel}</Txt></Tap> }} />
      {st.ok ? <Empty icon="check" title={t.sentTitle} text={t.sentText(Number(st.data?.n))}><Btn label={common[l].close} onPress={() => router.back()} /></Empty> : <>
        <Txt>{t.intro}</Txt><Note tone="obra" icon="warn">{t.urgent}</Note>
        <Select label={t.reason} value={v.reason} options={REASONS.map((r) => ({ value: r, label: t.reasons[r] }))} onChange={(reason) => put({ reason })} error={f.reason} />
        <Input label={t.details} hint={t.detailsHint} value={v.details} onChangeText={(details) => put({ details })} multiline maxLength={5000} error={f.details} />
        {!signedIn && <><Txt size="sub" tone="mute">{anon ? t.anon : t.contactHint}</Txt><Input label={t.name} value={v.name} onChangeText={(name) => put({ name })} maxLength={100} autoComplete="name" error={f.name} /><Input label={t.email} value={v.email} onChangeText={(email) => put({ email })} keyboardType="email-address" autoCapitalize="none" autoComplete="email" error={f.email} /></>}
        <CheckRow label={t.goodFaith} value={v.faith} onChange={(faith) => put({ faith })} error={f.faith} />
        {(st.error || f.url) && <Note tone="bad" icon="warn">{st.error ?? f.url}</Note>}</>}
    </Screen>
  );
}
