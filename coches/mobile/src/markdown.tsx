import { Fragment, type ReactNode } from "react";
import { Linking, ScrollView, StyleSheet, View } from "react-native";
import { router } from "expo-router";
import { API } from "./api";
import { screenFor } from "./push";
import { useColors } from "./theme";
import { Txt } from "./ui";
/** The subset our documents use: headings, lists, tables, quotes, bold, links. Unknown syntax is shown as text. */
export function openLink(href: string) {
  const path = href.replace(/^\/(en|ru)(?=\/)/, ""), legal = /^\/legal\/([\w-]+)/.exec(path), guide = /^\/guias\/([\w-]+)/.exec(path), tool = ({ "/tasacion": "/tools/valuation", "/herramientas/transferencia": "/tools/transfer", "/herramientas/financiacion": "/tools/finance", "/publicar": "/sell" } as Record<string, string>)[path], to = legal ? `/legal/${legal[1]}` : guide ? `/guides/${guide[1]}` : tool ?? screenFor(path);
  if (to) router.push(to as never); else if (/^(https?:|mailto:)/.test(href)) void Linking.openURL(href); else if (href.startsWith("/")) void Linking.openURL(API + href);
}
function inline(s: string): ReactNode[] {
  return s.split(/(\*\*[^*]+\*\*|\[[^\]]+\]\([^)\s]+\)|`[^`]+`)/g).map((p, i) => {
    const link = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(p);
    if (link) return <Txt key={i} tone="via" accessibilityRole="link" onPress={() => openLink(link[2])} style={{ textDecorationLine: "underline" }}>{link[1]}</Txt>;
    if (p.startsWith("**") && p.length > 4) return <Txt key={i} bold>{p.slice(2, -2)}</Txt>;
    return <Fragment key={i}>{p.replace(/^`|`$/g, "")}</Fragment>;
  });
}
export function Markdown({ children }: { children: string }) {
  const c = useColors(), blocks = children.replace(/\r/g, "").replace(/^(#{1,4} .+)$/gm, "\n$1\n").split(/\n{2,}/).map((b) => b.trim()).filter(Boolean);
  return (
    <View style={{ gap: 12 }}>{blocks.map((b, i) => {
      const h = /^(#{1,4}) (.+)$/.exec(b), lines = b.split("\n");
      if (h) return <Txt key={i} size={h[1].length <= 2 ? "head" : "body"} heavy accessibilityRole="header" style={{ marginTop: h[1].length <= 2 ? 12 : 4 }}>{h[2]}</Txt>;
      if (lines[0].startsWith("|")) {
        const rows = lines.filter((x) => !/^\|[\s:|-]+\|$/.test(x)).map((x) => x.replace(/^\||\|$/g, "").split("|").map((y) => y.trim()));
        return <ScrollView key={i} horizontal style={{ marginHorizontal: -16 }} contentContainerStyle={{ paddingHorizontal: 16 }}><View style={{ backgroundColor: c.paper, borderRadius: 12 }}>{rows.map((r, j) => <View key={j} style={{ flexDirection: "row", borderTopWidth: j ? StyleSheet.hairlineWidth : 0, borderColor: c.line }}>{r.map((x, k) => <View key={k} style={{ width: k ? 170 : 140, padding: 10 }}><Txt size="sub" bold={!j}>{inline(x)}</Txt></View>)}</View>)}</View></ScrollView>;
      }
      if (/^(-|\d+\.) /.test(lines[0])) {
        const items: string[] = [];
        for (const x of lines) if (/^\s*(-|\d+\.) /.test(x)) items.push(x.trim()); else items[items.length - 1] += ` ${x.trim()}`;
        return <View key={i} style={{ gap: 7 }}>{items.map((x, j) => { const n = /^(\d+\.) /.exec(x); return <View key={j} style={{ flexDirection: "row", gap: 8 }}><Txt tone="mute" style={{ minWidth: n ? 24 : 12 }}>{n ? n[1] : "•"}</Txt><Txt style={{ flex: 1 }}>{inline(x.replace(/^(-|\d+\.) /, ""))}</Txt></View>; })}</View>;
      }
      if (b.startsWith(">")) return <View key={i} style={{ backgroundColor: c.viaSoft, borderRadius: 12, padding: 14 }}><Txt>{inline(b.replace(/^> ?/gm, "").replace(/\n/g, " "))}</Txt></View>;
      return <Txt key={i}>{inline(b.replace(/\n/g, " "))}</Txt>;
    })}</View>
  );
}
