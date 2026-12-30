import { Linking, View } from "react-native";
import { Image } from "expo-image";
import { router } from "expo-router";
import { useState } from "react";
import { makeName } from "@/data/catalog";
import { provinceName } from "@/data/provinces";
import { common } from "@/i18n/common";
import { label, labels } from "@/i18n/labels";
import { eur, num } from "@/lib/format";
import { API, media, type Ad, type Card } from "./api";
import { useLocale, useSession } from "./session";
import { useColors } from "./theme";
import { Icon, Tag, Tap, Txt } from "./ui";

export function Photo({ k, size = "s", ratio = 4 / 3, radius = 0, label: alt }: { k: string | null | undefined; size?: "s" | "l"; ratio?: number; radius?: number; label?: string }) {
  const c = useColors();
  return k ? <Image source={{ uri: media(k, size) }} contentFit="cover" transition={150} recyclingKey={k} accessible={!!alt} accessibilityLabel={alt} style={{ width: "100%", aspectRatio: ratio, borderRadius: radius, backgroundColor: c.line }} />
    : <View style={{ width: "100%", aspectRatio: ratio, borderRadius: radius, backgroundColor: c.line, alignItems: "center", justifyContent: "center" }}><Icon name="car" tone="mute" size={30} /></View>;
}
export function Heart({ id, over }: { id: number; over?: boolean }) {
  const { favs, toggleFav, locale } = useSession(), c = useColors(), on = favs.has(id), t = common[locale];
  return <Tap onPress={() => void toggleFav(id)} accessibilityLabel={on ? t.removeFav : t.addFav} accessibilityState={{ selected: on }} style={{ width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", backgroundColor: over ? c.paper : undefined }}><Icon name={on ? "heartOn" : "heart"} tone={on ? "bad" : "ink"} /></Tap>;
}
export function DealTag({ deal }: { deal: string | null }) {
  const l = useLocale();
  if (deal !== "great" && deal !== "good" && deal !== "fair") return null;
  return <Tag label={label(labels[l].deal, deal)} tone={deal === "fair" ? "via" : "ok"} bg={deal === "fair" ? "viaSoft" : "okSoft"} />;
}
/** The whole card opens the ad; the heart is its own target. */
export function CarCard({ car, extra, wide }: { car: Card; extra?: React.ReactNode; wide?: number }) {
  const c = useColors(), l = useLocale(), d = labels[l];
  const facts = [String(car.year), `${num(l, car.km)} km`, label(d.fuel, car.fuel)].join(", ");
  return (
    <View style={{ width: wide, backgroundColor: c.paper, borderRadius: 14, overflow: "hidden" }}>
      <Tap onPress={() => router.push(`/listing/${car.id}`)} accessibilityLabel={`${car.sponsored ? `${common[l].sponsored}. ` : ""}${car.title}, ${eur(l, car.price)}, ${facts}, ${provinceName(car.province)}`}>
        <Photo k={car.photo} ratio={wide ? 4 / 3 : 16 / 10} />
        <View style={{ padding: 14, paddingTop: 12, gap: 3 }}>
          <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: 10, rowGap: 4 }}><Txt size="title" heavy>{eur(l, car.price)}</Txt>{!wide && <DealTag deal={car.deal} />}</View>
          <Txt bold numberOfLines={wide ? 1 : 2}>{car.title}</Txt>
          <Txt size="sub" tone="mute" numberOfLines={wide ? 1 : 2}>{facts}</Txt>
          <Txt size="sub" tone="mute" numberOfLines={1}>{provinceName(car.province)}{!wide && car.dealer ? `, ${car.dealer.name}` : ""}</Txt>
          {extra}
        </View>
      </Tap>
      {car.sponsored && <View style={{ position: "absolute", left: 10, top: 10 }}><Tag label={common[l].sponsored} tone="onObra" bg="obra" /></View>}
      <View style={{ position: "absolute", right: 8, top: 8 }}><Heart id={car.id} over /></View>
    </View>
  );
}
export function SmallCar({ car }: { car: Pick<Card, "id" | "title" | "price" | "photo"> }) {
  const l = useLocale(), c = useColors();
  return <Tap onPress={() => router.push(`/listing/${car.id}`)} style={{ flexDirection: "row", alignItems: "center", gap: 12, padding: 10, backgroundColor: c.paper, borderRadius: 12 }}><View style={{ width: 72 }}><Photo k={car.photo} radius={7} /></View><View style={{ flex: 1 }}><Txt bold numberOfLines={1}>{car.title}</Txt><Txt tone="mute">{eur(l, car.price)}</Txt></View><Icon name="next" size={16} tone="mute" /></Tap>;
}
const AD = {
  es: { why: "¿Por qué veo esto?", x: (a: string, p: string, w: string) => `Anunciante: ${a}. Lo paga: ${p}. Se muestra por lo que estás viendo (${w}). No usamos tus datos para elegir anuncios.`, any: "sin segmentación" },
  en: { why: "Why am I seeing this?", x: (a: string, p: string, w: string) => `Advertiser: ${a}. Paid by: ${p}. Shown because of what you are viewing (${w}). We do not use your data to choose ads.`, any: "no targeting" },
  ru: { why: "Почему я это вижу?", x: (a: string, p: string, w: string) => `Рекламодатель: ${a}. Платит: ${p}. Показано из-за того, что вы смотрите (${w}). Ваши данные для выбора рекламы не используются.`, any: "без таргетинга" },
};
export function AdBox({ ad }: { ad: Ad | undefined }) {
  const c = useColors(), l = useLocale(), [why, setWhy] = useState(false);
  if (!ad) return null;
  const where = [ad.province && provinceName(ad.province), ad.make && makeName(ad.make)].filter(Boolean).join(", ") || AD[l].any;
  return (
    <View style={{ backgroundColor: c.paper, borderRadius: 14, padding: 14, gap: 8 }}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap" }}><Tag label={common[l].ad} /><Tap onPress={() => setWhy(!why)} accessibilityState={{ expanded: why }} style={{ minHeight: 44, justifyContent: "center" }}><Txt size="foot" tone="via">{AD[l].why}</Txt></Tap></View>
      {why && <Txt size="foot" tone="mute">{AD[l].x(ad.advertiser, ad.payer, where)}</Txt>}
      <Tap accessibilityRole="link" onPress={() => void Linking.openURL(`${API}/api/ads/${ad.id}`)} style={{ flexDirection: "row", gap: 12, alignItems: "center" }}>{ad.image && <View style={{ width: 88 }}><Photo k={ad.image} radius={7} /></View>}<View style={{ flex: 1, gap: 2 }}><Txt bold>{ad.title}</Txt><Txt size="sub">{ad.body}</Txt><Txt size="sub" bold tone="via">{ad.cta}</Txt></View></Tap>
    </View>
  );
}
