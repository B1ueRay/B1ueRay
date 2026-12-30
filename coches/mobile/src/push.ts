import { Platform } from "react-native";
import Constants from "expo-constants";
import * as N from "expo-notifications";
import { act } from "./api";
import { load, save } from "./store";
/** Off until the person turns it on. The token is removed from the server on log-out. */
if (Platform.OS !== "web") N.setNotificationHandler({ handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }) });
const projectId = () => (Constants.expoConfig?.extra?.eas as { projectId?: string } | undefined)?.projectId;
/** Without a project id (no Expo account linked yet) notifications cannot work, so the app does not offer them. */
export const pushAvailable = () => Platform.OS !== "web" && !!projectId();
export const pushOn = async () => (await load("push")) !== null;
export const pushAsked = async () => (await load("push-asked")) !== null;
export const markAsked = () => save("push-asked", "1");
async function register() {
  const { data } = await N.getExpoPushTokenAsync({ projectId: projectId() });
  await act("push.on", { token: data });
  await save("push", data);
}
export async function enablePush(): Promise<"on" | "denied" | "failed"> {
  if (!pushAvailable()) return "failed";
  await markAsked();
  try {
    if (Platform.OS === "android") await N.setNotificationChannelAsync("default", { name: "Rodavo", importance: N.AndroidImportance.DEFAULT });
    const p = await N.requestPermissionsAsync();
    if (!p.granted) return "denied";
    await register();
    return "on";
  } catch { return "failed"; }
}
export async function forgetPush() { const token = await load("push"); if (!token) return; await save("push", null); await act("push.off", { token }); }
/** Same phone, new session: the token has to belong to whoever is signed in now. */
export async function renewPush() { if (pushAvailable() && (await pushOn())) await register().catch(() => {}); }
/** Server links are web paths; map them to screens. */
export function screenFor(href: string | null | undefined): string | null {
  if (!href) return null;
  const chat = /^\/cuenta\/mensajes\/(\d+)/.exec(href), ad = /^\/anuncio\/.*?-?(\d+)$/.exec(href);
  if (chat) return `/thread/${chat[1]}`;
  if (ad) return `/listing/${ad[1]}`;
  if (/^\/(coches|motos|furgonetas|autocaravanas)([/?]|$)/.test(href)) return `/results?p=${encodeURIComponent(href)}`;
  if (href.startsWith("/cuenta/decisiones")) return "/decisions";
  if (href === "/cuenta") return "/sell";
  return null;
}
