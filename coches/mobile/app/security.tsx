import { useState } from "react";
import { Share, View } from "react-native";
import { router } from "expo-router";
import { account } from "@/i18n/account";
import { common } from "@/i18n/common";
import { Alert } from "~/alert";
import { act, get, type Reply } from "~/api";
import { forgetPush } from "~/push";
import { app } from "~/strings";
import { Btn, errorText, H, Input, Note, Screen, Txt, useSignedIn } from "~/ui";
type St = Reply & { busy?: boolean };
export default function Security() {
  const s = useSignedIn(), l = s.locale, t = account[l].profile, a = app[l], [cur, setCur] = useState(""), [next, setNext] = useState(""), [pw, setPw] = useState<St>({}), [conf, setConf] = useState(""), [del, setDel] = useState<St>({}), [ex, setEx] = useState(false);
  const change = async () => { setPw({ busy: true }); try { const r = await act("password", { current: cur, next }); setPw(r); if (r.ok) { setCur(""); setNext(""); } } catch (e) { setPw({ error: errorText(l, e) }); } };
  const download = async () => { setEx(true); try { await Share.share({ message: JSON.stringify(await get("export"), null, 2) }); } catch (e) { if ((e as { status?: number }).status !== undefined) Alert.alert(errorText(l, e)); } finally { setEx(false); } };
  const erase = async () => {
    setDel({ busy: true });
    try { await forgetPush().catch(() => {}); const r = await act("account.delete", { confirm: conf }); if (!r.ok) { setDel(r); return; } await s.signOut(false); router.dismissAll(); } catch (e) { setDel({ error: errorText(l, e) }); }
  };
  return (
    <Screen>
      <View style={{ gap: 14 }}><H>{t.password}</H>
        <Input label={t.current} value={cur} onChangeText={setCur} secureTextEntry autoCapitalize="none" autoComplete="current-password" textContentType="password" error={pw.fields?.current} />
        <Input label={t.next} hint={t.nextHint} value={next} onChangeText={setNext} secureTextEntry autoCapitalize="none" autoComplete="new-password" textContentType="newPassword" error={pw.fields?.next} />
        {pw.ok && <Note tone="ok" icon="check">{t.changed}</Note>}{pw.error && !pw.fields && <Note tone="bad" icon="warn">{pw.error}</Note>}
        <Btn label={t.change} busy={pw.busy} disabled={!cur || !next} onPress={() => void change()} /></View>
      <View style={{ gap: 10, marginTop: 14 }}><H>{t.export}</H><Txt tone="mute">{t.exportText}</Txt><Btn kind="line" label={t.exportGo} busy={ex} onPress={() => void download()} /></View>
      <View style={{ gap: 12, marginTop: 14 }}><H>{t.delete}</H><Txt tone="mute">{t.deleteText}</Txt>
        <Input label={t.deletePass} value={conf} onChangeText={setConf} secureTextEntry autoCapitalize="none" autoComplete="current-password" textContentType="password" error={del.fields?.confirm} />
        {del.error && !del.fields && <Note tone="bad" icon="warn">{del.error}</Note>}
        <Btn kind="bad" label={t.deleteGo} busy={del.busy} disabled={!conf} onPress={() => Alert.alert(t.delete, a.deleteX, [{ text: t.deleteGo, style: "destructive", onPress: () => void erase() }, { text: common[l].cancel, style: "cancel" }])} /></View>
    </Screen>
  );
}
