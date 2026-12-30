import { useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";
import { Stack, useLocalSearchParams } from "expo-router";
import { FUELS } from "@/data/catalog";
import { PROVINCES } from "@/data/provinces";
import { label, labels } from "@/i18n/labels";
import { tools } from "@/i18n/tools";
import { day, num } from "@/lib/format";
import { transferCost } from "@/lib/transfer";
import { money, parseWhole } from "@/components/tools/calc";
import { useSession } from "~/session";
import { useColors } from "~/theme";
import { openLink } from "~/markdown";
import { Btn, Input, Note, Screen, Select, Txt } from "~/ui";
export default function Transfer() {
  const p = useLocalSearchParams<Partial<Record<"price" | "year" | "fuel" | "cc" | "seller", string>>>(), { me, locale: l } = useSession(), t = tools[l], x = t.transfer, c = useColors(), [v, setV] = useState({ province: me?.province ?? "", price: p.price ?? "", year: p.year ?? "", fuel: p.fuel ?? "", cc: p.cc ?? "", cvf: "", table: "", seller: p.seller ?? "particular" }), put = (y: Partial<typeof v>) => setV({ ...v, ...y }), now = new Date().getFullYear();
  const r = useMemo(() => transferCost({ province: v.province, price: parseWhole(v.price) ?? 0, year: Number(v.year), fuel: v.fuel || undefined, cc: parseWhole(v.cc), cvf: Number(v.cvf.replace(",", ".")) || null, tableValue: parseWhole(v.table), seller: v.seller === "profesional" ? "profesional" : "particular" }), [v]);
  const range = (y: { min: number; max: number }) => (y.min === y.max ? money(l, y.min) : x.from(money(l, y.min), money(l, y.max))), line = (k: string, s: string) => <View key={k} style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", columnGap: 12, paddingVertical: 8, borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.line }}><Txt tone="mute">{k}</Txt><Txt>{s}</Txt></View>;
  return (
    <Screen>
      <Stack.Screen options={{ title: t.cards.transferencia }} />
      <Txt tone="mute">{x.intro}</Txt>
      <Select label={t.province} hint={t.provinceHint} value={v.province} options={PROVINCES.map((y) => ({ value: y[0], label: y[1] }))} onChange={(province) => put({ province })} />
      <Input label={t.price} value={v.price} onChangeText={(price) => put({ price })} keyboardType="number-pad" maxLength={11} />
      <Select label={t.year} value={v.year} options={Array.from({ length: 50 }, (_, i) => ({ value: String(now - i), label: String(now - i) }))} onChange={(year) => put({ year })} />
      <Select label={t.seller} value={v.seller} options={[{ value: "particular", label: t.private }, { value: "profesional", label: t.dealer }]} onChange={(seller) => put({ seller })} />
      <View accessibilityLiveRegion="polite" style={{ backgroundColor: c.paper, borderRadius: 14, padding: 18, gap: 4 }}>
        {!r ? <Txt tone="mute">{x.empty}</Txt> : <><Txt tone="mute">{x.total}</Txt><Txt size="title" heavy>{range(r.total)}</Txt>
          <View style={{ marginTop: 8 }}>{line(x.itp, r.taxable ? range(r.itp) : x.none)}{r.taxable && line(x.rate, r.rates.length ? r.rates.map((n) => `${num(l, n)} %`).join(` ${t.transfer.or} `) + (r.fixed ? ` ${x.or} ${x.fixed.toLowerCase()}` : "") : x.fixed)}{line(x.dgt, money(l, r.dgt))}</View>
          <Txt size="sub" bold style={{ marginTop: 8 }}>{x.why}</Txt>{r.notes.map((n) => <Txt key={n} size="sub" tone="mute">{x.notes[n]}</Txt>)}<Txt size="sub" tone="mute">{x.conf[r.confidence]} {x.checked(day(l, r.checked))}</Txt><Btn kind="text" label={x.office} onPress={() => openLink(r.ccaa.office)} style={{ alignSelf: "flex-start", paddingHorizontal: 0 }} /></>}
      </View>
      <Select label={t.fuel} optional={t.optional} any={t.choose} value={v.fuel} options={FUELS.map((y) => ({ value: y, label: label(labels[l].fuel, y) }))} onChange={(fuel) => put({ fuel })} />
      <Input label={t.cc} optional={t.optional} hint={t.ccHint} value={v.cc} onChangeText={(cc) => put({ cc })} keyboardType="number-pad" maxLength={6} />
      <Input label={t.cvf} optional={t.optional} hint={t.cvfHint} value={v.cvf} onChangeText={(cvf) => put({ cvf })} keyboardType="decimal-pad" maxLength={6} />
      <Input label={t.table} optional={t.optional} hint={t.tableHint} value={v.table} onChangeText={(table) => put({ table })} keyboardType="number-pad" maxLength={11} />
      <Note>{x.carsOnly}</Note>
    </Screen>
  );
}
