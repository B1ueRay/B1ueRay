import { useEffect, useState } from "react";
import { View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { account } from "@/i18n/account";
import { common } from "@/i18n/common";
import { eur } from "@/lib/format";
import { Alert } from "~/alert";
import { act, type Card } from "~/api";
import { CarCard } from "~/cards";
import { useSession } from "~/session";
import { app } from "~/strings";
import { useColors } from "~/theme";
import { Btn, Chip, Empty, errorText, Gate, IconBtn, Screen, State, Tap, Toggle, Txt, useGet } from "~/ui";
type S = { id: number; name: string; path: string; alerts: boolean };
export default function Saved() {
  const p = useLocalSearchParams<{ tab?: string }>(), { signedIn, locale: l, favs, compare } = useSession(), a = app[l], [tab, setTab] = useState(p.tab === "searches" ? "searches" : "favs");
  useEffect(() => { if (p.tab) { setTab(p.tab); router.setParams({ tab: undefined }); } }, [p.tab]);
  const f = useGet<{ items: (Card & { was: number })[] }>(signedIn && tab === "favs" ? "favorites" : null), s = useGet<{ items: S[] }>(signedIn && tab === "searches" ? "searches" : null), tf = account[l].favorites, c = useColors();
  if (!signedIn) return <Screen title={a.tabs.saved}><Gate icon="heart" title={a.gateSaved} text={a.gateSavedX} /></Screen>;
  const cars = f.data?.items.filter((x) => favs.has(x.id));
  return (
    <Screen title={a.tabs.saved} refresh={tab === "favs" ? f.refresh : s.refresh} right={<IconBtn name="compare" label={common[l].compare + (compare.length ? `, ${compare.length}` : "")} onPress={() => router.push("/compare")} />}>
      <View style={{ flexDirection: "row", gap: 8 }}><Chip label={a.favs} on={tab === "favs"} onPress={() => setTab("favs")} /><Chip label={a.searches} on={tab === "searches"} onPress={() => setTab("searches")} /></View>
      {tab === "favs" ? !cars ? <State q={f} /> : !cars.length ? <Empty icon="heart" title={tf.empty} text={tf.emptyText}><Btn label={tf.search} onPress={() => router.navigate("/")} /></Empty>
        : cars.map((x) => { const d = x.price - x.was; return <CarCard key={x.id} car={x} extra={<Txt size="sub" bold tone={x.status === "sold" ? "bad" : d < 0 ? "ok" : "mute"} style={{ marginTop: 4 }}>{x.status === "sold" ? tf.sold : d < 0 ? tf.down(eur(l, -d)) : d > 0 ? tf.up(eur(l, d)) : tf.same}</Txt>} />; })
        : !s.data ? <State q={s} /> : !s.data.items.length ? <Empty icon="bookmark" title={account[l].searches.empty} text={account[l].searches.emptyText}><Btn label={tf.search} onPress={() => router.navigate("/")} /></Empty>
        : s.data.items.map((x) => <View key={x.id}>{searchRow(x, s.set)}</View>)}
    </Screen>
  );
  function searchRow(x: S, onChange: (f: (d: { items: S[] }) => { items: S[] }) => void) {
    const t = account[l].searches, put = (y: Partial<S> | null) => onChange((d) => ({ items: d.items.flatMap((z) => (z.id !== x.id ? [z] : y ? [{ ...z, ...y }] : [])) }));
    const go = async (name: string, body: object, then: Partial<S> | null) => { try { await act(name, { id: x.id, ...body }); put(then); } catch (e) { Alert.alert(errorText(l, e)); } };
    return <View style={{ backgroundColor: c.paper, borderRadius: 14, overflow: "hidden" }}>
      <View style={{ flexDirection: "row", alignItems: "center", paddingLeft: 14 }}><Tap onPress={() => router.push({ pathname: "/results", params: { p: x.path } })} style={{ flex: 1, minHeight: 56, justifyContent: "center", paddingVertical: 8 }}><Txt bold tone="via">{x.name}</Txt></Tap><IconBtn name="trash" tone="bad" size={20} label={`${t.delete}: ${x.name}`} onPress={() => Alert.alert(x.name, undefined, [{ text: t.delete, style: "destructive", onPress: () => void go("search.delete", {}, null) }, { text: common[l].cancel, style: "cancel" }])} /></View>
      <Toggle label={t.alerts} value={x.alerts} last onChange={(on) => void go("search.alerts", { on }, { alerts: on })} /></View>;
  }
}
