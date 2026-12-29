/** Формат запечённой карты (из OpenStreetMap через scripts/bake-osm.mjs, либо процедурный). Координаты в метрах, x — восток, z — юг. */
/** `raceway` — асфальт автодрома (OSM highway=raceway); `track` — грунтовка (highway=track). */
export type RoadKind = "primary" | "secondary" | "residential" | "service" | "track" | "raceway" | "motorway";
export type AreaKind = "parking" | "industrial" | "grass" | "water" | "garages" | "plaza";
export type SpotKind = "parking" | "abandoned" | "alley" | "coop" | "private";

export interface MapData {
  id: string;
  name: string;
  attribution: string;
  origin?: { lat: number; lon: number };
  size: number; // сторона квадрата, м (карта от −size/2 до +size/2)
  spawn: { x: number; z: number; yaw: number };
  roads: { pts: [number, number][]; width: number; kind: RoadKind; name?: string }[];
  buildings: { pts: [number, number][]; h: number; kind?: string }[];
  areas: { pts: [number, number][]; kind: AreaKind }[];
  barriers: { pts: [number, number][] }[];
  spots: { x: number; z: number; kind: SpotKind; name: string; locId?: string }[];
  zones: { x: number; z: number; r: number; mul: number; name: string }[];
  clips: { x: number; z: number }[];
  /** Готовые маршруты (тайм-атака, серпантин). Если нет — маршрут строится по самой длинной дороге. */
  routes?: { id: string; name: string; pts: [number, number][] }[];
  /** Для сгенерированных карт: сид и тема (для таблиц лидеров и обмена кодом). */
  seed?: number;
  theme?: string;
}
