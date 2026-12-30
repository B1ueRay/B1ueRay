import { useState } from "react";
import { View } from "react-native";
import { reportsDict } from "@/i18n/reports";
import { label } from "@/i18n/labels";
import { day } from "@/lib/format";
import { act, type Reply } from "~/api";
import { useColors } from "~/theme";
import { Btn, Empty, errorText, Input, Note, Row, Screen, State, Txt, useGet, useSignedIn } from "~/ui";
type D = { id: number; targetType: string; targetId: string; action: string; ground: string; facts: string; automated: boolean; appealStatus: string | null; appealResponse: string | null; at: string; until: string };
export default function Decisions() {
  const { locale: l } = useSignedIn(), t = reportsDict[l], q = useGet<{ items: D[] }>("decisions");
  return <Screen refresh={q.refresh}>{!q.data ? <State q={q} /> : !q.data.items.length ? <Empty icon="shield" title={t.decEmpty} text={t.decEmptyText} /> : <><Txt tone="mute">{t.decIntro}</Txt>{q.data.items.map((d) => <Item key={d.id} d={d} />)}</>}</Screen>;
}
/** Statement of reasons (DSA art. 17) and the internal complaint (art. 20) */
function Item({ d }: { d: D }) {
  const { locale: l } = useSignedIn(), t = reportsDict[l], c = useColors(), [text, setText] = useState(""), [st, set] = useState<Reply & { busy?: boolean }>({}), last = new Date(d.until), open = !d.appealStatus && last > new Date() && !st.ok;
  const go = async () => { set({ busy: true }); try { set(await act("appeal", { decision: d.id, appeal: text })); } catch (e) { set({ error: errorText(l, e) }); } };
  return (
    <View style={{ backgroundColor: c.paper, borderRadius: 14, padding: 14, gap: 10 }}>
      <Txt size="head" heavy accessibilityRole="header">{label(t.target, d.targetType)}: {label(t.action, d.action).toLowerCase()}</Txt>
      <View style={{ marginHorizontal: -14 }}><Row label={t.when} value={day(l, d.at)} /><Row label={t.ground} value={label(t.grounds, d.ground)} /><Row label={t.facts} value={d.facts} last /></View>
      <Txt size="sub" tone="mute">{d.automated ? t.auto : t.human} {t.scopeText}</Txt>
      {d.appealStatus && <Note>{`${label(t.appealState, d.appealStatus)}${d.appealResponse ? `. ${t.answer}: ${d.appealResponse}` : ""}`}</Note>}
      {open && <><Txt size="sub" tone="mute">{t.redressText(day(l, last))}</Txt><Input label={t.appealLabel} value={text} onChangeText={setText} multiline maxLength={5000} error={st.fields?.appeal ?? st.error} /><Btn kind="line" label={t.appealSend} busy={st.busy} disabled={!text.trim()} onPress={() => void go()} /></>}
      {st.ok && <Note tone="ok" icon="check">{t.appealSent}</Note>}
    </View>
  );
}
