import { useEffect, useState } from "react";
import { PROVINCES } from "@/data/provinces";
import { account } from "@/i18n/account";
import { common } from "@/i18n/common";
import { act, type Reply } from "~/api";
import { Btn, errorText, Group, Input, Loading, Note, Screen, Select, Toggle, useSignedIn } from "~/ui";
export default function Profile() {
  const { me, locale: l, refresh } = useSignedIn(), t = account[l].profile, [v, setV] = useState(me), [st, set] = useState<Reply & { busy?: boolean }>({});
  useEffect(() => { if (me && !v) setV(me); }, [me, v]);
  if (!v) return <Loading />;
  const put = (x: Partial<typeof v>) => { setV({ ...v, ...x }); set({}); };
  const go = async () => { set({ busy: true }); try { const r = await act("profile", { name: v.name, phone: v.phone ?? "", province: v.province ?? "", locale: l, emailMessages: v.emailMessages, emailAlerts: v.emailAlerts, marketingOptIn: v.marketingOptIn }); set(r); if (r.ok) await refresh(); } catch (e) { set({ error: errorText(l, e) }); } };
  return (
    <Screen footer={<Btn label={t.save} busy={st.busy} onPress={() => void go()} />}>
      <Input label={t.name} hint={t.nameHint} value={v.name} onChangeText={(name) => put({ name })} maxLength={60} autoComplete="name" textContentType="name" error={st.fields?.name} />
      <Input label={t.email} hint={t.emailHint} value={v.email} editable={false} style={{ opacity: 0.6 }} />
      <Input label={t.phone} hint={t.phoneHint} value={v.phone ?? ""} onChangeText={(phone) => put({ phone })} keyboardType="phone-pad" autoComplete="tel" textContentType="telephoneNumber" error={st.fields?.phone} />
      <Select label={t.province} value={v.province ?? ""} any={t.noProvince} options={PROVINCES.map((p) => ({ value: p[0], label: p[1] }))} onChange={(province) => put({ province: province || null })} error={st.fields?.province} />
      <Group title={t.mails}><Toggle label={t.mMessages} value={v.emailMessages} onChange={(emailMessages) => put({ emailMessages })} /><Toggle label={t.mAlerts} value={v.emailAlerts} onChange={(emailAlerts) => put({ emailAlerts })} /><Toggle label={t.mMarketing} last value={v.marketingOptIn} onChange={(marketingOptIn) => put({ marketingOptIn })} /></Group>
      {st.ok && <Note tone="ok" icon="check">{t.saved}</Note>}{st.error && <Note tone="bad" icon="warn">{st.error || common[l].error}</Note>}
    </Screen>
  );
}
