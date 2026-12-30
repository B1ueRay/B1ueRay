import { Tabs } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useSession } from "~/session";
import { app } from "~/strings";
import { FONT, useColors } from "~/theme";
import { Icon, type IconName } from "~/ui";
const icon = (name: IconName) => function TabIcon({ color }: { color: unknown }) { return <Icon name={name} size={24} color={color as string} />; };
export default function TabsLayout() {
  const { locale, me } = useSession(), c = useColors(), t = app[locale].tabs, { bottom } = useSafeAreaInsets();
  return (
    <Tabs screenOptions={{ headerShown: false, tabBarAllowFontScaling: false, tabBarActiveTintColor: c.via, tabBarInactiveTintColor: c.mute, tabBarStyle: { backgroundColor: c.paper, borderTopColor: c.line, height: 58 + bottom, paddingBottom: bottom || 5 }, tabBarLabelStyle: { fontFamily: FONT.b, fontSize: 11 }, tabBarBadgeStyle: { backgroundColor: c.viaFill, color: "#fff" }, sceneStyle: { backgroundColor: c.bg } }}>
      <Tabs.Screen name="index" options={{ title: t.search, tabBarIcon: icon("search") }} />
      <Tabs.Screen name="saved" options={{ title: t.saved, tabBarIcon: icon("heartOn") }} />
      <Tabs.Screen name="sell" options={{ title: t.sell, tabBarIcon: icon("sell") }} />
      <Tabs.Screen name="messages" options={{ title: t.chat, tabBarIcon: icon("chat"), tabBarBadge: me?.unread || undefined }} />
      <Tabs.Screen name="account" options={{ title: t.me, tabBarIcon: icon("me"), tabBarBadge: me?.notices || undefined }} />
    </Tabs>
  );
}
