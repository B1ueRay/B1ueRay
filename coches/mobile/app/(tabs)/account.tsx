import { useEffect, useState } from "react";
import { Linking, View } from "react-native";
import Constants from "expo-constants";
import * as Browser from "expo-web-browser";
import { router } from "expo-router";
import { account } from "@/i18n/account";
import { common } from "@/i18n/common";
import { LOCALE_NAMES, LOCALES, localePath, type Locale } from "@/i18n";
import { reportsDict } from "@/i18n/reports";
import { tools } from "@/i18n/tools";
import { Alert } from "~/alert";
import { act, API } from "~/api";
import { enablePush, forgetPush, pushAvailable, pushOn } from "~/push";
import { useSession } from "~/session";
import { app } from "~/strings";
import { Btn, Group, Row, Screen, Select, Toggle, Txt } from "~/ui";
export default function Account() {
  const s = useSession(), l = s.locale, t = account[l], a = app[l], f = common[l].footer, [push, setPush] = useState(false);
  useEffect(() => { void pushOn().then(setPush); }, [s.signedIn]);
  const web = (path: string) => void Browser.openBrowserAsync(API + localePath(l, path));
  const lang = (v: string) => { s.setLocale(v as Locale); const m = s.me; if (m) void act("profile", { name: m.name, phone: m.phone ?? "", province: m.province ?? "", locale: v, emailMessages: m.emailMessages, emailAlerts: m.emailAlerts, marketingOptIn: m.marketingOptIn }).then(s.refresh).catch(() => {}); };
  const flip = async (on: boolean) => {
    setPush(on);
    if (!on) return void forgetPush().catch(() => {});
    const r = await enablePush();
    if (r !== "on") { setPush(false); Alert.alert(r === "denied" ? a.pushOff : a.pushFail, undefined, r === "denied" ? [{ text: a.openSettings, onPress: () => void Linking.openSettings() }, { text: common[l].cancel, style: "cancel" }] : undefined); }
  };
  return (
    <Screen title={a.tabs.me}>
      {s.signedIn ? <>
        <View style={{ gap: 2, paddingHorizontal: 4 }}><Txt size="title" heavy>{s.me?.name ?? ""}</Txt><Txt tone="mute">{s.me?.email ?? ""}</Txt></View>
        <Group>
          <Row icon="bell" label={t.alerts.title} badge={s.me?.notices} onPress={() => router.push("/notifications")} />
          <Row icon="user" label={t.profile.title} onPress={() => router.push("/profile")} />
          <Row icon="lock" label={a.security} onPress={() => router.push("/security")} />
          <Row icon="doc" label={reportsDict[l].decTitle} last onPress={() => router.push("/decisions")} />
        </Group></>
        : <View style={{ gap: 12 }}><Txt tone="mute">{a.gateMeX}</Txt><Btn label={common[l].signup} onPress={() => router.push({ pathname: "/auth", params: { mode: "signup" } })} /><Btn kind="line" label={common[l].login} onPress={() => router.push({ pathname: "/auth", params: { mode: "login" } })} /></View>}
      <Group title={a.settings}>
        {s.signedIn && pushAvailable() && <Toggle label={a.pushTitle} hint={a.pushX} value={push} onChange={(v) => void flip(v)} />}
        <Select inline="last" label={a.language} value={l} options={LOCALES.map((x) => ({ value: x, label: LOCALE_NAMES[x] }))} onChange={lang} />
      </Group>
      <Group title={a.tools}>
        <Row icon="tag" label={tools[l].cards.tasacion} onPress={() => router.push("/tools/valuation")} />
        <Row icon="calc" label={tools[l].cards.transferencia} onPress={() => router.push("/tools/transfer")} />
        <Row icon="card" label={tools[l].cards.financiacion} onPress={() => router.push("/tools/finance")} />
        <Row icon="doc" label={a.contract} link onPress={() => web("/herramientas/contrato")} />
        <Row icon="book" label={common[l].nav.guides} last onPress={() => router.push("/guides")} />
      </Group>
      <Group title={a.help}>
        <Row label={f.safety} link onPress={() => web("/compra-segura")} /><Row label={a.support} link onPress={() => web("/contacto")} /><Row label={f.ranking} link onPress={() => web("/como-ordenamos")} /><Row label={f.priceHow} link onPress={() => web("/como-calculamos-el-precio")} />
        <Row label={f.terms} onPress={() => router.push("/legal/condiciones")} /><Row label={f.privacy} onPress={() => router.push("/legal/privacidad")} /><Row label={f.notice} last onPress={() => router.push("/legal/aviso-legal")} />
      </Group>
      {s.signedIn && <Group><Row label={a.signOut} tone="bad" last onPress={() => Alert.alert(a.exitQ, undefined, [{ text: a.signOut, style: "destructive", onPress: () => void s.signOut() }, { text: common[l].cancel, style: "cancel" }])} /></Group>}
      <Txt size="foot" tone="mute" style={{ textAlign: "center" }}>Rodavo. {a.version(Constants.expoConfig?.version ?? "")}</Txt>
    </Screen>
  );
}
