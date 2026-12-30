import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { Stack, useLocalSearchParams } from "expo-router";
import { tools } from "@/i18n/tools";
import { instalment, money, parseDecimal, parseWhole } from "@/components/tools/calc";
import { useLocale } from "~/session";
import { useColors } from "~/theme";
import { Input, Note, Screen, Select, Txt } from "~/ui";
export default function Finance() {
  const p = useLocalSearchParams<{ price?: string }>(), l = useLocale(), t = tools[l], x = t.finance, c = useColors(), [v, setV] = useState({ price: p.price ?? "", down: "", months: "60", tin: "" }), put = (y: Partial<typeof v>) => setV({ ...v, ...y });
  const price = parseWhole(v.price) ?? 0, down = parseWhole(v.down) ?? 0, tin = parseDecimal(v.tin), r = tin === null ? null : instalment(price - down, Number(v.months), tin), line = (k: string, n: number) => <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", paddingVertical: 8, borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.line }}><Txt tone="mute">{k}</Txt><Txt>{money(l, n)}</Txt></View>;
  return (
    <Screen>
      <Stack.Screen options={{ title: t.cards.financiacion }} /><Txt tone="mute">{x.intro}</Txt>
      <Input label={x.price} value={v.price} onChangeText={(y) => put({ price: y })} keyboardType="number-pad" maxLength={11} />
      <Input label={x.down} optional={t.optional} value={v.down} onChangeText={(y) => put({ down: y })} keyboardType="number-pad" maxLength={11} error={price > 0 && down >= price ? x.tooBig : undefined} />
      <Select label={x.months} value={v.months} options={[12, 24, 36, 48, 60, 72, 84, 96, 120].map((n) => ({ value: String(n), label: String(n) }))} onChange={(y) => put({ months: y })} />
      <Input label={x.tin} hint={x.tinHint} value={v.tin} onChangeText={(y) => put({ tin: y })} keyboardType="decimal-pad" maxLength={6} />
      <View accessibilityLiveRegion="polite" style={{ backgroundColor: c.paper, borderRadius: 14, padding: 18, gap: 4 }}>{!r ? <Txt tone="mute">{x.empty}</Txt> : <><Txt tone="mute">{x.monthly}</Txt><Txt size="large" heavy>{money(l, r.monthly)}</Txt>{line(x.financed, price - down)}{line(x.interest, r.interest)}{line(x.total, r.total + down)}</>}</View>
      <Note>{x.note}</Note>
    </Screen>
  );
}
