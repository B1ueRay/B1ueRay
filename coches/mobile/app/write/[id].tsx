import { useState } from "react";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { View } from "react-native";
import { common } from "@/i18n/common";
import { listing as dict } from "@/i18n/listing";
import { act, type Detail } from "~/api";
import { SmallCar } from "~/cards";
import { useSignedIn, Btn, errorText, Input, Note, Screen, State, Tap, Txt, useGet } from "~/ui";
import { app } from "~/strings";
export default function Write() {
  const { id } = useLocalSearchParams<{ id: string }>(), { locale: l } = useSignedIn(), t = dict[l], q = useGet<Detail>(`listing/${id}`, false), [body, setBody] = useState(t.msgDefault), [offer, setOffer] = useState(""), [err, setErr] = useState(""), [busy, setBusy] = useState(false);
  const go = async () => {
    setBusy(true); setErr("");
    try { const n = Number(offer.replace(/\D/g, "")), r = await act("chat.start", { id: Number(id), body, ...(n ? { offer: n } : {}) }); if (r.ok) router.replace(`/thread/${r.data!.id}`); else setErr(r.error ?? common[l].error); }
    catch (e) { setErr(errorText(l, e)); } finally { setBusy(false); }
  };
  return (
    <Screen footer={q.data ? <Btn label={t.sendMsg} icon="send" busy={busy} disabled={!body.trim() && !offer} onPress={() => void go()} /> : undefined}>
      <Stack.Screen options={{ headerLeft: () => <Tap onPress={() => router.back()} style={{ minHeight: 44, justifyContent: "center", paddingHorizontal: 8 }}><Txt tone="via">{common[l].cancel}</Txt></Tap> }} />
      {!q.data ? <State q={q} /> : <><View pointerEvents="none"><SmallCar car={q.data.listing} /></View>
        <Input label={t.msg} value={body} onChangeText={setBody} multiline maxLength={2000} />
        <Input label={t.offerLabel} hint={app[l].offerHint} value={offer} onChangeText={setOffer} keyboardType="number-pad" maxLength={10} />
        {!!err && <Note tone="bad" icon="warn">{err}</Note>}<Note icon="shield">{t.phoneNote}</Note></>}
    </Screen>
  );
}
