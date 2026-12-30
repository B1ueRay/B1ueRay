import { Platform } from "react-native";
import * as Secure from "expo-secure-store";
/** Keychain / Keystore. The web build exists only to test the screens, so it forgets everything on close. */
const web = typeof sessionStorage === "undefined" ? null : sessionStorage;
export const load = async (k: string) => { try { return Platform.OS === "web" ? web?.getItem(k) ?? null : await Secure.getItemAsync(k); } catch { return null; } };
export const save = async (k: string, v: string | null) => {
  if (Platform.OS === "web") { if (v === null) web?.removeItem(k); else web?.setItem(k, v); return; }
  if (v === null) await Secure.deleteItemAsync(k); else await Secure.setItemAsync(k, v, { keychainAccessible: Secure.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY });
};
