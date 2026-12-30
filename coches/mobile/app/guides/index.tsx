import { router } from "expo-router";
import { StyleSheet, View } from "react-native";
import { useColors } from "~/theme";
import { Empty, Screen, State, Tap, Txt, useGet } from "~/ui";
import { common } from "@/i18n/common";
import { useLocale } from "~/session";
export default function Guides() {
  const q = useGet<{ items: { slug: string; title: string; excerpt: string }[] }>("guides", false), c = useColors(), l = useLocale();
  return <Screen refresh={q.refresh}>{!q.data ? <State q={q} /> : !q.data.items.length ? <Empty icon="book" title={common[l].nav.guides} /> : <View style={{ backgroundColor: c.paper, borderRadius: 14, overflow: "hidden" }}>{q.data.items.map((g) => <Tap key={g.slug} accessibilityRole="link" onPress={() => router.push(`/guides/${g.slug}`)} style={{ padding: 16, gap: 3, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: c.line }}><Txt bold>{g.title}</Txt><Txt size="sub" tone="mute">{g.excerpt}</Txt></Tap>)}</View>}</Screen>;
}
