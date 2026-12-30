import { useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Linking, PanResponder, Platform, useWindowDimensions, View } from "react-native";
import * as Docs from "expo-document-picker";
import { Image } from "expo-image";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import * as Picker from "expo-image-picker";
import { publish } from "@/i18n/publish";
import { common } from "@/i18n/common";
import { MAX_PHOTOS } from "@/lib/listing-rules";
import { Alert } from "./alert";
import { ApiError, media, send, upload } from "./api";
import { Photo } from "./cards";
import { useLocale } from "./session";
import { app } from "./strings";
import { useColors } from "./theme";
import { Btn, errorText, H, Icon, Note, Options, Sheet, Tag, Tap, Txt } from "./ui";

export type P = { id: number; key: string };
type Job = { n: number; uri: string; progress: number; error?: string };
/** Shrinks on the phone: less data to send, HEIC becomes JPEG, and the place where the photo was taken stays here. */
async function shrink(a: { uri: string; width: number; height: number }) {
  const ctx = ImageManipulator.manipulate(a.uri), big = Math.max(a.width, a.height) > 2000;
  if (big) ctx.resize(a.width >= a.height ? { width: 2000 } : { height: 2000 });
  return (await (await ctx.renderAsync()).saveAsync({ format: SaveFormat.JPEG, compress: 0.86 })).uri;
}
export function Photos({ id, photos, onChange, onStatus, error }: { id: number; photos: P[]; onChange: (f: (p: P[]) => P[]) => void; onStatus: (s: string) => void; error?: string }) {
  const l = useLocale(), t = publish[l], a = app[l], c = useColors(), { width } = useWindowDimensions(), [jobs, setJobs] = useState<Job[]>([]), [menu, setMenu] = useState<P | null>(null), [plate, setPlate] = useState<P | null>(null), [busy, setBusy] = useState(false), seq = useRef(0), chain = useRef(Promise.resolve()), cell = (Math.min(width, 700) - 32 - 10) / 2;
  const why = (e: unknown) => { const x = e as ApiError; return x.code === "tooBig" ? t.up.tooBig : x.code === "type" ? t.up.type : x.code === "many" ? t.up.many(MAX_PHOTOS) : x.code === "last" ? t.up.last : x.status === 0 || x.status === 401 || x.status === 429 ? errorText(l, x) : t.up.failed; };
  // One at a time: the order the person picked is the order in the ad
  const run = (job: Job) => { chain.current = chain.current.then(async () => {
    const put = (x: Partial<Job>) => setJobs((j) => j.map((y) => (y.n === job.n ? { ...y, ...x } : y)));
    put({ error: undefined, progress: 0 });
    try {
      const blob = Platform.OS === "web" ? await (await fetch(job.uri)).blob() : undefined;
      const r = await upload<{ photo: P; status: string }>(`/api/listings/${id}/photos`, job.uri, blob, (progress) => put({ progress }));
      onChange((p) => [...p, { id: r.photo.id, key: r.photo.key }]); onStatus(r.status); setJobs((j) => j.filter((y) => y.n !== job.n));
    } catch (e) { put({ error: why(e) }); }
  }); };
  const add = async (from: "camera" | "library") => {
    const left = MAX_PHOTOS - photos.length - jobs.length;
    if (left <= 0) return Alert.alert(t.up.many(MAX_PHOTOS));
    if (from === "camera") { const p = await Picker.requestCameraPermissionsAsync(); if (!p.granted) return Alert.alert(a.camOff, undefined, [{ text: a.openSettings, onPress: () => void Linking.openSettings() }, { text: common[l].cancel, style: "cancel" }]); }
    const r = await (from === "camera" ? Picker.launchCameraAsync({ mediaTypes: ["images"] }) : Picker.launchImageLibraryAsync({ mediaTypes: ["images"], allowsMultipleSelection: true, selectionLimit: left, orderedSelection: true })).catch(() => null);
    if (!r || r.canceled) return;
    setBusy(true);
    for (const x of r.assets.slice(0, left)) { const uri = await shrink(x).catch(() => x.uri), job = { n: ++seq.current, uri, progress: 0 }; setJobs((j) => [...j, job]); run(job); }
    setBusy(false);
  };
  const order = async (next: P[]) => { const before = photos; onChange(() => next); try { await send(`/api/listings/${id}/photos`, "PATCH", { order: next.map((p) => p.id) }); } catch (e) { onChange(() => before); Alert.alert(why(e)); } };
  const pick = (p: P, v: string) => {
    const i = photos.findIndex((x) => x.id === p.id), move = (to: number) => { const n = photos.filter((x) => x.id !== p.id); n.splice(to, 0, p); void order(n); };
    setMenu(null);
    if (v === "cover") move(0); else if (v === "back") move(i - 1); else if (v === "on") move(i + 1); else if (v === "plate") setTimeout(() => setPlate(p), 400);
    else void send<{ status: string }>(`/api/listings/${id}/photos/${p.id}`, "DELETE").then((r) => { onChange((x) => x.filter((y) => y.id !== p.id)); onStatus(r.status); }).catch((e) => Alert.alert(why(e)));
  };
  const idx = menu ? photos.findIndex((x) => x.id === menu.id) : -1;
  return (
    <View style={{ gap: 14 }}>
      <Txt tone="mute">{t.photoTips}</Txt>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>{Platform.OS !== "web" && <Btn icon="camera" label={a.camera} onPress={() => void add("camera")} style={{ flexGrow: 1 }} />}<Btn kind="line" icon="photo" label={a.library} busy={busy} onPress={() => void add("library")} style={{ flexGrow: 1 }} /></View>
      {error && <Note tone="bad" icon="warn">{error}</Note>}
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
        {photos.map((p, i) => <Tap key={p.id} onPress={() => setMenu(p)} accessibilityLabel={`${t.photoN(i + 1)}${i ? "" : `, ${t.cover}`}. ${a.photoActions}`} style={{ width: cell }}><Photo k={p.key} radius={10} />{!i && <View style={{ position: "absolute", left: 8, top: 8 }}><Tag label={t.cover} tone="onObra" bg="obra" /></View>}<View style={{ position: "absolute", right: 6, bottom: 6, backgroundColor: c.paper, borderRadius: 14, padding: 3 }}><Icon name="more" size={22} tone="via" /></View></Tap>)}
        {jobs.map((j) => <View key={j.n} style={{ width: cell, gap: 6 }}><Image source={{ uri: j.uri }} contentFit="cover" style={{ width: cell, aspectRatio: 4 / 3, borderRadius: 10, opacity: 0.5 }} />{j.error ? <><Txt size="foot" bold tone="bad">{j.error}</Txt><View style={{ flexDirection: "row", gap: 6 }}><Btn kind="text" label={t.up.retry} onPress={() => run(j)} style={{ paddingHorizontal: 0, flex: 1 }} /><Btn kind="text" label={common[l].delete} onPress={() => setJobs((x) => x.filter((y) => y.n !== j.n))} style={{ paddingHorizontal: 0, flex: 1 }} /></View></> : <View accessible accessibilityRole="progressbar" accessibilityLabel={a.sending} accessibilityValue={{ min: 0, max: 100, now: Math.round(j.progress * 100) }} style={{ position: "absolute", left: 0, right: 0, top: 0, aspectRatio: 4 / 3, alignItems: "center", justifyContent: "center", gap: 6 }}><ActivityIndicator color={c.via} /><Txt size="foot" bold>{Math.round(j.progress * 100)} %</Txt></View>}</View>)}
      </View>
      <Note icon="hide">{t.plateTip}</Note>
      <Sheet open={!!menu} title={menu ? t.photoN(idx + 1) : ""} onClose={() => setMenu(null)}>{menu && <Options value="" onPick={(v) => pick(menu, v)} options={[...(idx > 0 ? [{ value: "cover", label: t.makeCover }, { value: "back", label: t.moveBack }] : []), ...(idx < photos.length - 1 ? [{ value: "on", label: t.moveOn }] : []), { value: "plate", label: t.hidePlate }, { value: "delete", label: t.deletePhoto }]} />}</Sheet>
      {plate && <Plate id={id} photo={plate} onClose={() => setPlate(null)} onDone={(n) => { onChange((x) => x.map((y) => (y.id === n.id ? n : y))); setPlate(null); }} />}
    </View>
  );
}
type Box = { x: number; y: number; w: number; h: number };
/** The person draws a box over the plate; the server pixelates it and deletes the original. */
function Plate({ id, photo, onClose, onDone }: { id: number; photo: P; onClose: () => void; onDone: (p: P) => void }) {
  const l = useLocale(), t = publish[l], c = useColors(), { width, height } = useWindowDimensions(), [ratio, setRatio] = useState(4 / 3), [box, setBox] = useState<Box | null>(null), [busy, setBusy] = useState(false), [err, setErr] = useState("");
  const W = Math.min(width - 32, height * 0.5 * ratio), Hh = W / ratio, size = useRef({ W, H: Hh }), from = useRef({ x: 0, y: 0 });
  useEffect(() => { size.current = { W, H: Hh }; }, [W, Hh]);
  const pan = useMemo(() => {
    const clamp = (v: number, m: number) => Math.min(m, Math.max(0, v));
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true, onMoveShouldSetPanResponder: () => true, onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (e) => { from.current = { x: e.nativeEvent.locationX, y: e.nativeEvent.locationY }; setBox(null); },
      onPanResponderMove: (_, g) => { const { W: w, H: h } = size.current, a = clamp(from.current.x, w), b = clamp(from.current.y, h), x = clamp(from.current.x + g.dx, w), y = clamp(from.current.y + g.dy, h); setBox({ x: Math.min(a, x), y: Math.min(b, y), w: Math.abs(x - a), h: Math.abs(y - b) }); },
    });
  }, []);
  const ok = !!box && box.w > 12 && box.h > 6;
  const go = async () => {
    if (!box) return; setBusy(true); setErr("");
    try { const r = await send<{ photo: P }>(`/api/listings/${id}/photos/${photo.id}`, "POST", { x: box.x / W, y: box.y / Hh, w: Math.min(box.w / W, 1 - box.x / W), h: Math.min(box.h / Hh, 1 - box.y / Hh) }); onDone({ id: r.photo.id, key: r.photo.key }); } catch (e) { setErr((e as ApiError).status ? t.up.failed : errorText(l, e)); } finally { setBusy(false); }
  };
  return (
    <Sheet open title={t.plateTitle} onClose={onClose}><View style={{ padding: 16, gap: 14 }}>
      <Txt>{app[l].dragPlate}</Txt>
      <View style={{ width: W, height: Hh, alignSelf: "center" }}>
        <Image source={{ uri: media(photo.key, "l") }} onLoad={(e) => setRatio(e.source.width / e.source.height)} contentFit="fill" style={{ width: W, height: Hh, borderRadius: 6 }} />
        {box && <View pointerEvents="none" accessibilityLabel={t.plateBox} style={{ position: "absolute", left: box.x, top: box.y, width: box.w, height: box.h, backgroundColor: "rgba(23,32,44,.75)", borderWidth: 2, borderColor: c.obra }} />}
        <View {...pan.panHandlers} testID="plate" style={{ position: "absolute", inset: 0 }} />
      </View>
      <Txt size="sub" tone="mute">{t.platePerm}</Txt>{!!err && <Note tone="bad" icon="warn">{err}</Note>}
      <Btn label={t.plateApply} busy={busy} disabled={!ok} onPress={() => void go()} />
    </View></Sheet>
  );
}
/** DGT vehicle report: only our team sees the file */
export function ReportFile({ id, status, onChange }: { id: number; status: string; onChange: (s: string) => void }) {
  const l = useLocale(), t = publish[l], c = useColors(), [busy, setBusy] = useState(false), [err, setErr] = useState("");
  const go = async () => {
    const r = await Docs.getDocumentAsync({ type: "application/pdf", copyToCacheDirectory: true }).catch(() => null);
    if (!r || r.canceled) return;
    const f = r.assets[0]; setErr("");
    if ((f.size ?? 0) > 5 * 1024 * 1024) { setErr(t.up.pdf); return; }
    setBusy(true);
    try { const x = await upload<{ status?: string }>(`/api/listings/${id}/report`, f.uri, Platform.OS === "web" ? await (await fetch(f.uri)).blob() : undefined, () => {}, { name: "informe.pdf", type: "application/pdf" }); onChange(x.status ?? "pending"); } catch (e) { const x = e as ApiError; setErr(x.status === 0 || x.status === 429 ? errorText(l, x) : t.up.pdf); } finally { setBusy(false); }
  };
  return <View style={{ backgroundColor: c.paper, borderRadius: 14, padding: 14, gap: 10 }}><View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 10 }}><H>{t.reportTitle}</H><Tag label={t.reportStatus[status as keyof typeof t.reportStatus] ?? status} tone={status === "verified" ? "ok" : "mute"} bg={status === "verified" ? "okSoft" : "bg"} /></View><Txt size="sub" tone="mute">{t.reportText}</Txt>{!!err && <Note tone="bad" icon="warn">{err}</Note>}<Btn kind="line" icon="doc" label={status === "none" ? t.reportUpload : t.reportReplace} busy={busy} onPress={() => void go()} /></View>;
}
