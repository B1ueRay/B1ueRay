import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { ActivityIndicator, FlatList, KeyboardAvoidingView, Modal, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Switch, Text, TextInput, View, type PressableProps, type StyleProp, type TextInputProps, type TextProps, type TextStyle, type ViewStyle } from "react-native";
import { SymbolView, type SymbolViewProps } from "expo-symbols";
import { router, useFocusEffect } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { common } from "@/i18n/common";
import { normalize } from "@/lib/slug";
import { API, ApiError, get } from "./api";
import { useLocale, useSession } from "./session";
import { GLYPHS } from "./glyphs";
import { app } from "./strings";
import { FONT, TYPE, useColors, type Colors } from "./theme";

/* ---------- Text and icons ---------- */
type TxtProps = TextProps & { size?: keyof typeof TYPE; tone?: keyof Colors; bold?: boolean; heavy?: boolean; style?: StyleProp<TextStyle> };
export function Txt({ size = "body", tone = "ink", bold, heavy, style, ...p }: TxtProps) {
  const c = useColors(), s = TYPE[size];
  // Overpass sits high in its line box: a little top padding centres it optically
  return <Text {...p} style={[{ fontFamily: heavy ? FONT.x : bold ? FONT.b : FONT.r, fontSize: s, lineHeight: Math.round(s * (s > 22 ? 1.2 : 1.38)), color: c[tone], letterSpacing: s > 22 ? -0.4 : 0 }, style]} />;
}
export const H = (p: TxtProps) => <Txt size="head" heavy accessibilityRole="header" {...p} />;
const ICONS = {
  search: ["magnifyingglass", "search"], heart: ["heart", "favorite_border"], heartOn: ["heart.fill", "favorite"], sell: ["plus.circle.fill", "add_circle"], chat: ["bubble.left.and.bubble.right.fill", "forum"], me: ["person.crop.circle.fill", "account_circle"],
  next: ["chevron.right", "chevron_right"], down: ["chevron.down", "expand_more"], back: ["chevron.left", "arrow_back"], close: ["xmark", "close"], filters: ["slider.horizontal.3", "tune"], bell: ["bell.fill", "notifications"], share: ["square.and.arrow.up", "share"], check: ["checkmark", "check"], shield: ["checkmark.shield.fill", "verified_user"],
  warn: ["exclamationmark.triangle.fill", "warning"], phone: ["phone.fill", "call"], send: ["arrow.up.circle.fill", "send"], camera: ["camera.fill", "photo_camera"], photo: ["photo.on.rectangle", "photo_library"], trash: ["trash", "delete"], flag: ["flag", "flag"], star: ["star.fill", "star"], starOff: ["star", "star_border"], car: ["car.fill", "directions_car"],
  tag: ["tag.fill", "sell"], doc: ["doc.text", "description"], gear: ["gearshape", "settings"], more: ["ellipsis.circle", "more_horiz"], calc: ["function", "calculate"], book: ["book", "menu_book"], lock: ["lock", "lock"], web: ["arrow.up.right.square", "open_in_new"], compare: ["rectangle.split.2x1", "compare_arrows"], globe: ["globe", "language"], left: ["arrow.left", "arrow_back"], hide: ["eye.slash", "visibility_off"], bookmark: ["bookmark", "bookmark_border"], sort: ["arrow.up.arrow.down", "swap_vert"], pen: ["wand.and.stars", "auto_fix_high"], card: ["creditcard", "credit_card"], down2: ["arrow.down.right", "trending_down"], user: ["person", "person"],
} as const;
export type IconName = keyof typeof ICONS;
const FILLED = new Set<IconName>(["heartOn", "star"]);
export function Icon({ name, size = 22, tone = "ink", color }: { name: IconName; size?: number; tone?: keyof Colors; color?: string }) {
  const c = useColors(), [ios, md] = ICONS[name];
  const tint = color ?? c[tone], off = { accessible: false, importantForAccessibility: "no-hide-descendants" } as const;
  if (Platform.OS === "ios") return <SymbolView name={ios as SymbolViewProps["name"]} size={size} tintColor={tint} {...off} />;
  // Drawn here and not by SymbolView: that one has no filled shapes and lets the system text size push glyphs out of their box
  return <View {...off} style={{ width: size, height: size }}><Text aria-hidden allowFontScaling={false} style={{ fontFamily: FILLED.has(name) ? "SymbolsFilled" : "Symbols", color: tint, fontSize: size, lineHeight: size }}>{GLYPHS[md]}</Text></View>;
}

/* ---------- Buttons ---------- */
export function Tap({ style, children, ...p }: Omit<PressableProps, "style"> & { style?: StyleProp<ViewStyle>; children?: ReactNode }) {
  return <Pressable accessibilityRole="button" {...p} style={({ pressed }) => [style, pressed && { opacity: 0.6 }, p.disabled && { opacity: 0.45 }]}>{children}</Pressable>;
}
type BtnKind = "main" | "obra" | "line" | "bad" | "text";
export function Btn({ label, onPress, kind = "main", icon, busy, disabled, style }: { label: string; onPress: () => void; kind?: BtnKind; icon?: IconName; busy?: boolean; disabled?: boolean; style?: StyleProp<ViewStyle> }) {
  const c = useColors(), fill = { main: c.viaFill, obra: c.obra, line: "transparent", bad: "transparent", text: "transparent" }[kind], fg = { main: c.onVia, obra: c.onObra, line: c.via, bad: c.bad, text: c.via }[kind];
  return (
    <Tap onPress={onPress} disabled={disabled || busy} accessibilityLabel={label} accessibilityState={{ disabled: !!disabled, busy: !!busy }}
      style={[{ minHeight: 50, borderRadius: 12, paddingHorizontal: 18, paddingVertical: 12, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, backgroundColor: fill, borderWidth: kind === "line" || kind === "bad" ? 1.5 : 0, borderColor: fg }, style]}>
      {busy ? <ActivityIndicator color={fg} /> : icon && <Icon name={icon} size={20} color={fg} />}
      <Txt bold style={{ color: fg, flexShrink: 1, textAlign: "center", paddingTop: 2 }}>{label}</Txt>
    </Tap>
  );
}
export function IconBtn({ name, label, onPress, tone = "via", size = 24, style, on }: { name: IconName; label: string; onPress: () => void; tone?: keyof Colors; size?: number; style?: StyleProp<ViewStyle>; on?: boolean }) {
  return <Tap onPress={onPress} accessibilityLabel={label} accessibilityState={on === undefined ? undefined : { selected: on }} hitSlop={4} style={[{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }, style]}><Icon name={name} size={size} tone={tone} /></Tap>;
}
export function Chip({ label, on, onPress, icon }: { label: string; on?: boolean; onPress: () => void; icon?: IconName }) {
  const c = useColors();
  return <Tap onPress={onPress} accessibilityState={{ selected: !!on }} style={{ minHeight: 44, paddingHorizontal: 14, borderRadius: 10, borderWidth: 1.5, borderColor: on ? c.via : c.line, backgroundColor: on ? c.viaSoft : c.paper, flexDirection: "row", gap: 6, alignItems: "center" }}>{icon && <Icon name={icon} size={18} tone="via" />}<Txt size="sub" bold={on} tone={on ? "via" : "ink"}>{label}</Txt></Tap>;
}
export function Tag({ label, tone = "mute", bg = "bg" }: { label: string; tone?: keyof Colors; bg?: keyof Colors }) {
  const c = useColors();
  return <View style={{ backgroundColor: c[bg], borderRadius: 5, paddingHorizontal: 7, paddingTop: 4, paddingBottom: 2, alignSelf: "flex-start" }}><Txt size="foot" bold tone={tone}>{label}</Txt></View>;
}

/* ---------- Layout ---------- */
/** Scrolling screen. Top-level screens carry a large title that scrolls away with the content. */
export function Screen({ title, right, children, footer, refresh, pad = true }: { title?: string; right?: ReactNode; children: ReactNode; footer?: ReactNode; refresh?: { busy: boolean; run: () => void }; pad?: boolean }) {
  const c = useColors(), i = useSafeAreaInsets();
  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: c.bg }} behavior={Platform.OS === "ios" ? "padding" : undefined} keyboardVerticalOffset={title ? 0 : i.top + 44}>
      <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive" refreshControl={refresh && <RefreshControl refreshing={refresh.busy} onRefresh={refresh.run} tintColor={c.via} />}
        contentContainerStyle={{ paddingTop: title ? i.top + 12 : 16, paddingBottom: (footer ? 24 : 32) + (title ? 0 : footer ? 0 : i.bottom), paddingHorizontal: pad ? 16 : 0, gap: 18, flexGrow: 1 }}>
        {title && <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}><Txt size="large" heavy accessibilityRole="header" style={{ flex: 1 }}>{title}</Txt>{right}</View>}
        {children}
      </ScrollView>
      {footer && <View style={{ paddingHorizontal: 16, paddingTop: 10, paddingBottom: Math.max(i.bottom, 12), backgroundColor: c.paper, borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.line, gap: 8 }}>{footer}</View>}
    </KeyboardAvoidingView>
  );
}
/** Inset grouped list, as in iOS Settings */
export function Group({ title, note, children }: { title?: string; note?: string; children: ReactNode }) {
  const c = useColors();
  return <View style={{ gap: 7 }}>{title && <Txt size="sub" bold tone="mute" accessibilityRole="header" style={{ paddingHorizontal: 4 }}>{title}</Txt>}<View style={{ backgroundColor: c.paper, borderRadius: 14, overflow: "hidden" }}>{children}</View>{note && <Txt size="foot" tone="mute" style={{ paddingHorizontal: 4 }}>{note}</Txt>}</View>;
}
export function Row({ icon, label, value, onPress, badge, last, tone = "ink", link }: { icon?: IconName; label: string; value?: string; onPress?: () => void; badge?: number; last?: boolean; tone?: keyof Colors; link?: boolean }) {
  const c = useColors();
  const inner = <>
    {icon && <Icon name={icon} tone={tone === "ink" ? "via" : tone} />}
    <View style={{ flex: 1, flexDirection: "row", flexWrap: "wrap", alignItems: "center", alignContent: "center", justifyContent: "space-between", columnGap: 12, minHeight: 50, paddingVertical: 10, borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth, borderColor: c.line }}>
      <Txt tone={tone} style={{ flexShrink: 1, paddingTop: 2 }}>{label}</Txt>{!!value && <Txt tone="mute" style={{ flexShrink: 1, paddingTop: 2 }}>{value}</Txt>}{!!badge && <Count n={badge} />}
    </View>
    {onPress && tone === "ink" && <Icon name={link ? "web" : "next"} size={16} tone="mute" />}
  </>;
  const s: ViewStyle = { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 14 };
  return onPress ? <Tap onPress={onPress} style={s} accessibilityRole={link ? "link" : "button"}>{inner}</Tap> : <View style={s} accessible>{inner}</View>;
}
export function Count({ n }: { n: number }) { const c = useColors(); return <View style={{ minWidth: 24, borderRadius: 12, backgroundColor: c.viaFill, paddingHorizontal: 7, paddingTop: 3, paddingBottom: 1, alignItems: "center" }}><Txt size="foot" bold tone="onVia">{n > 99 ? "99+" : n}</Txt></View>; }
export function Toggle({ label, hint, value, onChange, last }: { label: string; hint?: string; value: boolean; onChange: (v: boolean) => void; last?: boolean }) {
  const c = useColors();
  return <View style={{ marginLeft: 14, paddingRight: 14, minHeight: 52, paddingVertical: 9, flexDirection: "row", alignItems: "center", gap: 12, borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth, borderColor: c.line }}><View style={{ flex: 1 }}><Txt style={{ paddingTop: 2 }}>{label}</Txt>{hint && <Txt size="foot" tone="mute">{hint}</Txt>}</View><Switch value={value} onValueChange={onChange} accessibilityLabel={label} accessibilityHint={hint} trackColor={{ true: c.viaFill, false: c.input }} {...(Platform.OS === "web" ? { activeThumbColor: "#fff" } : {})} thumbColor="#fff" /></View>;
}
export function Note({ children, tone = "via", icon }: { children: ReactNode; tone?: "via" | "ok" | "bad" | "obra"; icon?: IconName }) {
  const c = useColors(), bg = { via: c.viaSoft, ok: c.okSoft, bad: c.badSoft, obra: c.obraSoft }[tone];
  return <View accessibilityLiveRegion="polite" style={{ backgroundColor: bg, borderRadius: 12, padding: 14, flexDirection: "row", gap: 10 }}>{icon && <Icon name={icon} size={20} tone={tone === "obra" ? "ink" : tone} />}<View style={{ flex: 1, gap: 8 }}>{typeof children === "string" ? <Txt size="sub" tone={tone === "bad" ? "bad" : "ink"}>{children}</Txt> : children}</View></View>;
}

/* ---------- Form fields ---------- */
export function Label({ children, optional }: { children: string; optional?: string }) { return <Txt size="sub" bold>{children}{optional ? <Txt size="sub" tone="mute"> ({optional})</Txt> : null}</Txt>; }
export function Input({ label, hint, error, optional, style, inputRef, ...p }: TextInputProps & { label: string; hint?: string; error?: string; optional?: string; inputRef?: React.Ref<React.ComponentRef<typeof TextInput>> }) {
  const c = useColors(), [focus, setFocus] = useState(false);
  return (
    <View style={{ gap: 5 }}>
      <Label optional={optional}>{label}</Label>
      <TextInput ref={inputRef} accessibilityLabel={label} accessibilityHint={error ?? hint} placeholderTextColor={c.mute} {...p} onFocus={(e) => { setFocus(true); p.onFocus?.(e); }} onBlur={(e) => { setFocus(false); p.onBlur?.(e); }}
        style={[{ minHeight: 50, borderWidth: focus ? 2 : 1, borderColor: error ? c.bad : focus ? c.via : c.input, borderRadius: 10, backgroundColor: c.paper, color: c.ink, fontFamily: FONT.r, fontSize: TYPE.body, paddingHorizontal: focus ? 12 : 13, paddingTop: p.multiline ? 12 : 4, paddingBottom: p.multiline ? 10 : 0 }, p.multiline && { minHeight: 150, textAlignVertical: "top" }, Platform.OS === "web" && ({ outlineStyle: "none" } as object), style]} />
      {error ? <Txt size="foot" bold tone="bad" accessibilityLiveRegion="polite">{error}</Txt> : hint ? <Txt size="foot" tone="mute">{hint}</Txt> : null}
    </View>
  );
}
export type Opt = { value: string; label: string; note?: string; swatch?: string };
/** Opens a sheet with the options; long lists get a search box. An empty `value` means nothing chosen. */
export function Select({ label, value, options, onChange, any, hint, error, disabled, optional, inline }: { label: string; value: string; options: Opt[]; onChange: (v: string) => void; any?: string; hint?: string; error?: string; disabled?: boolean; optional?: string; inline?: "row" | "last" }) {
  const c = useColors(), t = app[useLocale()], [open, setOpen] = useState(false), cur = options.find((o) => o.value === value), shown = cur?.label ?? any ?? t.choose;
  const press = { onPress: () => setOpen(true), disabled, accessibilityLabel: label, accessibilityValue: { text: shown }, accessibilityHint: error ?? hint };
  return (
    <View style={{ gap: 5 }}>
      {inline ? <Tap {...press} style={{ marginLeft: 14, paddingRight: 14, minHeight: 52, paddingVertical: 8, flexDirection: "row", alignItems: "center", gap: 10, borderBottomWidth: inline === "last" ? 0 : StyleSheet.hairlineWidth, borderColor: c.line }}><View style={{ flex: 1, flexDirection: "row", flexWrap: "wrap", alignItems: "center", alignContent: "center", justifyContent: "space-between", columnGap: 10 }}><Txt style={{ paddingTop: 2 }}>{label}</Txt><Txt tone={cur ? "via" : "mute"} bold={!!cur} style={{ flexShrink: 1, paddingTop: 2 }}>{shown}</Txt></View><Icon name="next" size={14} tone="mute" /></Tap>
        : <><Label optional={optional}>{label}</Label><Tap {...press} style={{ minHeight: 50, borderWidth: 1, borderColor: error ? c.bad : c.input, borderRadius: 10, backgroundColor: c.paper, paddingHorizontal: 13, flexDirection: "row", alignItems: "center", gap: 8 }}><Txt numberOfLines={1} tone={cur ? "ink" : "mute"} style={{ flex: 1, paddingTop: 3 }}>{shown}</Txt><Icon name="down" size={16} tone="mute" /></Tap></>}
      {error ? <Txt size="foot" bold tone="bad">{error}</Txt> : hint && !inline ? <Txt size="foot" tone="mute">{hint}</Txt> : null}
      <Sheet open={open} title={label} onClose={() => setOpen(false)}><Options options={any !== undefined ? [{ value: "", label: any }, ...options] : options} value={value} onPick={(v) => { setOpen(false); onChange(v); }} /></Sheet>
    </View>
  );
}
export function Options({ options, value, onPick }: { options: Opt[]; value: string; onPick: (v: string) => void }) {
  const c = useColors(), l = useLocale(), i = useSafeAreaInsets(), [q, setQ] = useState(""), many = options.length > 14, n = normalize(q);
  return (
    <FlatList data={q ? options.filter((o) => normalize(o.label).includes(n)) : options} keyExtractor={(o) => o.value} keyboardShouldPersistTaps="handled" initialNumToRender={20} contentContainerStyle={{ paddingBottom: i.bottom + 16 }}
      ListHeaderComponent={many ? <View style={{ padding: 16 }}><TextInput value={q} onChangeText={setQ} placeholder={app[l].find} accessibilityLabel={app[l].find} placeholderTextColor={c.mute} autoCorrect={false} clearButtonMode="while-editing" style={{ minHeight: 46, borderRadius: 10, backgroundColor: c.paper, color: c.ink, paddingHorizontal: 14, fontSize: TYPE.body, fontFamily: FONT.r }} /></View> : undefined}
      ListEmptyComponent={<Txt tone="mute" style={{ padding: 20 }}>{common[l].no}: «{q}»</Txt>}
      renderItem={({ item: o }) => <Tap onPress={() => onPick(o.value)} accessibilityRole="radio" accessibilityState={{ checked: o.value === value }} style={{ minHeight: 52, paddingHorizontal: 18, paddingVertical: 10, flexDirection: "row", alignItems: "center", gap: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: c.line, backgroundColor: c.paper }}>{o.swatch && <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: o.swatch, borderWidth: 1, borderColor: c.input }} />}<View style={{ flex: 1 }}><Txt bold={o.value === value} style={{ paddingTop: 2 }}>{o.label}</Txt>{o.note && <Txt size="foot" tone="mute">{o.note}</Txt>}</View>{o.value === value && <Icon name="check" size={18} tone="via" />}</Tap>} />
  );
}
export function Sheet({ open, title, onClose, children, action }: { open: boolean; title: string; onClose: () => void; children: ReactNode; action?: ReactNode }) {
  const c = useColors(), l = useLocale(), i = useSafeAreaInsets();
  return (
    <Modal visible={open} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: c.bg }}>
        <View style={{ paddingTop: Platform.OS === "ios" ? 8 : i.top + 4, paddingHorizontal: 8, minHeight: 56, flexDirection: "row", alignItems: "center", backgroundColor: c.paper, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: c.line }}>
          <Tap onPress={onClose} style={{ minHeight: 44, minWidth: 80, justifyContent: "center", paddingHorizontal: 8 }}><Txt tone="via">{common[l].cancel}</Txt></Tap>
          <Txt bold numberOfLines={1} accessibilityRole="header" style={{ flex: 1, textAlign: "center" }}>{title}</Txt><View style={{ minWidth: 80, alignItems: "flex-end" }}>{action}</View>
        </View>
        {children}
      </View>
    </Modal>
  );
}
export function CheckRow({ value, onChange, children, label, error }: { value: boolean; onChange: (v: boolean) => void; children?: ReactNode; label: string; error?: string }) {
  const c = useColors();
  return <View style={{ gap: 4 }}><View style={{ flexDirection: "row", gap: 10 }}><Tap accessibilityRole="checkbox" accessibilityLabel={label} accessibilityState={{ checked: value }} onPress={() => onChange(!value)} style={{ width: 44, height: 44, marginLeft: -9, marginRight: -9, alignItems: "center", justifyContent: "center" }}><View style={{ width: 26, height: 26, borderRadius: 7, borderWidth: value ? 0 : 1.5, borderColor: error ? c.bad : c.input, backgroundColor: value ? c.viaFill : c.paper, alignItems: "center", justifyContent: "center" }}>{value && <Icon name="check" size={17} color="#fff" />}</View></Tap><View style={{ flex: 1, justifyContent: "center", minHeight: 44 }}>{children ?? <Txt size="sub" onPress={() => onChange(!value)} suppressHighlighting accessible={false}>{label}</Txt>}</View></View>{error && <Txt size="foot" bold tone="bad">{error}</Txt>}</View>;
}

/* ---------- Data and states ---------- */
/** Loads when the screen appears and again each time it comes back into view. Old data stays while the new one arrives. */
export function useGet<T>(path: string | null, live = true) {
  const [s, set] = useState<{ path: string | null; data?: T; error?: ApiError; loading: boolean }>({ path, loading: !!path }), [pull, setPull] = useState(false), turn = useRef(0), l = useLocale(), key = `${l} ${path}`, fresh = useRef("");
  const load = useCallback(async () => {
    if (!path) return;
    const n = ++turn.current;
    set((x) => (x.path === path ? { ...x, loading: true } : { path, loading: true }));
    try { const data = await get<T>(path); if (n === turn.current) { fresh.current = key; set({ path, data, loading: false }); } }
    catch (e) { if (n === turn.current) set((x) => ({ path, data: x.path === path ? x.data : undefined, error: e as ApiError, loading: false })); }
  }, [path, key]);
  // Stable, because screens use it in effects
  const patch = useCallback((f: (d: T) => T) => set((x) => (x.data ? { ...x, data: f(x.data) } : x)), []);
  useFocusEffect(useCallback(() => { if (live || fresh.current !== key) void load(); return () => { turn.current++; }; }, [load, live, key]));
  const same = s.path === path;
  return { data: same ? s.data : undefined, error: same ? s.error : undefined, loading: same ? s.loading : !!path, reload: load, set: patch, refresh: { busy: pull, run: () => { setPull(true); void load().finally(() => setPull(false)); } } };
}
export function Empty({ icon, title, text, children }: { icon?: IconName; title: string; text?: string; children?: ReactNode }) {
  return <View style={{ flexGrow: 1, justifyContent: "center", alignItems: "center", paddingVertical: 36, paddingHorizontal: 12, gap: 10 }}>{icon && <Icon name={icon} size={44} tone="via" />}<Txt size="head" heavy style={{ textAlign: "center" }} accessibilityRole="header">{title}</Txt>{text && <Txt tone="mute" style={{ textAlign: "center", maxWidth: 340 }}>{text}</Txt>}{children && <View style={{ marginTop: 10, alignSelf: "stretch", gap: 10 }}>{children}</View>}</View>;
}
export function Loading() { const c = useColors(), l = useLocale(); return <View style={{ flexGrow: 1, minHeight: 200, justifyContent: "center" }} accessible accessibilityLabel={common[l].loading}><ActivityIndicator size="large" color={c.via} /></View>; }
/** What to show instead of content: spinner, missing or unreachable */
export function State({ q }: { q: { error?: ApiError; reload: () => void } }) {
  const l = useLocale(), t = app[l];
  if (!q.error) return <Loading />;
  if (!API) return <Empty icon="warn" title={t.noServer} text={t.noServerX} />;
  if (q.error.status === 404) return <Empty icon="car" title={t.gone} text={t.goneX}><Btn label={common[l].back} kind="line" onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))} /></Empty>;
  return <Empty icon="warn" title={t.offline} text={t.offlineX}><Btn label={t.retry} onPress={q.reload} /></Empty>;
}
export function Gate({ icon, title, text }: { icon: IconName; title: string; text: string }) {
  const l = useLocale();
  return <Empty icon={icon} title={title} text={text}><Btn label={common[l].signup} onPress={() => router.push({ pathname: "/auth", params: { mode: "signup" } })} /><Btn label={common[l].login} kind="line" onPress={() => router.push({ pathname: "/auth", params: { mode: "login" } })} /></Empty>;
}
/** Screens that only make sense with a session */
export function useSignedIn() { const s = useSession(); useEffect(() => { if (s.ready && !s.signedIn) router.replace("/"); }, [s.ready, s.signedIn]); return s; }
export const errorText = (l: "es" | "en" | "ru", e: unknown) => { const a = e as ApiError, c = common[l]; return a?.status === 0 ? app[l].offlineX : a?.status === 429 || a?.code === "tooMany" ? c.tooMany : a?.status === 401 ? c.loginNeeded : c.error; };
