import "~/polyfill";
import { useEffect } from "react";
import { Platform } from "react-native";
import { DarkTheme, DefaultTheme, router, Stack, ThemeProvider } from "expo-router";
import { StatusBar } from "expo-status-bar";
import * as Splash from "expo-splash-screen";
import * as N from "expo-notifications";
import { useFonts } from "expo-font";
import { MaterialSymbols_400Regular } from "@expo-google-fonts/material-symbols/400Regular";
import { MaterialSymbols_400Regular_Filled } from "@expo-google-fonts/material-symbols/400Regular_Filled";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { Overpass_400Regular } from "@expo-google-fonts/overpass/400Regular";
import { Overpass_700Bold } from "@expo-google-fonts/overpass/700Bold";
import { Overpass_800ExtraBold } from "@expo-google-fonts/overpass/800ExtraBold";
import { account } from "@/i18n/account";
import { browse } from "@/i18n/browse";
import { chat } from "@/i18n/chat";
import { common } from "@/i18n/common";
import { reportsDict } from "@/i18n/reports";
import { screenFor } from "~/push";
import { SessionProvider, useSession } from "~/session";
import { app } from "~/strings";
import { FONT, useColors, useDark } from "~/theme";

void Splash.preventAutoHideAsync();
export const unstable_settings = { initialRouteName: "(tabs)" };
export default function Root() { return <SafeAreaProvider><SessionProvider><App /></SessionProvider></SafeAreaProvider>; }

function App() {
  const [fonts, fontError] = useFonts({ Overpass_400Regular, Overpass_700Bold, Overpass_800ExtraBold, ...(Platform.OS === "ios" ? {} : { Symbols: MaterialSymbols_400Regular, SymbolsFilled: MaterialSymbols_400Regular_Filled }) }), { ready, locale: l } = useSession(), c = useColors(), dark = useDark(), t = app[l], ok = ready && (fonts || !!fontError);
  useEffect(() => { if (ok) Splash.hide(); }, [ok]);
  useEffect(() => {
    if (!ok || Platform.OS === "web") return;
    const open = (r: N.NotificationResponse | null) => { const to = screenFor(r?.notification.request.content.data?.href as string | undefined); if (to) router.push(to as never); };
    open(N.getLastNotificationResponse()); N.clearLastNotificationResponse();
    const s = N.addNotificationResponseReceivedListener((r) => { open(r); N.clearLastNotificationResponse(); });
    return () => s.remove();
  }, [ok]);
  if (!ok) return null;
  const base = dark ? DarkTheme : DefaultTheme, modal = { presentation: "modal" as const };
  return (
    <ThemeProvider value={{ ...base, colors: { ...base.colors, primary: c.via, background: c.bg, card: c.paper, text: c.ink, border: c.line } }}>
      <StatusBar style="auto" />
      <Stack screenOptions={{ headerTintColor: c.via, headerTitleStyle: { fontFamily: FONT.b, color: c.ink }, headerBackButtonDisplayMode: "minimal", headerShadowVisible: false, headerStyle: { backgroundColor: c.bg }, contentStyle: { backgroundColor: c.bg }, title: "" }}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="anuncio/[slug]" options={{ headerShown: false }} />
        <Stack.Screen name="filters" options={{ ...modal, title: browse[l].filters }} />
        <Stack.Screen name="auth" options={modal} />
        <Stack.Screen name="write/[id]" options={{ ...modal, title: t.writeTo }} />
        <Stack.Screen name="report" options={{ ...modal, title: reportsDict[l].title }} />
        <Stack.Screen name="review/[id]" options={{ ...modal, title: chat[l].review.title }} />
        <Stack.Screen name="compare" options={{ title: common[l].compare }} />
        <Stack.Screen name="notifications" options={{ title: account[l].alerts.title }} />
        <Stack.Screen name="profile" options={{ title: account[l].profile.title }} />
        <Stack.Screen name="security" options={{ title: t.security }} />
        <Stack.Screen name="decisions" options={{ title: reportsDict[l].decTitle }} />
        <Stack.Screen name="guides/index" options={{ title: common[l].nav.guides }} />
      </Stack>
    </ThemeProvider>
  );
}
