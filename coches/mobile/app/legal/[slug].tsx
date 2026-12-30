import { useLocalSearchParams } from "expo-router";
import { Markdown } from "~/markdown";
import { Screen, State, Txt, useGet } from "~/ui";
export default function Legal() { const q = useGet<{ title: string; body: string }>(`legal/${encodeURIComponent(useLocalSearchParams<{ slug: string }>().slug)}`, false); return <Screen>{!q.data ? <State q={q} /> : <><Txt size="title" heavy accessibilityRole="header">{q.data.title}</Txt><Markdown>{q.data.body}</Markdown></>}</Screen>; }
