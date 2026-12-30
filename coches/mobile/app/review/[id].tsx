import { useState } from "react";
import { View } from "react-native";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { chat } from "@/i18n/chat";
import { common } from "@/i18n/common";
import { day } from "@/lib/format";
import { dayInSpain, REVIEW_DAYS } from "@/lib/review-rules";
import { act, type Reply } from "~/api";
import { Btn, errorText, Icon, Input, Label, Note, Screen, Select, Tap, Txt, useSignedIn } from "~/ui";
/** Buyer rates the seller; with ?review= the seller answers instead. */
export default function Review() {
  const p = useLocalSearchParams<{ id: string; review?: string; text?: string }>(), { locale: l } = useSignedIn(), t = chat[l].review, [rating, setRating] = useState(0), [body, setBody] = useState(""), [date, setDate] = useState(dayInSpain()), [st, set] = useState<Reply & { busy?: boolean }>({}), reply = !!p.review;
  const go = async () => { set({ busy: true }); try { const r = reply ? await act("review.reply", { reviewId: Number(p.review), reply: body }) : await act("review", { conversationId: Number(p.id), rating, body, experienceDate: date }); if (r.ok) router.back(); else set(r); } catch (e) { set({ error: errorText(l, e) }); } };
  return (
    <Screen footer={<Btn label={reply ? t.replySend : t.send} busy={st.busy} disabled={!body.trim() || (!reply && !rating)} onPress={() => void go()} />}>
      <Stack.Screen options={{ title: reply ? t.reply : t.title, headerLeft: () => <Tap onPress={() => router.back()} style={{ minHeight: 44, justifyContent: "center", paddingHorizontal: 8 }}><Txt tone="via">{common[l].cancel}</Txt></Tap> }} />
      {reply ? <Note>{p.text ?? ""}</Note> : <><Txt tone="mute">{t.text}</Txt>
        <View style={{ gap: 4 }}><Label>{t.rating}</Label><View accessibilityRole="radiogroup" style={{ flexDirection: "row" }}>{[1, 2, 3, 4, 5].map((n) => <Tap key={n} accessibilityRole="radio" accessibilityLabel={t.stars(n)} accessibilityState={{ checked: rating === n }} onPress={() => setRating(n)} style={{ width: 50, height: 50, alignItems: "center", justifyContent: "center" }}><Icon name={n <= rating ? "star" : "starOff"} size={34} tone="via" /></Tap>)}</View>{st.fields?.rating && <Txt size="foot" bold tone="bad">{st.fields.rating}</Txt>}</View>
        <Select label={t.date} hint={t.dateHint} value={date} options={Array.from({ length: REVIEW_DAYS + 1 }, (_, i) => ({ value: dayInSpain(i), label: day(l, `${dayInSpain(i)}T12:00:00Z`) }))} onChange={setDate} error={st.fields?.experienceDate} /></>}
      <Input label={reply ? t.reply : t.body} hint={reply ? t.replyHint : t.bodyHint} value={body} onChangeText={setBody} multiline maxLength={reply ? 1000 : 1500} error={st.fields?.body ?? st.fields?.reply} />
      {st.error && <Note tone="bad" icon="warn">{st.error}</Note>}
    </Screen>
  );
}
