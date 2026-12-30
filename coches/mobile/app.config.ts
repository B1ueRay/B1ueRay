import type { ExpoConfig } from "expo/config";
/** Values that differ per build come from the environment (see README). The defaults never point at a real server. */
const api = process.env.EXPO_PUBLIC_API_URL ?? "", host = /^https:\/\/([^/:]+)/.exec(api)?.[1];
const projectId = process.env.EAS_PROJECT_ID;
const config: ExpoConfig = {
  name: "Rodavo", slug: "rodavo", scheme: "rodavo", version: "1.0.0", orientation: "portrait", userInterfaceStyle: "automatic", icon: "./assets/icon.png",
  // App texts in three languages; iOS permission questions follow the phone's language
  locales: { es: "./assets/es.json", en: "./assets/en.json", ru: "./assets/ru.json" },
  ios: {
    bundleIdentifier: "es.rodavo.app", supportsTablet: false, associatedDomains: host ? [`applinks:${host}`] : undefined,
    infoPlist: { ITSAppUsesNonExemptEncryption: false, CFBundleDevelopmentRegion: "es", CFBundleAllowMixedLocalizations: true },
  },
  android: {
    package: "es.rodavo.app", adaptiveIcon: { foregroundImage: "./assets/adaptive.png", backgroundColor: "#0a4a9e" },
    // The photo picker and the camera app need no broad storage or microphone access
    blockedPermissions: ["android.permission.SYSTEM_ALERT_WINDOW", "android.permission.RECORD_AUDIO", "android.permission.READ_EXTERNAL_STORAGE", "android.permission.WRITE_EXTERNAL_STORAGE", "android.permission.READ_MEDIA_IMAGES", "android.permission.READ_MEDIA_VIDEO"],
    intentFilters: host ? [{ action: "VIEW", autoVerify: true, data: [{ scheme: "https", host, pathPrefix: "/anuncio" }], category: ["BROWSABLE", "DEFAULT"] }] : undefined,
  },
  web: { bundler: "metro", output: "single" },
  plugins: [
    "expo-router", "expo-localization", "expo-image", "expo-font", "expo-web-browser",
    ["expo-secure-store", { faceIDPermission: false }],
    ["expo-splash-screen", { image: "./assets/splash.png", imageWidth: 140, backgroundColor: "#0a4a9e" }],
    ["expo-image-picker", { photosPermission: "Rodavo usa las fotos que elijas para tu anuncio.", cameraPermission: "Rodavo usa la cámara para hacer las fotos de tu anuncio.", microphonePermission: false }],
    ["expo-notifications", { icon: "./assets/notification.png", color: "#0a4a9e", defaultChannel: "default" }],
  ],
  extra: { eas: projectId ? { projectId } : undefined },
};
export default config;
