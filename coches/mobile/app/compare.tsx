import { useEffect, useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { router } from "expo-router";
import { provinceName } from "@/data/provinces";
import { browse } from "@/i18n/browse";
import { common } from "@/i18n/common";
import { label, labels } from "@/i18n/labels";
import { listing } from "@/i18n/listing";
import { eur, num } from "@/lib/format";
import { get, type Detail, type Full } from "~/api";
import { DealTag, Photo } from "~/cards";
import { useSession } from "~/session";
import { app } from "~/strings";
import { useColors } from "~/theme";
import { Btn, Empty, Loading, Tap, Txt } from "~/ui";
export default function Compare() {
  const { compare, toggleCompare, locale: l } = useSession(), a = app[l], t = listing[l], d = labels[l], c = useColors(), [cars, setCars] = useState<Record<number, Full | null>>({});
  useEffect(() => { for (const id of compare) if (cars[id] === undefined) get<Detail>(`listing/${id}`).then((r) => setCars((x) => ({ ...x, [id]: r.listing }))).catch(() => setCars((x) => ({ ...x, [id]: null }))); }, [compare, cars]);
  if (!compare.length) return <Empty icon="compare" title={a.compareNone} text={a.compareX}><Btn label={common[l].search} onPress={() => router.dismissTo("/")} /></Empty>;
  const list = compare.map((id) => cars[id]).filter((x): x is Full => !!x);
  if (!list.length && compare.some((id) => cars[id] === undefined)) return <Loading />;
  const yes = (v: boolean) => (v ? common[l].yes : common[l].no), rows: [string, (x: Full) => string][] = [[t.f.year, (x) => String(x.year)], [t.f.km, (x) => `${num(l, x.km)} km`], [t.f.fuel, (x) => label(d.fuel, x.fuel)], [t.f.transmission, (x) => label(d.transmission, x.transmission)], [t.f.power, (x) => (x.powerCv ? `${x.powerCv} CV` : "–")], [t.f.badge, (x) => (x.badge ? label(d.badge, x.badge) : "–")], [t.f.consumption, (x) => (x.consumption ? `${num(l, x.consumption)} ${x.fuel === "electrico" ? "kWh" : "l"}` : "–")], [t.f.owners, (x) => String(x.owners ?? "–")], [t.f.warranty, (x) => (x.warrantyMonths ? t.f.months(x.warrantyMonths) : "–")], [t.h.needsRepair, (x) => yes(x.needsRepair)], [t.seller, (x) => (x.dealer ? x.dealer.name : d.seller.particular)], [t.f.body, (x) => label(d.body, x.body)], [browse[l].province, (x) => provinceName(x.province)]], w = 164;
  return (
    <ScrollView contentContainerStyle={{ paddingVertical: 12, paddingBottom: 40 }}><ScrollView horizontal contentContainerStyle={{ paddingHorizontal: 16 }}><View style={{ gap: 12 }}>
      <View style={{ flexDirection: "row", gap: 12 }}>{list.map((x) => <View key={x.id} style={{ width: w, gap: 6 }}><Tap onPress={() => router.push(`/listing/${x.id}`)} style={{ gap: 6 }}><Photo k={x.photo} radius={10} /><Txt bold numberOfLines={3}>{x.title}</Txt><Txt size="head" heavy>{eur(l, x.price)}</Txt><DealTag deal={x.deal} /></Tap><Tap onPress={() => toggleCompare(x.id)} accessibilityLabel={`${a.compareDel}: ${x.title}`} style={{ minHeight: 44, justifyContent: "center" }}><Txt size="sub" tone="via">{a.compareDel}</Txt></Tap></View>)}</View>
      <View style={{ backgroundColor: c.paper, borderRadius: 14, paddingHorizontal: 12 }}>{rows.map(([k, f], i) => <View key={i} style={{ paddingVertical: 9, borderTopWidth: i ? StyleSheet.hairlineWidth : 0, borderColor: c.line }}><Txt size="foot" tone="mute">{k}</Txt><View style={{ flexDirection: "row", gap: 12 }}>{list.map((x) => <Txt key={x.id} style={{ width: w - 8 }}>{f(x)}</Txt>)}</View></View>)}</View>
    </View></ScrollView></ScrollView>
  );
}
