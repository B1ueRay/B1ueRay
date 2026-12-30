import { useEffect } from "react";
import { router } from "expo-router";
import { account } from "@/i18n/account";
import { dateTime } from "@/lib/format";
import { noticeText } from "@/lib/notice-text";
import { act } from "~/api";
import { StyleSheet, View } from "react-native";
import { screenFor } from "~/push";
import { useColors } from "~/theme";
import { Empty, Screen, State, Tap, Txt, useGet, useSignedIn } from "~/ui";
type N = { id: number; kind: string; data: Record<string, string | number>; href: string | null; read: boolean; at: string };
export default function Notifications() {
  const { locale: l, refresh } = useSignedIn(), q = useGet<{ items: N[] }>("notifications", false), t = account[l].alerts, c = useColors(), unread = !!q.data?.items.some((x) => !x.read);
  // Seen once shown; the dots stay until the screen is opened again
  useEffect(() => { if (unread) void act("notifications.read").then(refresh).catch(() => {}); }, [unread, refresh]);
  return (
    <Screen refresh={q.refresh}>{!q.data ? <State q={q} /> : !q.data.items.length ? <Empty icon="bell" title={t.empty} text={t.emptyText} /> :
      <View style={{ backgroundColor: c.paper, borderRadius: 14, overflow: "hidden" }}>{q.data.items.map((x) => { const to = screenFor(x.href); return (
        <Tap key={x.id} disabled={false} onPress={() => { if (to) router.push(to as never); }} accessibilityRole={to ? "button" : "text"} style={{ flexDirection: "row", gap: 10, padding: 14, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: c.line }}>
          <View style={{ flex: 1, gap: 2 }}><Txt bold={!x.read}>{noticeText(l, x.kind, x.data)}</Txt><Txt size="foot" tone="mute">{dateTime(l, x.at)}</Txt></View>{!x.read && <View accessible accessibilityLabel={t.unread} style={{ width: 10, height: 10, borderRadius: 5, marginTop: 7, backgroundColor: c.viaFill }} />}
        </Tap>); })}</View>}</Screen>
  );
}
