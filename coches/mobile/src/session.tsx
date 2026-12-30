import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AppState } from "react-native";
import { getLocales } from "expo-localization";
import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import { isLocale, type Locale } from "@/i18n";
import { act, ApiError, authCall, configure, get, type Me } from "./api";
import { forgetPush, renewPush } from "./push";
import { load, save } from "./store";

type Session = {
  ready: boolean; signedIn: boolean; me: Me | null; locale: Locale; setLocale: (l: Locale) => void; refresh: () => Promise<void>; begin: (token: string) => Promise<void>; signOut: (server?: boolean) => Promise<void>;
  favs: Set<number>; toggleFav: (id: number) => Promise<void>; compare: number[]; toggleCompare: (id: number) => boolean;
};
const Ctx = createContext<Session>(null!);
export const useSession = () => useContext(Ctx);
export const useLocale = () => useContext(Ctx).locale;
const phoneLocale = (): Locale => { for (const l of getLocales()) if (isLocale(l.languageCode)) return l.languageCode; return "es"; };

export function SessionProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false), [token, setToken] = useState<string | null>(null), [me, setMe] = useState<Me | null>(null), [locale, setL] = useState<Locale>(phoneLocale), [favs, setFavs] = useState<Set<number>>(new Set()), [compare, setCompare] = useState<number[]>([]);
  const current = useRef<string | null>(null);
  const clear = useCallback(() => { current.current = null; configure({ token: null }); setToken(null); setMe(null); setFavs(new Set()); void save("token", null); }, []);
  const refresh = useCallback(async () => {
    if (!current.current) return;
    const t = current.current;
    try { const m = await get<Me>("me"); if (t === current.current) { setMe(m); setFavs(new Set(m.favorites)); } } catch (e) { if (!(e instanceof ApiError)) throw e; /* offline: keep what we have; 401 is handled by `expired` */ }
  }, []);
  const begin = useCallback(async (t: string) => { current.current = t; configure({ token: t }); setToken(t); await save("token", t); await refresh(); void renewPush(); }, [refresh]);
  const signOut = useCallback(async (server = true) => {
    if (server) { await forgetPush().catch(() => {}); await authCall("sign-out", {}).catch(() => {}); }
    clear();
  }, [clear]);
  const setLocale = useCallback((l: Locale) => { setL(l); configure({ locale: l }); void save("locale", l); }, []);
  useEffect(() => {
    configure({ expired: clear, locale });
    void (async () => {
      const [t, l] = await Promise.all([load("token"), load("locale")]);
      if (isLocale(l)) setLocale(l);
      if (t) { current.current = t; configure({ token: t }); setToken(t); void refresh(); }
      setReady(true);
    })();
    const s = AppState.addEventListener("change", (x) => { if (x === "active") void refresh(); });
    return () => s.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs once
  }, []);
  const toggleFav = useCallback(async (id: number) => {
    if (!current.current) { router.push({ pathname: "/auth", params: { mode: "login" } }); return; }
    const flip = (on: boolean) => setFavs((s) => { const n = new Set(s); if (on) n.add(id); else n.delete(id); return n; });
    const was = favs.has(id);
    flip(!was); void Haptics.selectionAsync().catch(() => {});
    try { const r = await act<{ on?: boolean }>("favorite", { id }); flip(r.on === true); } catch { flip(was); }
  }, [favs]);
  const toggleCompare = useCallback((id: number) => { if (!compare.includes(id) && compare.length >= 4) return false; setCompare((c) => (c.includes(id) ? c.filter((x) => x !== id) : [...c, id])); return true; }, [compare]);
  const v = useMemo(() => ({ ready, signedIn: !!token, me, locale, setLocale, refresh, begin, signOut, favs, toggleFav, compare, toggleCompare }), [ready, token, me, locale, setLocale, refresh, begin, signOut, favs, toggleFav, compare, toggleCompare]);
  return <Ctx.Provider value={v}>{children}</Ctx.Provider>;
}
