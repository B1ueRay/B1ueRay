import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, FlatList, KeyboardAvoidingView, Linking, Platform, StyleSheet, TextInput, View } from "react-native";
import { router, Stack, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { chat } from "@/i18n/chat";
import { common } from "@/i18n/common";
import { dateTime, eur } from "@/lib/format";
import { Alert } from "~/alert";
import { act, get, type Msg, type Reply, type Thread as T } from "~/api";
import { SmallCar } from "~/cards";
import { enablePush, pushAsked, pushAvailable, markAsked } from "~/push";
import { app } from "~/strings";
import { FONT, TYPE, useColors } from "~/theme";
import { Btn, errorText, Icon, IconBtn, Input, Note, Sheet, State, Tap, Txt, useGet, useSignedIn } from "~/ui";

export default function Thread() {
  const { id } = useLocalSearchParams<{ id: string }>(), { locale: l, refresh } = useSignedIn(), t = chat[l], a = app[l], c = useColors(), i = useSafeAreaInsets(), q = useGet<T>(`thread/${id}`, false), d = q.data;
  const [text, setText] = useState(""), [busy, setBusy] = useState(false), [err, setErr] = useState(""), [off, setOff] = useState(false), [offer, setOffer] = useState(false), [amount, setAmount] = useState(""), [ask, setAsk] = useState(false), last = useRef(0);
  const setData = q.set, merge = useCallback((n: T) => setData((o) => {
    const seen = new Set(o.messages.map((m) => m.id)), st = new Map(n.offers.map((x) => [x.id, x.status]));
    return { ...o, ...n, messages: [...o.messages, ...n.messages.filter((m) => !seen.has(m.id))].sort((x, y) => x.id - y.id).map((m) => (st.has(m.id) ? { ...m, status: st.get(m.id)! } : m)) };
  }), [setData]);
  useEffect(() => { last.current = d?.messages.at(-1)?.id ?? 0; }, [d?.messages]);
  const loaded = !!d;
  const poll = useCallback(async () => { try { merge(await get<T>(`thread/${id}?after=${last.current}`)); setOff(false); } catch { setOff(true); } }, [id, merge]);
  // Every five seconds while the thread is on screen and the app is in front
  useFocusEffect(useCallback(() => {
    if (!loaded) return;
    void refresh();
    let stop = false, timer: ReturnType<typeof setTimeout>;
    const tick = async () => { if (AppState.currentState !== "background") await poll(); if (!stop) timer = setTimeout(() => void tick(), 5000); };
    timer = setTimeout(() => void tick(), 5000);
    return () => { stop = true; clearTimeout(timer); };
  }, [loaded, poll, refresh]));
  const run = async (name: string, body: object, ok?: () => void) => { setBusy(true); setErr(""); try { const r = await act<Reply>(name, body); if (r.ok) { ok?.(); await poll(); } else setErr(r.error ?? common[l].error); } catch (e) { setErr(errorText(l, e)); } finally { setBusy(false); } };
  const send = () => { const v = text.trim(); if (v && !busy) void run("chat.send", { id: Number(id), body: v }, () => { setText(""); void (async () => { if (pushAvailable() && !(await pushAsked())) setAsk(true); })(); }); };
  if (!d) return <State q={q} />;
  const report = (m: Msg) => router.push({ pathname: "/report", params: { type: "message", id: String(m.id) } });
  const menu = () => Alert.alert(d.name || t.user, d.blocked === "me" ? undefined : t.blockAsk, [d.blocked === "me" ? { text: t.unblock, onPress: () => void run("chat.block", { id: Number(id), on: false }) } : { text: t.block, style: "destructive", onPress: () => void run("chat.block", { id: Number(id), on: true }) }, { text: common[l].cancel, style: "cancel" }]);
  const live = !!d.listing?.live, open = !d.blocked;
  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined} keyboardVerticalOffset={i.top + 44}>
      <Stack.Screen options={{ title: d.name || t.user, headerRight: () => (d.blocked === "other" ? null : <IconBtn name="more" label={d.blocked === "me" ? t.unblock : t.block} onPress={menu} />) }} />
      {d.listing && <View style={{ paddingHorizontal: 12, paddingBottom: 6 }}><SmallCar car={d.listing} /></View>}
      <FlatList inverted data={[...d.messages].reverse()} keyExtractor={(m) => String(m.id)} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 14, gap: 12 }} accessibilityLabel={t.log}
        ListHeaderComponent={<>{d.canReview && <Btn kind="line" icon="star" label={t.review.title} onPress={() => router.push(`/review/${id}`)} />}{d.review && !d.buyer && !d.review.reply && <Btn kind="line" icon="star" label={t.review.reply} onPress={() => router.push({ pathname: "/review/[id]", params: { id, review: String(d.review!.id), text: d.review!.body } })} />}</>}
        ListFooterComponent={<Note icon="shield">{t.safe}</Note>}
        renderItem={({ item: m }) => (
          <View style={{ alignSelf: m.mine ? "flex-end" : "flex-start", maxWidth: "86%", gap: 4, alignItems: m.mine ? "flex-end" : "flex-start" }}>
            <View style={{ backgroundColor: m.mine ? c.viaFill : c.paper, borderRadius: 16, paddingHorizontal: 14, paddingTop: 10, paddingBottom: 8 }}>
              {m.kind === "offer" && <Txt size="head" heavy tone={m.mine ? "onVia" : "ink"}>{(m.mine ? t.offerMine : t.offerTheirs)(eur(l, m.amount ?? 0))}</Txt>}
              {!!m.body && <Txt selectable tone={m.mine ? "onVia" : "ink"}>{m.body}</Txt>}
              {m.kind === "offer" && m.status && <Txt size="sub" tone={m.mine ? "onVia" : "mute"}>{t.offerStatus[m.status as keyof typeof t.offerStatus]}</Txt>}
            </View>
            {m.risks?.map((r) => <Note key={r} tone="bad" icon="warn">{t.risk[r]}</Note>)}
            {m.kind === "offer" && !m.mine && m.status === "open" && open && <View style={{ gap: 6 }}><View style={{ flexDirection: "row", gap: 8 }}><Btn label={t.accept} disabled={busy} onPress={() => void run("chat.answer", { id: m.id, accept: true })} /><Btn kind="line" label={t.decline} disabled={busy} onPress={() => void run("chat.answer", { id: m.id, accept: false })} /></View><Txt size="foot" tone="mute">{t.offerNote}</Txt></View>}
            <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}><Txt size="foot" tone="mute">{dateTime(l, m.at)}</Txt>{!m.mine && <Tap onPress={() => report(m)} accessibilityLabel={t.report} hitSlop={10}><Txt size="foot" tone="via">{t.reportShort}</Txt></Tap>}</View>
          </View>)} />
      <View style={{ backgroundColor: c.paper, borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.line, paddingHorizontal: 10, paddingTop: 8, paddingBottom: Math.max(i.bottom, 10), gap: 8 }}>
        {off && <Txt size="sub" bold tone="bad" accessibilityLiveRegion="polite">{t.offline}</Txt>}{!!err && <Txt size="sub" bold tone="bad" accessibilityLiveRegion="polite">{err}</Txt>}
        {!live && <Txt size="sub" tone="mute">{t.notLive}</Txt>}
        {open ? <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 4 }}>
          {d.buyer && live && <IconBtn name="tag" label={t.makeOffer} onPress={() => { setAmount(""); setOffer(true); }} />}
          <TextInput value={text} onChangeText={setText} multiline maxLength={2000} placeholder={t.write} accessibilityLabel={t.write} placeholderTextColor={c.mute} style={{ flex: 1, minHeight: 44, maxHeight: 130, borderWidth: 1, borderColor: c.input, borderRadius: 22, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 8, color: c.ink, fontFamily: FONT.r, fontSize: TYPE.body }} />
          <Tap onPress={send} disabled={!text.trim() || busy} accessibilityLabel={t.send} style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}><Icon name="send" size={34} tone="via" /></Tap>
        </View> : <View style={{ gap: 8 }}><Txt tone="mute" style={{ textAlign: "center" }}>{d.blocked === "me" ? t.blockedMe : t.blockedOther}</Txt>{d.blocked === "me" && <Btn kind="line" label={t.unblock} busy={busy} onPress={() => void run("chat.block", { id: Number(id), on: false })} />}</View>}
      </View>
      <Sheet open={offer} title={t.makeOffer} onClose={() => setOffer(false)}><View style={{ padding: 16, gap: 16 }}>
        <Input label={t.offerLabel} hint={d.listing ? t.asking(eur(l, d.listing.price)) : undefined} value={amount} onChangeText={setAmount} keyboardType="number-pad" maxLength={10} autoFocus error={err || undefined} /><Txt size="sub" tone="mute">{t.offerNote}</Txt>
        <Btn label={t.offerSend} busy={busy} disabled={!Number(amount.replace(/\D/g, ""))} onPress={() => void run("chat.offer", { id: Number(id), amount: Number(amount.replace(/\D/g, "")) }, () => setOffer(false))} />
      </View></Sheet>
      <PushAsk open={ask} onClose={() => { setAsk(false); void markAsked(); }} />
    </KeyboardAvoidingView>
  );
}
/** Asked after the first message sent, when an answer is worth hearing about */
function PushAsk({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { locale: l } = useSignedIn(), a = app[l], [st, set] = useState<"" | "busy" | "denied" | "failed">("");
  const go = async () => { set("busy"); const r = await enablePush(); if (r === "on") onClose(); else set(r); };
  return <Sheet open={open} title={a.pushTitle} onClose={onClose}><View style={{ padding: 20, gap: 16, flex: 1, justifyContent: "center" }}><Icon name="bell" size={44} tone="via" /><Txt size="title" heavy accessibilityRole="header">{a.pushAsk}</Txt><Txt tone="mute">{a.pushAskX}</Txt>{(st === "denied" || st === "failed") && <Note tone="bad">{st === "denied" ? a.pushOff : a.pushFail}</Note>}{st === "denied" ? <Btn label={a.openSettings} onPress={() => void Linking.openSettings()} /> : <Btn label={a.pushYes} busy={st === "busy"} onPress={() => void go()} />}<Btn kind="text" label={a.later} onPress={onClose} /></View></Sheet>;
}
