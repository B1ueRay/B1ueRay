import { useEffect, useState } from "react";
import { ScrollView, View } from "react-native";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { BADGES, BODIES, CATALOG, CATEGORIES, COLORS, COLOR_HEX, FUELS, TRANSMISSIONS, type Category } from "@/data/catalog";
import { PROVINCES } from "@/data/provinces";
import { browse } from "@/i18n/browse";
import { common } from "@/i18n/common";
import { label, labels } from "@/i18n/labels";
import { eur, num } from "@/lib/format";
import { countActive, filtersToPath, pathToFilters, type Filters } from "@/lib/search";
import { get } from "~/api";
import { useLocale } from "~/session";
import { app } from "~/strings";
import { Btn, Chip, Group, Input, Label, Screen, Select, Tap, Toggle, Txt } from "~/ui";

const PRICES = [1000, 2000, 3000, 5000, 7500, 10000, 12500, 15000, 20000, 25000, 30000, 40000, 60000, 100000], KMS = [10000, 30000, 50000, 80000, 100000, 125000, 150000, 200000, 250000], CVS = [75, 100, 130, 150, 200, 300], SEATS = [2, 4, 5, 7, 9];
const empty = (category: Category): Filters => ({ category, fuel: [], body: [], badge: [], sort: "relevancia", page: 1 });
export default function FiltersScreen() {
  const { p = "/coches" } = useLocalSearchParams<{ p: string }>(), l = useLocale(), t = browse[l], d = labels[l], a = app[l], [f, setF] = useState<Filters>(() => pathToFilters(p) ?? empty("coches")), [n, setN] = useState<number | null>(null);
  const set = (x: Partial<Filters>) => setF((v) => ({ ...v, ...x })), path = filtersToPath({ ...f, page: 1 }), year = new Date().getFullYear();
  useEffect(() => { let on = true; setN(null); const h = setTimeout(() => get<{ total: number }>(`search?count=1&p=${encodeURIComponent(path)}`).then((r) => { if (on) setN(r.total); }).catch(() => {}), 250); return () => { on = false; clearTimeout(h); }; }, [path]);
  const flip = (k: "fuel" | "body" | "badge", v: string) => set({ [k]: f[k].includes(v) ? f[k].filter((x) => x !== v) : [...f[k], v] });
  const nums = (list: number[], cur: number | undefined, show: (x: number) => string) => [...new Set(cur ? [...list, cur] : list)].sort((x, y) => x - y).map((x) => ({ value: String(x), label: show(x) }));
  const many = (title: string, k: "fuel" | "body" | "badge", list: readonly string[], names: Record<string, string>) => <View style={{ gap: 8 }}><Label>{title}</Label><View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>{list.map((x) => <Chip key={x} label={label(names, x)} on={f[k].includes(x)} onPress={() => flip(k, x)} />)}</View></View>;
  const money = (x: number) => eur(l, x), years = Array.from({ length: 40 }, (_, i) => year + 1 - i), pick = (k: keyof Filters) => (v: string) => set({ [k]: Number(v) || undefined });
  const models = f.make ? CATALOG[f.category].find((m) => m.slug === f.make)?.models ?? [] : [];
  return (
    <Screen footer={<Btn kind="obra" label={n === null ? common[l].search : n === 0 ? t.none : n === 1 ? t.one : t.show(num(l, n))} onPress={() => router.dismissTo({ pathname: "/results", params: { p: path } })} />}>
      <Stack.Screen options={{ headerLeft: () => <Tap onPress={() => router.back()} style={{ minHeight: 44, justifyContent: "center", paddingHorizontal: 8 }}><Txt tone="via">{common[l].cancel}</Txt></Tap>, headerRight: () => (countActive(f) + (f.make ? 1 : 0) > 0 ? <Tap onPress={() => setF(empty(f.category))} style={{ minHeight: 44, justifyContent: "center", paddingHorizontal: 8 }}><Txt tone="via">{a.clear}</Txt></Tap> : null) }} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -16, flexGrow: 0 }} contentContainerStyle={{ gap: 8, paddingHorizontal: 16 }}>{CATEGORIES.map((x) => <Chip key={x} label={d.category[x]} on={f.category === x} onPress={() => { if (x !== f.category) set({ category: x, make: undefined, model: undefined, body: [] }); }} />)}</ScrollView>
      <Input label={t.q} value={f.q ?? ""} placeholder={t.qPh} maxLength={80} autoCorrect={false} returnKeyType="done" onChangeText={(v) => set({ q: v || undefined })} />
      <Group>
        <Select inline="row" label={t.make} any={t.anyF} value={f.make ?? ""} options={CATALOG[f.category].map((m) => ({ value: m.slug, label: m.name }))} onChange={(v) => set({ make: v || undefined, model: undefined })} />
        <Select inline="row" label={t.model} any={t.anyM} disabled={!f.make} value={f.model ?? ""} options={models.map((m) => ({ value: m.slug, label: m.name }))} onChange={(v) => set({ model: v || undefined })} />
        <Select inline="last" label={t.province} any={t.allSpain} value={f.province ?? ""} options={PROVINCES.map((x) => ({ value: x[0], label: x[1] }))} onChange={(v) => set({ province: v || undefined })} />
      </Group>
      <Group>
        <Select inline="row" label={t.priceMin} any={t.noLimit} value={String(f.priceMin ?? "")} options={nums(PRICES, f.priceMin, money)} onChange={pick("priceMin")} />
        <Select inline="row" label={t.priceMax} any={t.noLimit} value={String(f.priceMax ?? "")} options={nums(PRICES, f.priceMax, money)} onChange={pick("priceMax")} />
        <Select inline="row" label={`${t.year}, ${a.from}`} any={t.noLimit} value={String(f.yearMin ?? "")} options={years.map((x) => ({ value: String(x), label: String(x) }))} onChange={pick("yearMin")} />
        <Select inline="row" label={`${t.year}, ${a.to}`} any={t.noLimit} value={String(f.yearMax ?? "")} options={years.map((x) => ({ value: String(x), label: String(x) }))} onChange={pick("yearMax")} />
        <Select inline="row" label={t.kmMax} any={t.noLimit} value={String(f.kmMax ?? "")} options={nums(KMS, f.kmMax, (x) => `${num(l, x)} km`)} onChange={pick("kmMax")} />
        <Select inline="last" label={t.power} any={t.noLimit} value={String(f.cvMin ?? "")} options={nums(CVS, f.cvMin, (x) => `${x} CV`)} onChange={pick("cvMin")} />
      </Group>
      {many(t.fuel, "fuel", FUELS, d.fuel)}
      {many(t.body, "body", BODIES[f.category], d.body)}
      {many(t.badge, "badge", BADGES, d.badge)}
      <Group>
        <Select inline="row" label={t.gearbox} any={common[l].all} value={f.transmission ?? ""} options={TRANSMISSIONS.map((x) => ({ value: x, label: d.transmission[x] }))} onChange={(v) => set({ transmission: v || undefined })} />
        <Select inline="row" label={t.seller} any={common[l].all} value={f.seller ?? ""} options={(["particular", "profesional"] as const).map((x) => ({ value: x, label: d.seller[x] }))} onChange={(v) => set({ seller: (v || undefined) as Filters["seller"] })} />
        <Select inline="row" label={t.condition} any={common[l].all} value={f.condition ?? ""} options={(["used", "km0", "new"] as const).map((x) => ({ value: x, label: d.condition[x] }))} onChange={(v) => set({ condition: v || undefined })} />
        <Select inline="row" label={t.color} any={common[l].all} value={f.color ?? ""} options={COLORS.map((x) => ({ value: x, label: label(d.color, x), swatch: COLOR_HEX[x] }))} onChange={(v) => set({ color: v || undefined })} />
        <Select inline="last" label={t.seats} any={t.noLimit} value={String(f.seatsMin ?? "")} options={nums(SEATS, f.seatsMin, String)} onChange={pick("seatsMin")} />
      </Group>
      <Group title={t.extras}>{(["deal", "verified", "noRepair", "warranty", "exchange", "vat"] as const).map((k, i, all) => <Toggle key={k} label={t[k]} value={!!f[k]} onChange={(v) => set({ [k]: v || undefined })} last={i === all.length - 1} />)}</Group>
    </Screen>
  );
}
