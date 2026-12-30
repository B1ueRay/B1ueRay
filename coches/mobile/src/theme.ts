import { useColorScheme } from "react-native";
/** Spanish motorway signs: blue panel with a white rule, yellow only for selling. Dark values keep 4.5:1 for text. */
const light = { bg: "#eef2f6", paper: "#ffffff", ink: "#17202c", mute: "#56616f", line: "#d3dae2", via: "#0a4a9e", viaSoft: "#e3ecf8", onVia: "#ffffff", viaFill: "#0a4a9e", obra: "#ffc91f", onObra: "#17202c", obraSoft: "#fff6d6", ok: "#0b7a4b", okSoft: "#e0f3ea", bad: "#b3261e", badSoft: "#fbe9e7", input: "#8b97a5", sign: "#0a4a9e" };
const dark: typeof light = { bg: "#0e151e", paper: "#182330", ink: "#eef3f8", mute: "#a9b6c4", line: "#2d3b4b", via: "#8ab8f5", viaSoft: "#1d3452", onVia: "#ffffff", viaFill: "#1f62bd", obra: "#ffc91f", onObra: "#17202c", obraSoft: "#3b3213", ok: "#6fd3a5", okSoft: "#153a2b", bad: "#ff9d94", badSoft: "#45201d", input: "#6d7c8d", sign: "#0b438c" };
export type Colors = typeof light;
export const useColors = (): Colors => (useColorScheme() === "dark" ? dark : light);
export const useDark = () => useColorScheme() === "dark";
export const FONT = { r: "Overpass_400Regular", b: "Overpass_700Bold", x: "Overpass_800ExtraBold" };
/** iOS text styles at the default size; React Native scales them with the person's text setting */
export const TYPE = { large: 32, title: 24, head: 20, body: 17, sub: 15, foot: 13 } as const;
