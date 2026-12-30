import { FlatList, RefreshControl, StyleSheet, View } from "react-native";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { makeName } from "@/data/catalog";
import { chat } from "@/i18n/chat";
import { dateTime, eur } from "@/lib/format";
import type { Msg } from "~/api";
import { Photo } from "~/cards";
import { useSession } from "~/session";
import { app } from "~/strings";
import { useColors } from "~/theme";
import { Btn, Empty, Gate, Screen, State, Tap, Txt, useGet } from "~/ui";
type Item = { id: number; name: string; unread: boolean; last: Msg | null; photo: string | null; title: string; make: string };
export default function Messages() {
  const { signedIn, locale: l } = useSession(), t = chat[l], c = useColors(), i = useSafeAreaInsets(), q = useGet<{ items: Item[] }>(signedIn ? "inbox" : null);
  if (!signedIn) return <Screen title={t.title}><Gate icon="chat" title={app[l].gateChat} text={app[l].gateChatX} /></Screen>;
  if (!q.data) return <Screen title={t.title}><State q={q} /></Screen>;
  return (
    <FlatList data={q.data.items} keyExtractor={(x) => String(x.id)} style={{ backgroundColor: c.bg }} contentContainerStyle={{ paddingTop: i.top + 12, paddingBottom: 24, flexGrow: 1 }} refreshControl={<RefreshControl refreshing={q.refresh.busy} onRefresh={q.refresh.run} tintColor={c.via} />}
      ListHeaderComponent={<Txt size="large" heavy accessibilityRole="header" style={{ paddingHorizontal: 16, marginBottom: 12 }}>{t.title}</Txt>}
      ListEmptyComponent={<Empty icon="chat" title={t.empty} text={t.emptyText}><Btn label={t.find} onPress={() => router.navigate("/")} /></Empty>}
      renderItem={({ item: x }) => {
        const m = x.last, text = m ? `${m.mine ? `${t.you} ` : ""}${m.kind === "offer" ? t.offerLine(eur(l, m.amount ?? 0)) : m.body}` : "", car = `${makeName(x.make)} ${x.title}`;
        return <Tap onPress={() => router.push(`/thread/${x.id}`)} accessibilityLabel={`${x.name}, ${car}. ${text}${x.unread ? `, ${t.unread}` : ""}`} style={{ flexDirection: "row", gap: 12, paddingHorizontal: 16, paddingVertical: 12, alignItems: "center", backgroundColor: c.paper, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: c.line }}>
          <View style={{ width: 76 }}><Photo k={x.photo} radius={8} /></View>
          <View style={{ flex: 1, gap: 1 }}><View style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}><Txt bold numberOfLines={1} style={{ flex: 1 }}>{x.name || t.user}</Txt>{m && <Txt size="foot" tone="mute">{dateTime(l, m.at)}</Txt>}</View><Txt size="sub" tone="mute" numberOfLines={1}>{car}</Txt><Txt size="sub" bold={x.unread} numberOfLines={1}>{text}</Txt></View>
          {x.unread && <View style={{ width: 11, height: 11, borderRadius: 6, backgroundColor: c.viaFill }} />}
        </Tap>;
      }} />
  );
}
