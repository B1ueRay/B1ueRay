import type { MapData, RoadKind } from "./mapTypes";

type Road = MapData["roads"][number];

/** Минимальная ширина, с которой `"track"` в запечённой трассе — это автодром (bake-osm: raceway → 12 м, грунтовка → 4 м). */
const RACEWAY_MIN_WIDTH = 10;

/** Карта — запечённая трасса (IRL-автодром/старый формат `track-…`), а не город или генератор. */
export function isTrackMap(map: Pick<MapData, "id" | "routes">): boolean {
  return map.id.startsWith("track-") || map.id.startsWith("irl-") || !!map.routes?.length;
}

/**
 * Настоящий вид покрытия дороги. Старые запечённые трассы (public/tracks/*.json) хранят `highway=raceway`
 * как `"track"` (грунтовка) — на карте с маршрутами такая широкая дорога (или названная raceway) — это асфальт автодрома.
 * Узкие `"track"` (4 м: highway=track, «Farm track» генератора) остаются грунтом.
 */
export function roadKind(map: Pick<MapData, "id" | "routes">, road: Pick<Road, "kind" | "width" | "name">): RoadKind {
  if (road.kind !== "track" || !isTrackMap(map)) return road.kind;
  return road.width >= RACEWAY_MIN_WIDTH || /raceway/i.test(road.name ?? "") ? "raceway" : "track";
}
