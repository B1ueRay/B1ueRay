import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef } from "react";
import { AppState, ScrollView, View, type TextInputProps } from "react-native";
import { router, Stack, useLocalSearchParams, useNavigation } from "expo-router";
import * as Haptics from "expo-haptics";
import { BADGES, BODIES, CATALOG, CATEGORIES, COLORS, COLOR_HEX, DRIVETRAINS, EQUIPMENT, FUELS, TRANSMISSIONS, type Category } from "@/data/catalog";
import { PROVINCES, provinceName } from "@/data/provinces";
import { INTL } from "@/i18n";
import { common } from "@/i18n/common";
import { label, labels } from "@/i18n/labels";
import { publish } from "@/i18n/publish";
import { account } from "@/i18n/account";
import type { Listing } from "@/db/schema";
import { composeDescription } from "@/components/publish/compose";
import { estimateBadge } from "@/lib/badge";
import { eur } from "@/lib/format";
import { FIELDS, maxYear, normaliseVehicle, OTHER, parsePatch, validateListing, type FieldName } from "@/lib/listing-rules";
import { dealOf, suspiciouslyCheap } from "@/lib/pricing";
import { Alert } from "~/alert";
import { act, get, type Reply } from "~/api";
import { Photos, ReportFile, type P } from "~/photos";
import { app } from "~/strings";
import { useColors } from "~/theme";
import { Btn, Chip, errorText, Group, H, Input, Label, Note, Screen, Select, State, Tag, Toggle, Txt, useGet, useSignedIn } from "~/ui";

type V = Record<FieldName, string | boolean | string[]>;
type Ad = { id: number; status: string; dealer: boolean; report: string; reason: string | null; photos: P[]; fields: Partial<Listing> };
const STEPS = ["vehicle", "photos", "state", "price", "text", "contact"] as const;
type Step = (typeof STEPS)[number];
const IN: Partial<Record<FieldName | "photos", Step>> = { photos: "photos", serviceBook: "state", accidentFree: "state", needsRepair: "state", imported: "state", warrantyMonths: "state", equipment: "state", owners: "state", itvUntil: "state", description: "text", price: "price", negotiable: "price", exchange: "price", vatDeductible: "price", province: "contact", city: "contact", phone: "contact", showPhone: "contact", vin: "contact", plate: "contact" };
const stepOf = (f: string): Step => IN[f as FieldName] ?? "vehicle";
const toForm = (l: Partial<Listing>) => Object.fromEntries(FIELDS.map((f) => { const v = l[f]; return [f, typeof v === "boolean" || Array.isArray(v) ? v : v == null || (f === "km" && v === -1) || ((f === "year" || f === "price") && v === 0) ? "" : String(v)]; })) as V;

export default function Edit() {
  const { id } = useLocalSearchParams<{ id: string }>(); useSignedIn();
  const q = useGet<Ad>(`edit/${id}`, false);
  // The form keeps its own copy: loading again must not wipe what is being typed
  return q.data ? <Editor key={`${q.data.id}`} ad={q.data} /> : <><Stack.Screen options={{ title: "" }} /><State q={q} /></>;
}
function Editor({ ad }: { ad: Ad }) {
  const { locale: l, me } = useSignedIn(), t = publish[l], a = app[l], d = labels[l], c = useColors(), nav = useNavigation(), auto = ad.status === "draft" || ad.status === "rejected";
  const [v, setV] = useState(() => toForm(ad.fields)), [photos, setPhotos] = useState(ad.photos), [report, setReport] = useState(ad.report), [errs, setErrs] = useState<Record<string, string>>({}), [checked, setChecked] = useState(!auto), [step, setStep] = useState<Step>("vehicle"), [save, setSave] = useState<"idle" | "dirty" | "saving" | "saved" | "failed">("idle"), [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null), [busy, setBusy] = useState(false), [more, setMore] = useState(false);
  const [market, setMarket] = useState<{ price: number; low: number; high: number; sample: number } | null>(null), values = useRef(v), dirty = useRef(new Set<FieldName>()), timer = useRef<ReturnType<typeof setTimeout>>(undefined), queue = useRef(Promise.resolve()), free = useRef(false), ownBadge = useRef(!!ad.fields.badge && ad.fields.badge !== estimateBadge(ad.fields.fuel ?? "", ad.fields.year ?? 0, ad.fields.rangeKm, ad.fields.category));

  const rail = useRef<ComponentRef<typeof ScrollView>>(null), spots = useRef<Partial<Record<Step, number>>>({});
  useEffect(() => { rail.current?.scrollTo({ x: Math.max(0, (spots.current[step] ?? 0) - 48), animated: true }); }, [step]);

  /* Changed fields only, one request at a time */
  const flush = useCallback(() => {
    clearTimeout(timer.current);
    queue.current = queue.current.then(async () => {
      if (!dirty.current.size) return;
      const keys = [...dirty.current]; dirty.current.clear(); setSave("saving");
      let x: Reply | null = null;
      try { x = await act("listing.save", { id: ad.id, fields: Object.fromEntries(keys.map((k) => [k, values.current[k]])) }); } catch { /* counted as failed below */ }
      if (x?.ok) { const f = x.fields; setErrs((e) => ({ ...Object.fromEntries(Object.entries(e).filter(([k]) => !keys.includes(k as FieldName))), ...f })); setSave(dirty.current.size ? "dirty" : "saved"); }
      else { keys.forEach((k) => dirty.current.add(k)); setSave("failed"); }
    });
    return queue.current;
  }, [ad.id]);
  const set = (patch: Partial<V>) => {
    const next = { ...values.current, ...patch };
    if (("fuel" in patch || "year" in patch || "rangeKm" in patch || "category" in patch) && !ownBadge.current && next.fuel && Number(next.year) > 1900) next.badge = estimateBadge(String(next.fuel), Number(next.year), Number(next.rangeKm) || null, String(next.category));
    for (const k of FIELDS) if (next[k] !== values.current[k]) dirty.current.add(k);
    setErrs((e) => Object.fromEntries(Object.entries(e).filter(([k]) => !(k in patch))));
    values.current = next; setV(next); setMsg(null); setSave("dirty");
    if (auto) { clearTimeout(timer.current); timer.current = setTimeout(() => void flush(), 900); }
  };
  useEffect(() => { if (!auto) return; const s = AppState.addEventListener("change", (x) => { if (x !== "active") void flush(); }); return () => { s.remove(); void flush(); }; }, [auto, flush]);
  // A published ad saves only on request, so leaving with changes needs a question
  useEffect(() => nav.addListener("beforeRemove" as never, ((e: { preventDefault: () => void; data: { action: never } }) => {
    if (auto || free.current || !dirty.current.size) return;
    e.preventDefault();
    Alert.alert(t.unsaved, undefined, [{ text: common[l].back, style: "destructive", onPress: () => { free.current = true; nav.dispatch(e.data.action); } }, { text: common[l].cancel, style: "cancel" }]);
  }) as never), [nav, auto, l, t.unsaved]);

  const parsed = useMemo(() => { const p = parsePatch(v); return { car: normaliseVehicle({ ...ad.fields, ...p.patch } as Listing), bad: p.errors }; }, [v, ad.fields]), car = parsed.car;
  const missing = useMemo(() => ({ ...validateListing(car, photos.length, ad.dealer), ...parsed.bad }), [car, parsed.bad, photos.length, ad.dealer]);
  const err = (f: FieldName | "photos") => errs[f] ?? (missing[f] && (checked || (parsed.bad[f as FieldName] && save !== "dirty")) ? t.err[missing[f]!] : undefined);
  useEffect(() => {
    if (!car.make || !car.model || car.model === OTHER || !car.year || car.km < 0) { setMarket(null); return; }
    let on = true; const p = new URLSearchParams({ category: car.category, make: car.make, model: car.model, year: String(car.year), km: String(car.km), fuel: car.fuel, exclude: String(ad.id) });
    const h = setTimeout(() => get<{ result: typeof market }>(`market?${p}`).then((r) => { if (on) setMarket(r.result); }).catch(() => {}), 700);
    return () => { on = false; clearTimeout(h); };
  }, [car.category, car.make, car.model, car.year, car.km, car.fuel, ad.id]);

  const stuck = (f: object, text: string) => { const s = STEPS.find((x) => Object.keys(f).some((k) => stepOf(k) === x)); if (s) setStep(s); setMsg({ ok: false, text }); void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {}); };
  const submit = async () => {
    setChecked(true); setErrs({});
    if (Object.keys(missing).length) return stuck(missing, t.fail.invalid);
    setBusy(true);
    try {
      if (auto) {
        await flush();
        if (dirty.current.size) { setMsg({ ok: false, text: t.saveFailed }); return; }
        const x = await act("listing.submit", { id: ad.id });
        if (!x.ok) { if (x.fields) setErrs(x.fields); stuck(x.fields ?? {}, x.error ?? common[l].error); return; }
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        free.current = true; router.dismissTo("/sell"); Alert.alert(account[l].ads.sent);
      } else {
        const x = await act("listing.save", { id: ad.id, fields: Object.fromEntries([...dirty.current].map((k) => [k, values.current[k]])) });
        if (!x.ok) { if (x.fields) setErrs(x.fields); stuck(x.fields ?? {}, x.error ?? common[l].error); return; }
        dirty.current.clear(); setSave("saved"); setMsg({ ok: true, text: x.data?.status === "pending" && ad.status !== "pending" ? t.savedReview : x.data?.status === "draft" ? t.savedBack : t.savedLive });
      }
    } catch (e) { setMsg({ ok: false, text: errorText(l, e) }); } finally { setBusy(false); }
  };

  /* Field helpers */
  const S = (f: FieldName) => v[f] as string;
  const input = (f: FieldName, name: string, o: { hint?: string; optional?: boolean; num?: boolean } & TextInputProps = {}) => { const { hint, optional, num, ...p } = o; return <Input key={f} label={name} hint={hint} optional={optional ? t.optional : undefined} error={err(f)} value={S(f)} onChangeText={(x) => set({ [f]: x })} keyboardType={num ? "number-pad" : undefined} maxLength={num ? 9 : undefined} {...p} />; };
  const select = (f: FieldName, name: string, options: readonly (readonly [string, string, string?])[], o: { hint?: string; optional?: boolean; disabled?: boolean; onPick?: (x: string) => Partial<V> } = {}) => <Select key={f} label={name} hint={o.hint} optional={o.optional ? t.optional : undefined} error={err(f)} disabled={o.disabled} any={o.optional ? a.choose : undefined} value={S(f)} options={options.map(([value, lb, swatch]) => ({ value, label: lb, swatch }))} onChange={(x) => set({ [f]: x, ...o.onPick?.(x) })} />;
  const toggle = (f: FieldName, name: string, last?: boolean, hint?: string) => <Toggle key={f} label={name} hint={hint} value={v[f] === true} onChange={(x) => set({ [f]: x })} last={last} />;
  const of = (g: Record<string, string>, keys: readonly string[]) => keys.map((k) => [k, label(g, k)] as const);
  const cat = S("category") as Category, makes = CATALOG[cat] ?? [], models = makes.find((m) => m.slug === v.make)?.models ?? [], moto = cat === "motos", ev = v.fuel === "electrico", isNew = v.condition === "new", equip = v.equipment as string[], deal = market && car.price ? dealOf(car.price, market.price) : null, years = Array.from({ length: 77 }, (_, i) => String(maxYear() - i));
  const months = Array.from({ length: 12 }, (_, i) => [String(i + 1), new Intl.DateTimeFormat(INTL[l], { month: "long", timeZone: "UTC" }).format(new Date(Date.UTC(2020, i, 1)))] as const);
  const emissions = <>{input("consumption", ev ? t.consumptionEv : t.consumption, { optional: !isNew, keyboardType: "decimal-pad", maxLength: 5 })}{input("co2", t.co2, { optional: !isNew, num: true })}{(ev || v.fuel === "phev") && input("rangeKm", t.range, { optional: !(ev && isNew), num: true })}</>;
  const techOpen = more || ["drivetrain", "displacement", "doors", "seats", "co2", "consumption", "rangeKm"].some((f) => !!err(f as FieldName));
  const i = STEPS.indexOf(step), last = i === STEPS.length - 1, left = STEPS.filter((s) => Object.keys(missing).some((f) => stepOf(f) === s)), state = { idle: "", dirty: auto ? t.saving : t.unsaved, saving: t.saving, saved: auto ? t.savedDraft : "", failed: t.saveFailed }[save];
  const go = (s: Step) => { setStep(s); setMsg(null); if (auto) void flush(); };

  const body = { vehicle: () => <>
      {select("category", t.category, of(d.category, CATEGORIES), { onPick: () => ({ make: "", model: "", modelName: "", body: "" }) })}
      {select("make", t.make, makes.map((m) => [m.slug, m.name] as const), { onPick: () => ({ model: "", modelName: "" }) })}
      {select("model", t.model, [...models.map((m) => [m.slug, m.name] as const), ...(v.make ? [[OTHER, t.other] as const] : [])], { disabled: !v.make, onPick: (x) => ({ modelName: models.find((m) => m.slug === x)?.name ?? "" }) })}
      {v.model === OTHER && input("modelName", t.modelName, { maxLength: 60 })}
      {input("version", t.version, { optional: true, hint: t.versionHint, maxLength: 80, autoCorrect: false })}
      {ad.dealer && select("condition", t.condition, of(d.condition, ["used", "km0", "new"]))}
      {select("year", t.year, years.map((y) => [y, y] as const))}{select("month", t.month, months, { optional: true })}
      {input("km", t.km, { num: true })}{select("fuel", t.fuel, of(d.fuel, FUELS))}{select("transmission", t.transmission, of(d.transmission, TRANSMISSIONS))}{select("body", t.body, of(d.body, BODIES[cat] ?? []))}
      {select("badge", t.badge, of(d.badge, BADGES), { hint: t.badgeHint, optional: true, onPick: (x) => { ownBadge.current = !!x; return {}; } })}{input("powerCv", t.power, { num: true, optional: true })}{select("color", t.color, COLORS.map((k) => [k, label(d.color, k), COLOR_HEX[k]] as const), { optional: true })}
      {v.condition !== "used" && <><Note>{isNew ? t.newNote : t.km0Note}</Note>{emissions}</>}
      {techOpen ? <>{!moto && select("drivetrain", t.drivetrain, of(d.drivetrain, DRIVETRAINS), { optional: true })}{!ev && input("displacement", t.displacement, { num: true, optional: true })}{!moto && input("doors", t.doors, { num: true, optional: true })}{input("seats", t.seats, { num: true, optional: true })}{v.condition === "used" && emissions}</> : <Btn kind="text" label={t.more} onPress={() => setMore(true)} />}
    </>,
    photos: () => <><Photos id={ad.id} photos={photos} onChange={setPhotos} error={err("photos")} onStatus={(s) => { if (s !== ad.status && !auto) setMsg({ ok: true, text: s === "pending" ? t.savedReview : t.savedBack }); }} /><ReportFile id={ad.id} status={report} onChange={setReport} /></>,
    state: () => <>
      <Group title={t.history} note={ad.dealer ? undefined : t.hidden}>{toggle("serviceBook", t.serviceBook)}{toggle("accidentFree", t.accidentFree, false, t.accidentHint)}{toggle("needsRepair", t.needsRepair)}{toggle("imported", t.imported, true)}</Group>
      {input("owners", t.owners, { num: true, optional: true })}<Itv value={S("itvUntil")} onChange={(x) => set({ itvUntil: x })} error={err("itvUntil")} months={months} />
      {ad.dealer && input("warrantyMonths", t.warranty, { num: true, optional: v.condition !== "used", hint: isNew ? t.warrantyNew : t.warrantyHint })}
      <H>{t.equipment}</H>{Object.entries(EQUIPMENT).map(([g, keys]) => <View key={g} style={{ gap: 8 }}><Label>{label(d.equipGroup, g)}</Label><View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>{keys.map((k) => <Chip key={k} label={label(d.equip, k)} on={equip.includes(k)} onPress={() => set({ equipment: equip.includes(k) ? equip.filter((x) => x !== k) : [...equip, k] })} />)}</View></View>)}
    </>,
    price: () => <>
      <View style={{ backgroundColor: c.paper, borderRadius: 14, padding: 16, gap: 8 }}><Txt bold>{t.market}</Txt>{market ? <><Txt size="large" heavy>{eur(l, market.price)}</Txt><Txt size="sub" tone="mute">{t.marketRange(eur(l, market.low), eur(l, market.high), market.sample)}</Txt>{car.price !== market.price && <Btn kind="line" label={t.useMarket} onPress={() => set({ price: String(market.price) })} />}</> : <Txt size="sub" tone="mute">{car.make && car.model && car.year && car.km >= 0 && car.fuel ? t.marketNone : t.marketWait}</Txt>}</View>
      {input("price", t.price, { num: true, hint: ad.dealer ? t.priceVat : t.priceHint, style: { fontSize: 22 } })}
      {deal && <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, alignItems: "center" }}><Txt>{t.dealWith}</Txt><Tag label={label(d.deal, deal)} tone={deal === "high" ? "bad" : deal === "fair" ? "via" : "ok"} bg={deal === "high" ? "badSoft" : deal === "fair" ? "viaSoft" : "okSoft"} /></View>}
      {market && car.price > 0 && suspiciouslyCheap(car.price, market.price) && <Note tone="obra" icon="warn">{t.cheap}</Note>}
      <Group>{toggle("negotiable", t.negotiable)}{toggle("exchange", t.exchange, !ad.dealer)}{ad.dealer && toggle("vatDeductible", t.vat, true)}</Group>
    </>,
    text: () => <><Btn kind="line" icon="pen" label={t.write} onPress={() => { const put = () => set({ description: composeDescription(l, car, car.province ? provinceName(car.province) : "") }); if (S("description").trim()) Alert.alert(t.replaceText, undefined, [{ text: common[l].yes, onPress: put }, { text: common[l].cancel, style: "cancel" }]); else put(); }} />{input("description", t.description, { hint: `${t.descHint} ${t.chars(S("description").length)}`, multiline: true, maxLength: 5000, style: { minHeight: 240 } })}</>,
    contact: () => <>
      {select("province", t.province, PROVINCES.map((p) => [p[0], p[1]] as const))}{input("city", t.city, { hint: t.cityHint, maxLength: 60, textContentType: "addressCity" })}
      {input("phone", t.phone, { optional: v.showPhone !== true, keyboardType: "phone-pad", autoComplete: "tel", textContentType: "telephoneNumber", placeholder: me?.phone ?? undefined })}<Group>{toggle("showPhone", t.showPhone, true, t.phoneHint)}</Group>
      <H>{t.privateTitle}</H><Txt size="sub" tone="mute">{t.privateText}</Txt>{input("vin", t.vin, { optional: true, hint: t.vinHint, maxLength: 20, autoCapitalize: "characters", autoCorrect: false })}{input("plate", t.plate, { optional: true, maxLength: 12, autoCapitalize: "characters", autoCorrect: false })}
    </> }[step];
  const publishBtn = <Btn kind="obra" label={auto ? t.submit : t.saveChanges} busy={busy} onPress={() => void submit()} style={{ flex: 1 }} />;
  return (
    <View style={{ flex: 1 }}>
      <Stack.Screen options={{ title: auto ? t.title : t.editTitle }} />
      <View><ScrollView ref={rail} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: 16, paddingVertical: 8 }}>{STEPS.map((s) => <View key={s} onLayout={(e) => { spots.current[s] = e.nativeEvent.layout.x; }}><Chip label={t.steps[s]} icon={left.includes(s) ? undefined : "check"} on={s === step} onPress={() => go(s)} /></View>)}</ScrollView></View>
      <Screen key={step} footer={<>{!!state && <Txt size="foot" tone={save === "failed" ? "bad" : "mute"} accessibilityLiveRegion="polite">{state}</Txt>}<View style={{ flexDirection: "row", gap: 10 }}>{!last && <Btn kind={auto ? "main" : "line"} label={a.next} onPress={() => go(STEPS[i + 1])} style={{ flex: 1 }} />}{(!auto || last || !left.length) && publishBtn}</View></>}>
        {msg && <Note tone={msg.ok ? "ok" : "bad"} icon={msg.ok ? "check" : "warn"}>{msg.text}</Note>}
        {checked && left.length > 0 && <Txt size="sub" tone="bad">{t.fix} {left.map((s) => t.steps[s].toLowerCase()).join(", ")}</Txt>}
        {!msg && !auto && <Note>{ad.status === "active" ? t.liveNote : ad.status === "pending" ? t.pendingNote : t.pausedNote}</Note>}
        {ad.status === "rejected" && <Note tone="bad" icon="warn">{`${t.rejectedNote}${ad.reason ? ` ${t.reason}: ${ad.reason}` : ""}`}</Note>}
        {body()}
        {last && auto && <Txt size="sub" tone="mute">{t.submitHint}</Txt>}
      </Screen>
    </View>
  );
}
/** The sticker shows month and year; the inspection is valid through that month */
function Itv({ value, onChange, error, months }: { value: string; onChange: (v: string) => void; error?: string; months: readonly (readonly [string, string])[] }) {
  const { locale: l } = useSignedIn(), t = publish[l], a = app[l], [m, setM] = useState(value ? String(Number(value.slice(5, 7))) : ""), [y, setY] = useState(value.slice(0, 4)), now = new Date().getFullYear(), years = [...new Set([...(y ? [Number(y)] : []), ...Array.from({ length: 6 }, (_, i) => now - 1 + i)])].sort();
  const put = (mm: string, yy: string) => { setM(mm); setY(yy); onChange(mm && yy ? new Date(Date.UTC(Number(yy), Number(mm), 0)).toISOString().slice(0, 10) : ""); };
  return <View style={{ gap: 6 }}><Label optional={t.optional}>{t.itv}</Label><View style={{ flexDirection: "row", gap: 10 }}><View style={{ flex: 1 }}><Select label={a.month} any="–" value={m} options={months.map(([k, n]) => ({ value: k, label: n }))} onChange={(x) => put(x, y)} /></View><View style={{ flex: 1 }}><Select label={a.year} any="–" value={y} options={years.map((x) => ({ value: String(x), label: String(x) }))} onChange={(x) => put(m, x)} /></View></View>{error && <Txt size="foot" bold tone="bad">{error}</Txt>}</View>;
}
