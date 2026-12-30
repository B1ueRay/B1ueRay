import { useState } from "react";
import { ScrollView, TextInput, View } from "react-native";
import { router } from "expo-router";
import { CATEGORIES, POPULAR_MAKES, makeName, type Category } from "@/data/catalog";
import { provinceName } from "@/data/provinces";
import { browse } from "@/i18n/browse";
import { labels } from "@/i18n/labels";
import { num } from "@/lib/format";
import { filtersToPath } from "@/lib/search";
import type { Home } from "~/api";
import { AdBox, CarCard } from "~/cards";
import { useLocale } from "~/session";
import { app } from "~/strings";
import { FONT, TYPE, useColors } from "~/theme";
import { Btn, Chip, H, Icon, Note, Screen, State, Tap, Txt, useGet } from "~/ui";

const open = (path: string) => router.push({ pathname: "/results", params: { p: path } });
export default function HomeScreen() {
  const l = useLocale(), t = app[l], b = browse[l], c = useColors(), q = useGet<Home>("home", false), [cat, setCat] = useState<Category>("coches"), [text, setText] = useState("");
  const go = () => open(filtersToPath({ category: cat, q: text.trim() || undefined }));
  return (
    <Screen title={t.homeTitle} refresh={q.refresh}>
      <View style={{ gap: 12 }}>
        <View style={{ flexDirection: "row", gap: 10 }}>
          <View style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 8, minHeight: 52, paddingHorizontal: 14, backgroundColor: c.paper, borderRadius: 12, borderWidth: 1, borderColor: c.input }}>
            <Icon name="search" size={20} tone="mute" />
            <TextInput value={text} onChangeText={setText} onSubmitEditing={go} returnKeyType="search" autoCorrect={false} maxLength={80} placeholder={t.whatFor} accessibilityLabel={t.whatFor} placeholderTextColor={c.mute} style={{ flex: 1, minHeight: 50, minWidth: 0, color: c.ink, fontFamily: FONT.r, fontSize: TYPE.body, paddingTop: 3 }} />
          </View>
          <Tap accessibilityLabel={b.filters} onPress={() => router.push({ pathname: "/filters", params: { p: filtersToPath({ category: cat, q: text.trim() || undefined }) } })} style={{ width: 52, minHeight: 52, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: c.viaFill }}><Icon name="filters" color="#fff" /></Tap>
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -16 }} contentContainerStyle={{ gap: 8, paddingHorizontal: 16 }}>{CATEGORIES.map((x) => <Chip key={x} label={labels[l].category[x]} on={cat === x} onPress={() => setCat(x)} />)}</ScrollView>
      </View>
      {!q.data ? <State q={q} /> : <>
        {q.data.demo && <Note tone="obra">{t.demo}</Note>}
        <Sign home={q.data} />
        {q.data.featured.length > 0 && <Rail title={b.featured} note={b.featuredNote} items={q.data.featured} />}
        <View style={{ gap: 10 }}><H>{b.byMake}</H><View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>{POPULAR_MAKES.map((m) => <Chip key={m} label={makeName(m)} onPress={() => open(`/coches/${m}`)} />)}</View></View>
        <Rail title={b.latest} items={q.data.latest} onAll={() => open("/coches?orden=recientes")} />
        <AdBox ad={q.data.ad} />
        <View style={{ backgroundColor: c.obra, borderRadius: 14, padding: 18, gap: 8 }}><Txt size="head" heavy tone="onObra" accessibilityRole="header">{b.sellTitle}</Txt><Txt tone="onObra">{b.sellText}</Txt><Btn label={b.sellCta} onPress={() => router.push("/tools/valuation")} style={{ alignSelf: "flex-start", backgroundColor: c.onObra }} /></View>
      </>}
    </Screen>
  );
}
/** The one bold piece: a motorway sign whose "distances" are how many ads each province has. */
function Sign({ home }: { home: Home }) {
  const l = useLocale(), t = app[l], c = useColors();
  const line = (label: string, n: number, path: string, last?: boolean) => (
    <Tap key={path} onPress={() => open(path)} accessibilityLabel={`${label}, ${num(l, n)}`} style={{ minHeight: 46, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12, borderTopWidth: last ? 2 : 0, borderColor: "#ffffff", marginTop: last ? 6 : 0, paddingTop: last ? 6 : 0 }}>
      <Txt size="title" bold tone="onVia" style={{ flexShrink: 1 }}>{label}</Txt><Txt size="title" heavy tone="onVia" style={{ fontVariant: ["tabular-nums"] }}>{num(l, n)}</Txt>
    </Tap>);
  return (
    <View style={{ gap: 10 }}><H>{t.near}</H>
      <View style={{ backgroundColor: c.sign, borderRadius: 18, padding: 6 }}><View style={{ borderWidth: 3, borderColor: "#fff", borderRadius: 13, paddingHorizontal: 18, paddingVertical: 12 }}>
        {home.provinces.map((p) => line(provinceName(p.p), p.n, `/coches?provincia=${p.p}`))}
        {line(t.allSpain, home.total, "/coches", true)}
      </View></View>
    </View>
  );
}
function Rail({ title, note, items, onAll }: { title: string; note?: string; items: Home["latest"]; onAll?: () => void }) {
  const l = useLocale();
  return (
    <View style={{ gap: 10 }}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 4 }}><H>{title}</H>{note && <Txt size="sub" tone="mute">{note}</Txt>}{onAll && <Tap onPress={onAll} style={{ minHeight: 44, justifyContent: "center" }}><Txt bold tone="via">{browse[l].seeAll}</Txt></Tap>}</View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -16 }} contentContainerStyle={{ gap: 12, paddingHorizontal: 16 }}>{items.map((x) => <CarCard key={x.id} car={x} wide={248} />)}</ScrollView>
    </View>
  );
}
