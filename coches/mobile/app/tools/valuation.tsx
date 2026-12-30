import { useState } from "react";
import { View } from "react-native";
import { Stack } from "expo-router";
import { CATALOG, CATEGORIES, FUELS, type Category } from "@/data/catalog";
import { browse } from "@/i18n/browse";
import { label, labels } from "@/i18n/labels";
import { publish } from "@/i18n/publish";
import { tools } from "@/i18n/tools";
import { common } from "@/i18n/common";
import { eur, num } from "@/lib/format";
import { get } from "~/api";
import { router } from "expo-router";
import { useLocale } from "~/session";
import { app } from "~/strings";
import { useColors } from "~/theme";
import { Btn, errorText, Input, Note, Screen, Select, Txt } from "~/ui";
type R = { price: number; low: number; high: number; sample: number } | null;
export default function Valuation() {
  const l = useLocale(), t = publish[l], b = browse[l], a = app[l], c = useColors(), [v, setV] = useState({ category: "coches", make: "", model: "", year: "", km: "", fuel: "" }), [res, setRes] = useState<{ r?: R; error?: string; busy?: boolean }>({}), now = new Date().getFullYear();
  const put = (x: Partial<typeof v>) => { setV({ ...v, ...x }); setRes({}); }, km = v.km.replace(/\D/g, ""), ready = v.make && v.model && v.year && km, makes = CATALOG[v.category as Category];
  const go = async () => { setRes({ busy: true }); try { setRes({ r: (await get<{ result: R }>(`valuation?${new URLSearchParams({ ...v, km })}`)).result }); } catch (e) { setRes({ error: errorText(l, e) }); } };
  return (
    <Screen footer={<Btn label={a.valuationGo} busy={res.busy} disabled={!ready} onPress={() => void go()} />}>
      <Stack.Screen options={{ title: tools[l].cards.tasacion }} />
      <Select label={t.category} value={v.category} options={CATEGORIES.map((x) => ({ value: x, label: labels[l].category[x] }))} onChange={(category) => put({ category, make: "", model: "" })} />
      <Select label={t.make} value={v.make} options={makes.map((m) => ({ value: m.slug, label: m.name }))} onChange={(make) => put({ make, model: "" })} />
      <Select label={t.model} value={v.model} disabled={!v.make} options={(makes.find((m) => m.slug === v.make)?.models ?? []).map((m) => ({ value: m.slug, label: m.name }))} onChange={(model) => put({ model })} />
      <Select label={t.year} value={v.year} options={Array.from({ length: 40 }, (_, i) => ({ value: String(now - i), label: String(now - i) }))} onChange={(year) => put({ year })} />
      <Input label={t.km} value={v.km} onChangeText={(x) => put({ km: x })} keyboardType="number-pad" maxLength={9} />
      <Select label={t.fuel} optional={t.optional} any={b.anyM} value={v.fuel} options={FUELS.map((x) => ({ value: x, label: label(labels[l].fuel, x) }))} onChange={(fuel) => put({ fuel })} />
      {res.error && <Note tone="bad" icon="warn">{res.error}</Note>}
      {res.r === null && <Note tone="obra" icon="warn">{a.valuationNone}</Note>}
      {res.r && <View accessibilityLiveRegion="polite" style={{ backgroundColor: c.paper, borderRadius: 14, padding: 18, gap: 6 }}><Txt tone="mute">{t.market}</Txt><Txt size="large" heavy>{eur(l, res.r.price)}</Txt><Txt>{eur(l, res.r.low)} – {eur(l, res.r.high)}</Txt><Txt size="sub" tone="mute">{a.sample(num(l, res.r.sample))}</Txt><Btn kind="obra" label={common[l].publish} onPress={() => router.dismissTo("/sell")} style={{ marginTop: 8 }} /></View>}
    </Screen>
  );
}
