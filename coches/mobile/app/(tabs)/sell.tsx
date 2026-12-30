import { useState } from "react";
import { View } from "react-native";
import { router } from "expo-router";
import { CATEGORIES } from "@/data/catalog";
import { account } from "@/i18n/account";
import { common } from "@/i18n/common";
import { label, labels } from "@/i18n/labels";
import { publish } from "@/i18n/publish";
import { day, eur } from "@/lib/format";
import { Alert } from "~/alert";
import { act, type Mine, type Reply } from "~/api";
import { Photo } from "~/cards";
import { useSession } from "~/session";
import { app } from "~/strings";
import { useColors, type Colors } from "~/theme";
import { Btn, Empty, errorText, Gate, Options, Screen, Sheet, State, Tag, Tap, Txt, useGet } from "~/ui";

type Ad = Mine["items"][number];
const TONE: Record<string, [keyof Colors, keyof Colors]> = { active: ["ok", "okSoft"], pending: ["via", "viaSoft"], rejected: ["bad", "badSoft"], removed: ["bad", "badSoft"], expired: ["bad", "badSoft"] };
export default function Sell() {
  const { signedIn, locale: l } = useSession(), t = account[l].ads, a = app[l], c = useColors(), q = useGet<Mine>(signedIn ? "mine" : null), [pick, setPick] = useState(false), [busy, setBusy] = useState(false), [menu, setMenu] = useState<Ad | null>(null);
  const create = async (category: string) => {
    setPick(false); setBusy(true);
    try { const r = await act<Reply>("listing.create", { category }); if (r.ok) router.push(`/edit/${r.data!.id}`); else Alert.alert(r.error === "drafts" ? publish[l].fail.drafts : common[l].error); } catch (e) { Alert.alert(errorText(l, e)); } finally { setBusy(false); }
  };
  const run = async (name: string, body: object) => { try { const r = await act<Reply>(name, body); if (!r.ok) Alert.alert(r.error ?? common[l].error); await q.reload(); } catch (e) { Alert.alert(errorText(l, e)); } };
  const sure = (text: string, yes: string, go: () => void) => Alert.alert(menu?.title || t.untitled, text, [{ text: yes, style: "destructive", onPress: go }, { text: common[l].cancel, style: "cancel" }]);
  const pickMove = (x: Ad, v: string) => {
    setMenu(null);
    if (v === "view") router.push(`/listing/${x.id}`); else if (v === "edit") router.push(`/edit/${x.id}`); else if (v === "appeal") router.push("/decisions");
    // iOS cannot open an alert while the sheet is still closing
    else if (v === "delete") setTimeout(() => sure(t.askDelete, t.delete, () => void run("listing.delete", { id: x.id })), 450);
    else if (v === "sold") setTimeout(() => sure(t.askSold, t.sold, () => void run("listing.move", { id: x.id, move: v })), 450);
    else void run("listing.move", { id: x.id, move: v });
  };
  if (!signedIn) return <Screen title={a.tabs.sell}><Gate icon="car" title={a.gateSell} text={a.gateSellX} /></Screen>;
  return (
    <Screen title={t.title} refresh={q.refresh}>
      {!q.data ? <State q={q} /> : <>
        {q.data.items.length > 0 && <><Btn kind="obra" icon="sell" label={t.new} busy={busy} onPress={() => setPick(true)} /><Txt size="sub" tone="mute">{t.usage(q.data.used, q.data.limit)}</Txt></>}
        {!q.data.items.length && <Empty icon="car" title={t.empty} text={t.emptyText}><Btn kind="obra" label={t.new} busy={busy} onPress={() => setPick(true)} /></Empty>}
        {q.data.items.map((x) => { const [fg, bg] = TONE[x.status] ?? ["mute", "bg"], raw = x.status === "draft" || x.status === "rejected"; return (
          <View key={x.id} style={{ backgroundColor: c.paper, borderRadius: 14, padding: 12, gap: 10 }}>
            <Tap onPress={() => (x.status === "removed" ? router.push("/decisions") : raw ? router.push(`/edit/${x.id}`) : setMenu(x))} style={{ flexDirection: "row", gap: 12 }}>
              <View style={{ width: 104 }}><Photo k={x.photo} radius={8} /></View>
              <View style={{ flex: 1, gap: 3 }}><Tag label={label(labels[l].status, x.status)} tone={fg} bg={bg} /><Txt bold numberOfLines={2}>{x.title || t.untitled}</Txt>{x.price > 0 && <Txt>{eur(l, x.price)}</Txt>}{x.expiresAt && (x.status === "active" || x.status === "expired") && <Txt size="foot" tone="mute">{(x.status === "active" ? t.until : t.expired)(day(l, x.expiresAt))}</Txt>}</View>
            </Tap>
            {!raw && x.status !== "pending" && <View style={{ flexDirection: "row", flexWrap: "wrap", columnGap: 16 }}>{([[t.views, x.views], [t.phone, x.phoneViews], [t.chats, x.chats]] as const).map(([k, n]) => <Txt key={k} size="sub" tone="mute">{k}: <Txt size="sub" bold>{n}</Txt></Txt>)}</View>}
            {x.reason && x.reason !== "owner" && (x.status === "rejected" || x.status === "removed") && <Txt size="sub" tone="bad">{t.reason}: {x.reason}</Txt>}
            <View style={{ flexDirection: "row", gap: 8 }}>
              {x.status !== "sold" && x.status !== "removed" && <Btn kind="line" label={raw ? t.finish : t.edit} onPress={() => router.push(`/edit/${x.id}`)} style={{ flex: 1, minHeight: 46 }} />}
              <Btn kind="line" label={t.more} onPress={() => setMenu(x)} style={{ flex: 1, minHeight: 46 }} />
            </View>
          </View>); })}
      </>}
      <Sheet open={pick} title={publish[l].pick} onClose={() => setPick(false)}><Options value="" options={CATEGORIES.map((x) => ({ value: x, label: labels[l].category[x] }))} onPick={(v) => void create(v)} /></Sheet>
      <Sheet open={!!menu} title={menu?.title || t.untitled} onClose={() => setMenu(null)}>{menu && <Options value="" onPick={(v) => pickMove(menu, v)} options={([
        ["view", t.view, menu.live || menu.status !== "draft"], ["edit", t.edit, menu.status !== "sold" && menu.status !== "removed"], ["renew", t.renew, menu.canRenew], ["pause", t.pause, menu.status === "active"], ["resume", t.resume, menu.status === "paused" && !menu.canRenew], ["withdraw", t.withdraw, menu.status === "pending"], ["sold", t.sold, ["active", "paused", "expired"].includes(menu.status)], ["appeal", t.appeal, menu.status === "rejected" || menu.status === "removed"], ["delete", t.delete, menu.status !== "removed"],
      ] as [string, string, boolean][]).filter((o) => o[2]).map(([value, lb]) => ({ value, label: lb }))} />}</Sheet>
    </Screen>
  );
}
