import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, FlatList, RefreshControl, ScrollView, View } from "react-native";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { findModel, makeName } from "@/data/catalog";
import { provinceName } from "@/data/provinces";
import { account } from "@/i18n/account";
import { browse } from "@/i18n/browse";
import { label, labels } from "@/i18n/labels";
import { num } from "@/lib/format";
import { countActive, filtersToPath, pathToFilters, SORTS, type Filters, type Sort } from "@/lib/search";
import { act, get, type Card, type Results as R } from "~/api";
import { AdBox, CarCard } from "~/cards";
import { useSession } from "~/session";
import { useColors } from "~/theme";
import { Btn, Chip, Empty, errorText, Input, Note, Options, Sheet, State, Toggle, Txt, useGet } from "~/ui";

const plain: Filters = { category: "coches", fuel: [], body: [], badge: [], sort: "relevancia", page: 1 };
export default function Results() {
  const { p = "/coches" } = useLocalSearchParams<{ p: string }>(), { locale: l, signedIn } = useSession(), b = browse[l], c = useColors(), i = useSafeAreaInsets(), f = pathToFilters(p) ?? plain, path = filtersToPath({ ...f, page: 1 });
  const q = useGet<R>(`search?p=${encodeURIComponent(path)}`, false), [sort, setSort] = useState(false), [save, setSave] = useState(false), [more, setMore] = useState<{ path: string; page: number; items: Card[]; busy: boolean; failed: boolean }>({ path, page: 1, items: [], busy: false, failed: false }), at = useRef(path);
  useEffect(() => { at.current = path; setMore({ path, page: 1, items: [], busy: false, failed: false }); }, [path, q.data]);
  const go = (x: Partial<Filters>) => router.setParams({ p: filtersToPath({ ...f, ...x, page: 1 }) });
  const next = async () => {
    if (!q.data || more.busy || more.path !== path || more.page >= q.data.pages) return;
    setMore((m) => ({ ...m, busy: true, failed: false }));
    try {
      const r = await get<R>(`search?p=${encodeURIComponent(filtersToPath({ ...f, page: more.page + 1 }))}`);
      // A new ad published meanwhile shifts the pages: keep each car once
      if (at.current === path) setMore((m) => ({ ...m, busy: false, page: m.page + 1, items: [...m.items, ...r.items.filter((x) => !m.items.some((y) => y.id === x.id) && !q.data!.items.some((y) => y.id === x.id))] }));
    } catch { if (at.current === path) setMore((m) => ({ ...m, busy: false, failed: true })); }
  };
  const name = [f.make ? [makeName(f.make), f.model && findModel(f.category, f.make, f.model)?.name].filter(Boolean).join(" ") : labels[l].category[f.category], f.province && provinceName(f.province)].filter(Boolean).join(", "), n = countActive(f);
  const items = q.data ? [...q.data.items, ...more.items] : [];
  return (
    <View style={{ flex: 1 }}>
      <Stack.Screen options={{ title: name }} />
      <View><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: 16, paddingVertical: 8 }}>
        <Chip icon="filters" label={n ? `${b.filters}: ${n}` : b.filters} on={n > 0} onPress={() => router.push({ pathname: "/filters", params: { p: path } })} />
        <Chip icon="sort" label={b.sorts[f.sort]} on={f.sort !== "relevancia"} onPress={() => setSort(true)} />
        <Chip icon="bookmark" label={b.saveSearch} onPress={() => (signedIn ? setSave(true) : router.push({ pathname: "/auth", params: { mode: "login" } }))} />
      </ScrollView></View>
      {!q.data ? <State q={q} /> : (
        <FlatList data={items} keyExtractor={(x) => String(x.id)} contentContainerStyle={{ padding: 16, paddingTop: 4, gap: 14, paddingBottom: i.bottom + 24, flexGrow: 1 }} onEndReached={() => { if (!more.failed) void next(); }} onEndReachedThreshold={0.8} initialNumToRender={6}
          refreshControl={<RefreshControl refreshing={q.refresh.busy} onRefresh={q.refresh.run} tintColor={c.via} />}
          ListHeaderComponent={items.length ? <Txt tone="mute" accessibilityLiveRegion="polite">{q.data.total === 1 ? b.oneResult : b.results(num(l, q.data.total))}</Txt> : undefined}
          ListEmptyComponent={<Empty icon="search" title={b.emptyT} text={b.emptyX}><Btn label={b.clear} kind="line" onPress={() => router.setParams({ p: `/${f.category}` })} /></Empty>}
          renderItem={({ item, index }) => <>{<CarCard car={item} />}{index === 2 && q.data?.ad && <View style={{ marginTop: 14 }}><AdBox ad={q.data.ad} /></View>}</>}
          ListFooterComponent={more.busy ? <ActivityIndicator color={c.via} style={{ padding: 16 }} /> : more.failed ? <Btn label={errorText(l, { status: 0 })} kind="text" onPress={() => void next()} /> : undefined} />
      )}
      <Sheet open={sort} title={b.sort} onClose={() => setSort(false)}><Options value={f.sort} options={SORTS.map((x) => ({ value: x, label: b.sorts[x] }))} onPick={(v) => { setSort(false); go({ sort: v as Sort }); }} /></Sheet>
      <SaveSearch open={save} onClose={() => setSave(false)} path={path} name={[name, ...f.fuel.map((x) => label(labels[l].fuel, x))].join(", ")} />
    </View>
  );
}
function SaveSearch({ open, onClose, path, name }: { open: boolean; onClose: () => void; path: string; name: string }) {
  const { locale: l } = useSession(), b = browse[l], [v, setV] = useState(name), [alerts, setAlerts] = useState(false), [st, set] = useState<{ busy?: boolean; ok?: boolean; error?: string }>({}), c = useColors();
  useEffect(() => { if (open) { setV(name.slice(0, 80)); setAlerts(false); set({}); } }, [open, name]);
  const go = async () => { set({ busy: true }); try { const r = await act("search.save", { path, name: v, alerts }); set(r.ok ? { ok: true } : { error: r.error }); } catch (e) { set({ error: errorText(l, e) }); } };
  return (
    <Sheet open={open} title={b.saveSearch} onClose={onClose}><ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, gap: 16 }}>
      {st.ok ? <Empty icon="check" title={b.searchSaved} text={account[l].searches.title}><Btn label={browse[l].seeAll} kind="line" onPress={() => { onClose(); router.dismissTo({ pathname: "/saved", params: { tab: "searches" } }); }} /></Empty> : <>
        <Input label={b.nameIt} value={v} onChangeText={setV} maxLength={80} />
        <View style={{ backgroundColor: c.paper, borderRadius: 14 }}><Toggle label={b.alertOn} value={alerts} onChange={setAlerts} last /></View>
        {st.error && <Note tone="bad" icon="warn">{st.error}</Note>}
        <Btn label={b.saveSearch} busy={st.busy} onPress={() => void go()} /></>}
    </ScrollView></Sheet>
  );
}
