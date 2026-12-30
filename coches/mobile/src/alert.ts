import { Alert as Native, Platform, type AlertButton } from "react-native";
/** Native alerts. react-native-web has none, so the test build falls back to the browser's own dialogs. */
export const Alert = {
  alert(title: string, text?: string, buttons?: AlertButton[]) {
    if (Platform.OS !== "web") return Native.alert(title, text, buttons, { cancelable: true });
    const go = buttons?.find((b) => b.style !== "cancel"), msg = [title, text, go?.text].filter(Boolean).join("\n");
    if (!go) window.alert(msg); else if (window.confirm(msg)) go.onPress?.();
  },
};
