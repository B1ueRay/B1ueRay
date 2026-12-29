#!/usr/bin/env node
/**
 * OpenStreetMap → MapData JSON для игры.
 *
 *   node scripts/bake-osm.mjs city  --bbox 33.790,-118.176,33.808,-118.154 --name "Signal Hill, Long Beach"
 *   node scripts/bake-osm.mjs track irwin          (пресеты трасс ниже)
 *   node scripts/bake-osm.mjs city  --input dump.json --bbox ...   (офлайн: готовый ответ Overpass)
 *
 * Данные © участники OpenStreetMap, лицензия ODbL 1.0. Атрибуция обязательна и пишется в карту.
 * Запросы идут через curl (он уважает HTTPS_PROXY), без персональных данных в User-Agent.
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const ENDPOINTS = ["https://overpass-api.de/api/interpreter", "https://overpass.kumi.systems/api/interpreter"];
const ATTRIB = "Данные © участники OpenStreetMap (openstreetmap.org/copyright), ODbL 1.0.";

/** IRL-трассы: поиск по имени в регионе, затем бейк окрестности. Названия в игре — «по мотивам». */
const TRACKS = {
  irwin: { out: "tracks/irwin.json", game: "Industry Bowl", find: "Irwindale", near: [34.1095, -117.9848], region: [33.9, -118.2, 34.3, -117.7], mode: "drift" },
  evergreen: { out: "tracks/evergreen.json", game: "Cascade Speedbowl", find: "Evergreen", near: [47.8687, -121.9930], region: [47.75, -122.1, 47.95, -121.8], mode: "drift" },
  "lb-street": { out: "tracks/lb-street.json", game: "Harbor Street Course", bbox: [33.758, -118.205, 33.776, -118.183], routeRoad: "Shoreline", mode: "drift" },
  lydd: { out: "tracks/lydd.json", game: "Kentish Downs Circuit", find: "Lydden", near: [51.1772, 1.1990], region: [51.1, 1.0, 51.3, 1.3], mode: "timeAttack" },
  tees: { out: "tracks/tees.json", game: "Northside Autodrome", find: "Teesside", near: [54.5862, -1.1920], region: [54.5, -1.3, 54.65, -1.1], mode: "drift" },
  warsaw: { out: "tracks/warsaw.json", game: "Vistula Stadium Drift", bbox: [52.2335, 21.036, 52.2425, 21.053], mode: "drift" },
};

// ---------------- аргументы ----------------
const [cmd, ...rest] = process.argv.slice(2);
const opt = {};
for (let i = 0; i < rest.length; i++) {
  if (rest[i].startsWith("--")) opt[rest[i].slice(2)] = rest[i + 1]?.startsWith("--") || rest[i + 1] === undefined ? true : rest[++i];
  else opt._ = rest[i];
}
if (!cmd || !["city", "track"].includes(cmd)) {
  console.log("Использование:\n  bake-osm.mjs city --bbox S,W,N,E [--name ...] [--out public/maps/city.json] [--input overpass.json]\n  bake-osm.mjs track <" + Object.keys(TRACKS).join("|") + ">");
  process.exit(1);
}

function overpass(q) {
  let lastErr;
  for (let attempt = 0; attempt < 3; attempt++) {
    for (const url of ENDPOINTS) {
      try {
        const out = execFileSync("curl", ["-sS", "--fail", "--max-time", "200", "-A", "SidewaysSyndicate-bake/0.1", "-X", "POST", url, "--data-urlencode", `data=${q}`], { maxBuffer: 1 << 30, stdio: ["ignore", "pipe", "pipe"] }).toString("utf8");
        // при ошибке Overpass отвечает HTML-страницей с кодом 200
        if (!out.trimStart().startsWith("{")) throw new Error(out.match(/Error<\/strong>:([^<]*)/)?.[1]?.trim() ?? "не JSON");
        const json = JSON.parse(out);
        // таймаут/нехватка памяти: Overpass отдаёт частичный JSON с полем remark — такой ответ не принимаем
        if (json.remark && /error|timed out|out of memory/i.test(json.remark)) throw new Error(`частичный ответ: ${json.remark}`);
        return json;
      } catch (e) {
        lastErr = e;
        console.warn(`  ${url}: ${String(e.message).split("\n")[0].slice(0, 120)}`);
      }
    }
    execFileSync("sleep", [String(10 * (attempt + 1))]);
  }
  throw lastErr;
}

const pad = (b, m) => {
  const dLat = m / 110540;
  const dLon = m / (111320 * Math.cos((((b[0] + b[2]) / 2) * Math.PI) / 180));
  return [b[0] - dLat, b[1] - dLon, b[2] + dLat, b[3] + dLon];
};

// ---------------- запрос ----------------
let bbox;
let name;
let outFile;
let track = null;
if (cmd === "track") {
  track = TRACKS[opt._];
  if (!track) throw new Error(`Нет пресета ${opt._}`);
  outFile = `public/${track.out}`;
  name = track.game;
  if (track.bbox) bbox = track.bbox;
  else {
    console.log(`Ищу трассу «${track.find}» в регионе…`);
    let r = { elements: [] };
    try { r = overpass(`[out:json][timeout:120];(way["highway"="raceway"]["name"~"${track.find}",i](${track.region.join(",")});way["leisure"="track"]["name"~"${track.find}",i](${track.region.join(",")});way["sport"="motor"]["name"~"${track.find}",i](${track.region.join(",")}););out geom;`); } catch (e) { console.warn(`  поиск по имени не удался (${String(e.message).slice(0, 80)}), беру квадрат вокруг координат площадки`); }
    const pts = r.elements.flatMap((e) => e.geometry ?? []);
    if (!pts.length && track.near) bbox = pad([track.near[0], track.near[1], track.near[0], track.near[1]], 700);
    else if (!pts.length) throw new Error("Трасса не найдена в OSM — уточни имя или bbox");
    else bbox = pad([Math.min(...pts.map((p) => p.lat)), Math.min(...pts.map((p) => p.lon)), Math.max(...pts.map((p) => p.lat)), Math.max(...pts.map((p) => p.lon))], 250);
  }
} else {
  if (!opt.bbox) throw new Error("--bbox S,W,N,E обязателен");
  bbox = String(opt.bbox).split(",").map(Number);
  name = opt.name ?? "Реальный город";
  outFile = opt.out ?? "public/maps/city.json";
}
const [S, W, N, E] = bbox;
const lat0 = (S + N) / 2;
const lon0 = (W + E) / 2;
const kx = 111320 * Math.cos((lat0 * Math.PI) / 180);
const kz = 110540;
const P = (lat, lon) => [Math.round((lon - lon0) * kx * 10) / 10, Math.round(-(lat - lat0) * kz * 10) / 10]; // x — восток, z — юг

const query = `[out:json][timeout:180][maxsize:536870912][bbox:${S},${W},${N},${E}];
(
  way["highway"];
  way["building"];
  way["amenity"="parking"];
  way["landuse"~"^(garages|industrial|commercial|retail|grass|brownfield|recreation_ground|farmyard)$"];
  way["leisure"~"^(park|pitch|track)$"];
  way["natural"="water"];
  way["shop"="storage_rental"];
  way["abandoned"];
  way["disused:amenity"];
);
out body geom qt;`;
console.log(`Запрос Overpass: bbox ${bbox.map((x) => x.toFixed(4)).join(",")}`);
const data = opt.input ? JSON.parse(readFileSync(opt.input, "utf8")) : overpass(query);
const ways = data.elements.filter((e) => e.type === "way" && e.geometry?.length >= 2);
console.log(`  получено ${ways.length} линий/полигонов`);

// ---------------- конвертация ----------------
const ROAD = {
  motorway: ["motorway", 20], trunk: ["primary", 16], primary: ["primary", 16], secondary: ["secondary", 12], tertiary: ["secondary", 11],
  unclassified: ["residential", 8], residential: ["residential", 8], living_street: ["residential", 6], service: ["service", 5],
  track: ["track", 4], raceway: ["raceway", 12], // raceway — асфальт автодрома, не грунт
};
const roads = [];
const buildings = [];
const areas = [];
const spots = [];
const zones = [];
const routes = [];
const polyArea = (pts) => Math.abs(pts.reduce((s, p, i) => { const q = pts[(i + 1) % pts.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) / 2);
const centroid = (pts) => [pts.reduce((s, p) => s + p[0], 0) / pts.length, pts.reduce((s, p) => s + p[1], 0) / pts.length];
const closed = (e) => e.geometry.length > 3 && e.geometry[0].lat === e.geometry.at(-1).lat && e.geometry[0].lon === e.geometry.at(-1).lon;

/** Имена из OSM — чужие данные: только текст, без разметки, ограниченной длины. */
const clean = (n) => (n == null ? undefined : String(n).replace(/[<>&"'`\u0000-\u001f]/g, "").trim().slice(0, 60) || undefined);
const B0 = Math.max(kx * (E - W), kz * (N - S)) / 2 + 10;
/** Обрезка полилинии по квадрату карты: возвращает куски внутри. */
const clip = (pts) => {
  const runs = [];
  let cur = [];
  for (const p of pts) {
    if (Math.abs(p[0]) <= B0 && Math.abs(p[1]) <= B0) cur.push(p);
    else { if (cur.length >= 2) runs.push(cur); cur = []; }
  }
  if (cur.length >= 2) runs.push(cur);
  return runs;
};
const parkings = [];
const garagesAreas = [];
const abandoned = [];
const alleys = [];
const raceways = [];
for (const e of ways) {
  const t = e.tags ?? {};
  const pts = e.geometry.map((g) => P(g.lat, g.lon));
  const hw = t.highway?.replace(/_link$/, "");
  // кольцевые развязки и замкнутые проезды — тоже дороги (кроме площадей area=yes)
  if (hw && ROAD[hw] && t.area !== "yes") {
    const [kind, width] = ROAD[hw];
    const lanes = Number(t.lanes);
    const w = Number.isFinite(lanes) && lanes > 0 ? Math.max(width * 0.7, lanes * 3.5) : width;
    for (const run of clip(pts)) roads.push({ pts: run, width: Math.round(w * 10) / 10, kind, name: clean(t.name) ?? hw });
    if (t.service === "alley") alleys.push(pts);
    if (hw === "raceway") raceways.push({ pts, name: clean(t.name) ?? "raceway" });
    continue;
  }
  if (!closed(e)) continue;
  const poly = pts.slice(0, -1);
  if (t.building) {
    const lv = Number(t["building:levels"]);
    const hh = Number.parseFloat(t.height);
    const h = Number.isFinite(hh) ? hh : Number.isFinite(lv) ? lv * 3.2 : t.building === "garage" || t.building === "garages" ? 3 : 8;
    const kind = /industrial|warehouse|factory|manufacture/.test(t.building) ? "industrial" : /retail|commercial|supermarket|office/.test(t.building) ? "retail" : /garage/.test(t.building) ? "garages" : /ruins|abandoned/.test(t.building) || t.abandoned ? "ruin" : "house";
    buildings.push({ pts: poly, h: Math.min(120, Math.max(2.5, Math.round(h * 10) / 10)), kind });
    continue;
  }
  let kind = null;
  if (t.amenity === "parking" && t.parking !== "multi-storey" && t.parking !== "underground") kind = "parking";
  else if (t.landuse === "garages" || t.shop === "storage_rental") kind = "garages";
  else if (t.landuse === "industrial" || t.landuse === "brownfield") kind = "industrial";
  else if (t.landuse === "commercial" || t.landuse === "retail") kind = "plaza";
  else if (t.landuse === "grass" || t.leisure === "park" || t.landuse === "recreation_ground" || t.landuse === "farmyard") kind = "grass";
  else if (t.natural === "water") kind = "water";
  if (!kind) continue;
  areas.push({ pts: poly, kind });
  const a = polyArea(poly);
  if (kind === "parking") parkings.push({ poly, a, name: clean(t.name) });
  if (kind === "garages") garagesAreas.push({ poly, a });
  if (t.abandoned || t["disused:amenity"] || t.landuse === "brownfield") abandoned.push({ poly, a });
  if (t.landuse === "farmyard") abandoned.push({ poly, a, farm: true });
}

parkings.sort((a, b) => b.a - a.a);
const half = Math.max(kx * (E - W), kz * (N - S)) / 2;
const inPoly = (x, z, poly) => {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i];
    const [xj, zj] = poly[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
};
const nearBuilding = (x, z) => buildings.some((b) => inPoly(x, z, b.pts) || b.pts.some((p) => (p[0] - x) ** 2 + (p[1] - z) ** 2 < 16));
/** Точка внутри полигона и не в здании: центр, иначе перебор сетки. */
const freePoint = (poly) => {
  const [cx, cz] = centroid(poly);
  if (inPoly(cx, cz, poly) && !nearBuilding(cx, cz)) return [cx, cz];
  const xs = poly.map((p) => p[0]);
  const zs = poly.map((p) => p[1]);
  const [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
  for (let k = 1; k <= 12; k++)
    for (let i = 0; i <= k; i++)
      for (let j = 0; j <= k; j++) {
        const x = x0 + ((x1 - x0) * i) / k;
        const z = z0 + ((z1 - z0) * j) / k;
        if (inPoly(x, z, poly) && !nearBuilding(x, z)) return [x, z];
      }
  return null;
};
const addSpot = (poly, kind, nm, locId) => {
  if (!poly) return;
  const pt = poly.length > 2 && kind !== "alley" ? freePoint(poly) : poly[Math.floor(poly.length / 2)];
  if (pt) spots.push({ x: pt[0], z: pt[1], kind, name: nm, locId });
};
addSpot(parkings[1]?.poly ?? parkings[0]?.poly, "parking", parkings[1]?.name ?? "Парковка молла", "mall");
addSpot(alleys.length ? alleys[Math.floor(alleys.length / 2)] : null, "alley", "Задворки", "alley");
addSpot(abandoned.find((x) => !x.farm)?.poly ?? parkings.at(-1)?.poly, "abandoned", "Мёртвая стоянка", "deadlot");
addSpot(garagesAreas.sort((a, b) => b.a - a.a)[0]?.poly, "coop", "Боксы-хранилища", "coop");
addSpot(abandoned.find((x) => x.farm)?.poly, "private", "Сарай на ферме", "private");

const pad0 = parkings[0];
let spawn = { x: 0, z: 0, yaw: 0 };
let clips = [];
if (pad0) {
  const [cx, cz] = centroid(pad0.poly);
  const r = Math.sqrt(pad0.a) / 2;
  zones.push({ x: cx, z: cz, r, mul: 2, name: `${pad0.name ?? "Парковка"} ×2` });
  clips = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => ({ x: cx + a * r * 0.45, z: cz + b * r * 0.45 }));
  const sp = freePoint(pad0.poly) ?? [cx, cz];
  spawn = { x: sp[0], z: sp[1], yaw: 0 };
}
if (raceways.length) {
  const longest = raceways.sort((a, b) => b.pts.length - a.pts.length)[0];
  routes.push({ id: "loop", name: longest.name, pts: longest.pts });
  const [cx, cz] = centroid(longest.pts);
  zones.push({ x: cx, z: cz, r: half * 0.6, mul: 2, name: "Трасса ×2" });
  spawn = { x: longest.pts[0][0], z: longest.pts[0][1], yaw: Math.atan2(longest.pts[1][0] - longest.pts[0][0], longest.pts[1][1] - longest.pts[0][1]) };
} else if (track?.routeRoad) {
  const seg = roads.filter((r) => new RegExp(track.routeRoad, "i").test(r.name ?? "")).flatMap((r) => r.pts);
  if (seg.length > 1) {
    routes.push({ id: "loop", name: track.routeRoad, pts: seg });
    spawn = { x: seg[0][0], z: seg[0][1], yaw: Math.atan2(seg[1][0] - seg[0][0], seg[1][1] - seg[0][1]) };
  }
}

const B = half + 10;
const map = {
  id: cmd === "track" ? `irl-${opt._}` : `osm-${S.toFixed(3)}_${W.toFixed(3)}`,
  name,
  attribution: ATTRIB + (cmd === "track" ? " Название трассы изменено: без лицензии площадки." : ""),
  origin: { lat: lat0, lon: lon0 },
  size: Math.ceil(half * 2 + 40),
  spawn, roads, buildings, areas,
  barriers: [{ pts: [[-B, -B], [B, -B], [B, B], [-B, B], [-B, -B]] }],
  spots, zones, clips, routes,
};
const dest = resolve(ROOT, outFile);
mkdirSync(dirname(dest), { recursive: true });
writeFileSync(dest, JSON.stringify(map));
console.log(`Готово: ${outFile} — дорог ${roads.length}, зданий ${buildings.length}, площадок ${areas.length}, точек поиска ${spots.length}, маршрутов ${routes.length}`);
if (spots.length < 5) console.warn("  ⚠ найдены не все типы точек поиска — в этом квадрате нет части объектов");
