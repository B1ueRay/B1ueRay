import { useEffect, useState } from "react";
import { FlatList, Linking, Modal, ScrollView, Share, useWindowDimensions, View, StyleSheet } from "react-native";
import { Image } from "expo-image";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { provinceName } from "@/data/provinces";
import { common } from "@/i18n/common";
import { label, labels } from "@/i18n/labels";
import { listing as dict } from "@/i18n/listing";
import { day, eur, num } from "@/lib/format";
import { Alert } from "~/alert";
import { act, API, media, type Detail } from "~/api";
import { AdBox, CarCard, DealTag, Heart, Photo } from "~/cards";
import { useSession } from "~/session";
import { app } from "~/strings";
import { useColors } from "~/theme";
import { Btn, errorText, Group, H, Icon, IconBtn, Note, Row, Screen, State, Tag, Tap, Txt, useGet, type IconName } from "~/ui";

export default function ListingScreen() {
  const { id } = useLocalSearchParams<{ id: string }>(), s = useSession(), l = s.locale, t = dict[l], a = app[l], d = labels[l], c = useColors(), q = useGet<Detail>(`listing/${id}`, false), x = q.data?.listing;
  const [full, setFull] = useState<number | null>(null), [at, setAt] = useState(0), [phone, setPhone] = useState<string | null>(null), [asking, setAsking] = useState(false), [more, setMore] = useState(false), { width } = useWindowDimensions();
  useEffect(() => { void act("view", { id: Number(id) }).catch(() => {}); }, [id]);
  if (!q.data || !x) return <><Stack.Screen options={{ title: "" }} /><State q={q} /></>;
  const { seller, history, related, ad, mine, reviews } = q.data, place = [...new Set([x.city, provinceName(x.province)].filter(Boolean))].join(", "), diff = x.marketPrice ? Math.round(((x.price - x.marketPrice) / x.marketPrice) * 100) : 0, comparing = s.compare.includes(x.id);
  const call = async () => {
    if (phone) return void Linking.openURL(`tel:${phone.replace(/[^\d+]/g, "")}`);
    setAsking(true);
    try { const r = await act<{ phone?: string; error?: string }>("phone", { id: x.id }); if (r.phone) setPhone(r.phone); else Alert.alert(common[l].tooMany); } catch (e) { Alert.alert(errorText(l, e)); } finally { setAsking(false); }
  };
  const write = () => router.push(s.signedIn ? `/write/${x.id}` : { pathname: "/auth", params: { mode: "signup", next: `/write/${x.id}` } });
  const facts = ([[t.f.year, x.month ? `${String(x.month).padStart(2, "0")}/${x.year}` : String(x.year)], [t.f.km, `${num(l, x.km)} km`], [t.f.fuel, label(d.fuel, x.fuel)], [t.f.transmission, label(d.transmission, x.transmission)], [t.f.power, x.powerCv && `${x.powerCv} CV`], [t.f.body, label(d.body, x.body)], [t.f.displacement, x.displacement && `${num(l, x.displacement)} cm³`], [t.f.drivetrain, x.drivetrain && label(d.drivetrain, x.drivetrain)], [t.f.doors, x.doors], [t.f.seats, x.seats], [t.f.color, x.color && label(d.color, x.color)], [t.f.badge, x.badge && label(d.badge, x.badge)], [t.f.consumption, x.consumption && `${num(l, x.consumption)} ${x.fuel === "electrico" ? "kWh" : "l"}/100 km`], [t.f.co2, x.co2 != null && `${x.co2} g/km`], [t.f.range, x.rangeKm && `${x.rangeKm} km`], [t.f.condition, label(d.condition, x.condition)], [t.f.owners, x.owners], [t.f.warranty, x.warrantyMonths && t.f.months(x.warrantyMonths)]] as [string, string | number | false | null][]).filter((r) => r[1]);
  const state: [IconName, string, "ok" | "ink" | "bad"][] = [
    x.reportDate ? ["shield", t.report(day(l, x.reportDate)), "ok"] : ["doc", t.noReport, "ink"], x.itvUntil ? ["check", `${t.f.itv} ${day(l, x.itvUntil)}`, "ok"] : ["doc", t.h.itvNone, "ink"],
    ...(x.needsRepair ? [["warn", t.h.needsRepair, "bad"] as [IconName, string, "bad"]] : []), ...(x.serviceBook ? [["check", t.h.serviceBook, "ok"] as [IconName, string, "ok"]] : []), ...(x.accidentFree ? [["check", t.h.accidentFree, "ok"] as [IconName, string, "ok"]] : []), ...(x.imported ? [["globe", t.h.imported, "ink"] as [IconName, string, "ink"]] : []),
  ];
  const terms = [x.negotiable && t.h.negotiable, x.exchange && t.h.exchange, x.vatDeductible && t.h.vat].filter((v): v is string => !!v), long = x.description.length > 420;
  return (
    <>
      <Stack.Screen options={{ title: "", headerRight: () => <View style={{ flexDirection: "row" }}><IconBtn name="share" label={t.share} onPress={() => void Share.share({ message: `${x.title}, ${eur(l, x.price)}\n${API}${x.path}` })} /><Heart id={x.id} /></View> }} />
      <Screen pad={false} footer={mine ? <Btn label={t.editAd} onPress={() => router.push(`/edit/${x.id}`)} /> : x.live ? <View style={{ flexDirection: "row", gap: 10 }}>{x.hasPhone && <Btn kind="line" icon="phone" label={phone ?? t.showPhone} busy={asking} onPress={() => void call()} style={{ flex: 1 }} />}<Btn icon="chat" label={x.hasPhone ? t.msg : t.write} onPress={write} style={{ flex: 1 }} /></View> : undefined}>
        <View style={{ marginTop: -16 }}>
          {x.photos.length ? <FlatList horizontal pagingEnabled data={x.photos} keyExtractor={(p) => p.key} showsHorizontalScrollIndicator={false} getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })} onMomentumScrollEnd={(e) => setAt(Math.round(e.nativeEvent.contentOffset.x / width))}
            renderItem={({ item, index }) => <Tap accessibilityRole="imagebutton" accessibilityLabel={`${t.photoN(index + 1, x.photos.length)}. ${a.openPhoto}`} onPress={() => setFull(index)} style={{ width }}><Photo k={item.key} size="l" /></Tap>} /> : <Photo k={null} />}
          {x.photos.length > 1 && <View pointerEvents="none" style={{ position: "absolute", right: 14, bottom: 12, backgroundColor: "rgba(0,0,0,.65)", borderRadius: 8, paddingHorizontal: 9, paddingTop: 4, paddingBottom: 2 }}><Txt size="foot" bold style={{ color: "#fff" }}>{at + 1} / {x.photos.length}</Txt></View>}
        </View>
        <View style={{ paddingHorizontal: 16, gap: 22 }}>
          {!x.live && <Note tone="obra" icon="warn">{x.status === "sold" ? t.notLive.sold : t.notLive.other}</Note>}
          {x.isDemo && <Note>{t.demoNote}</Note>}
          <View style={{ gap: 4 }}>
            <Txt size="title" heavy accessibilityRole="header">{x.title}</Txt>
            <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 10 }}><Txt size="large" heavy>{eur(l, x.price)}</Txt><DealTag deal={x.deal} />{x.sponsored && <Tag label={common[l].sponsored} tone="onObra" bg="obra" />}</View>
            <Txt tone="mute">{[x.year, `${num(l, x.km)} km`, label(d.fuel, x.fuel), place].join(", ")}</Txt>
            {terms.length > 0 && <Txt tone="mute">{terms.join(", ")}</Txt>}
          </View>
          <Group title={t.data}>{facts.map((r, i) => <Row key={r[0]} label={r[0]} value={String(r[1])} last={i === facts.length - 1} />)}</Group>
          <View style={{ gap: 10 }}><H>{t.history}</H>{state.map(([icon, text, tone]) => <View key={text} style={{ flexDirection: "row", gap: 10 }}><Icon name={icon} tone={tone === "ink" ? "mute" : tone} size={20} /><Txt style={{ flex: 1 }}>{text}</Txt></View>)}<Txt size="foot" tone="mute">{t.declared}{x.condition === "new" ? ` ${t.newCarNote}` : ""}</Txt></View>
          <View style={{ gap: 8 }}><H>{t.description}</H><Txt selectable numberOfLines={long && !more ? 9 : undefined}>{x.description}</Txt>{long && <Btn kind="text" label={more ? a.less : a.moreInfo} onPress={() => setMore(!more)} style={{ alignSelf: "flex-start", paddingHorizontal: 0 }} />}</View>
          {x.equipment.length > 0 && <View style={{ gap: 10 }}><H>{t.equipment}</H><View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>{x.equipment.map((e) => <Tag key={e} label={label(d.equip, e)} tone="ink" bg="paper" />)}</View></View>}
          <View style={{ backgroundColor: c.paper, borderRadius: 14, padding: 16, gap: 8 }}><H>{t.market}</H>
            {x.marketPrice && x.marketSample ? <><Txt bold tone={diff <= -4 ? "ok" : "ink"}>{diff === 0 ? t.equal : diff < 0 ? t.below(`${-diff} %`) : t.above(`${diff} %`)}</Txt><Txt size="sub" tone="mute">{a.market(num(l, x.marketSample), eur(l, x.marketPrice))}</Txt></> : <Txt tone="mute">{t.marketNone}</Txt>}
            {history.length > 1 && <><Txt size="sub" bold style={{ marginTop: 6 }}>{t.priceHistory}</Txt>{history.map((h) => <View key={h.at} style={{ flexDirection: "row", justifyContent: "space-between" }}><Txt size="sub" tone="mute">{day(l, h.at)}</Txt><Txt size="sub">{eur(l, h.price)}</Txt></View>)}</>}
          </View>
          <View style={{ backgroundColor: c.paper, borderRadius: 14, padding: 16, gap: 8 }}><H>{t.seller}</H>
            <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 }}><Txt bold>{seller.name}</Txt><Tag label={seller.pro ? d.seller.profesional : d.seller.particular} />{seller.verified && <Tag label={t.verifiedDealer} tone="ok" bg="okSoft" />}</View>
            <Txt size="sub" tone="mute">{[a.since(day(l, seller.since)), seller.reviews ? t.reviews(seller.reviews, num(l, seller.rating)) : t.noReviews].join(". ")}</Txt>
            {seller.trader && <View style={{ gap: 2, borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.line, paddingTop: 8 }}>{[seller.trader.legalName, `NIF ${seller.trader.nif}`, seller.trader.registry, seller.trader.address, seller.trader.email, seller.trader.phone, seller.trader.hours].filter(Boolean).map((v) => <Txt key={v} size="sub" selectable>{v}</Txt>)}</View>}
            <Txt size="sub" tone="mute">{seller.pro ? t.trader : t.privateS}</Txt>
            {reviews.map((r) => <View key={r.id} style={{ borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.line, paddingTop: 8, gap: 3 }}><Stars n={r.rating} /><Txt size="sub">{r.body}</Txt>{r.reply && <Txt size="sub" tone="mute">{t.seller}: {r.reply}</Txt>}<Tap onPress={() => router.push({ pathname: "/report", params: { type: "review", id: String(r.id) } })} style={{ minHeight: 44, justifyContent: "center", alignSelf: "flex-start" }}><Txt size="foot" tone="via">{a.report}</Txt></Tap></View>)}
          </View>
          <Group>
            <Row icon="calc" label={t.costsLink} onPress={() => router.push({ pathname: "/tools/transfer", params: { price: String(x.price), year: String(x.year), fuel: x.fuel, cc: String(x.displacement ?? ""), seller: seller.pro ? "profesional" : "particular" } })} />
            <Row icon="card" label={t.financeLink} onPress={() => router.push({ pathname: "/tools/finance", params: { price: String(x.price) } })} />
            <Row icon="compare" label={comparing ? a.compareDel : a.compareAdd} value={s.compare.length ? String(s.compare.length) : undefined} onPress={() => { if (!s.toggleCompare(x.id)) Alert.alert(a.compareMax); else if (!comparing) router.push("/compare"); }} />
            <Row icon="flag" label={t.reportAd} last onPress={() => router.push({ pathname: "/report", params: { type: "listing", id: String(x.id) } })} />
          </Group>
          <Note icon="shield">{t.phoneNote}</Note>
          <AdBox ad={ad} />
          <Txt size="foot" tone="mute">{[`${t.ref} ${x.id}`, x.publishedAt && `${t.published} ${day(l, x.publishedAt)}`].filter(Boolean).join(". ")}</Txt>
          {related.length > 0 && <View style={{ gap: 10 }}><H>{t.related}</H><ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -16 }} contentContainerStyle={{ gap: 12, paddingHorizontal: 16 }}>{related.map((r) => <CarCard key={r.id} car={r} wide={236} />)}</ScrollView></View>}
        </View>
      </Screen>
      <Viewer photos={x.photos} start={full} onClose={() => setFull(null)} />
    </>
  );
}
function Stars({ n }: { n: number }) { const l = useSession().locale; return <View accessible accessibilityLabel={app[l].rating(n)} style={{ flexDirection: "row", gap: 1 }}>{[1, 2, 3, 4, 5].map((i) => <Icon key={i} name={i <= n ? "star" : "starOff"} size={16} tone="via" />)}</View>; }
function Viewer({ photos, start, onClose }: { photos: { key: string }[]; start: number | null; onClose: () => void }) {
  const l = useSession().locale, { width, height } = useWindowDimensions(), i = useSafeAreaInsets(), t = dict[l];
  return (
    <Modal visible={start !== null} animationType="fade" onRequestClose={onClose} supportedOrientations={["portrait", "landscape"]}>
      <View style={{ flex: 1, backgroundColor: "#000" }}>
        {start !== null && <FlatList horizontal pagingEnabled data={photos} initialScrollIndex={start} getItemLayout={(_, n) => ({ length: width, offset: width * n, index: n })} keyExtractor={(p) => p.key} showsHorizontalScrollIndicator={false}
          renderItem={({ item, index }) => <ScrollView maximumZoomScale={4} minimumZoomScale={1} centerContent showsVerticalScrollIndicator={false} showsHorizontalScrollIndicator={false} style={{ width }} contentContainerStyle={{ minHeight: height, justifyContent: "center" }}><Image source={{ uri: media(item.key, "l") }} contentFit="contain" accessible accessibilityLabel={t.photoN(index + 1, photos.length)} style={{ width, height: height * 0.86 }} /></ScrollView>} />}
        <Tap onPress={onClose} accessibilityLabel={common[l].close} style={{ position: "absolute", top: i.top + 8, right: 12, width: 46, height: 46, borderRadius: 23, backgroundColor: "rgba(40,40,40,.85)", alignItems: "center", justifyContent: "center" }}><Icon name="close" color="#fff" size={20} /></Tap>
      </View>
    </Modal>
  );
}
