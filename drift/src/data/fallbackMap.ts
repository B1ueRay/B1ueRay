import type { MapData } from "./mapTypes";

/** Процедурный портовый район — используется, если нет запечённой карты реального города. */
export function fallbackMap(): MapData {
  let seed = 1337;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const S = 900;
  const roads: MapData["roads"] = [];
  const buildings: MapData["buildings"] = [];
  const areas: MapData["areas"] = [];
  const barriers: MapData["barriers"] = [];
  const grid = [-360, -180, 0, 180, 360];
  for (const x of grid) roads.push({ pts: [[x, -400], [x, 400]], width: x === 0 ? 16 : 11, kind: x === 0 ? "primary" : "secondary", name: "Портовая" });
  for (const z of grid) roads.push({ pts: [[-400, z], [400, z]], width: z === 0 ? 16 : 11, kind: z === 0 ? "primary" : "secondary", name: "Заводская" });
  // серпантин на «сопку»
  const hill: [number, number][] = [];
  for (let i = 0; i <= 40; i++) {
    const t = i / 40;
    hill.push([-270 + Math.sin(t * Math.PI * 4) * 70, -360 + t * 180]);
  }
  roads.push({ pts: hill, width: 9, kind: "residential", name: "Серпантин" });
  // переулки
  for (let i = 0; i < 6; i++) {
    const x0 = 200 + i * 28;
    roads.push({ pts: [[x0, 180], [x0, 360]], width: 5, kind: "service", name: "Переулок" });
    if (i < 5) for (let k = 0; k < 4; k++) buildings.push({ h: 9 + rnd() * 9, kind: "house", pts: [[x0 + 5, 190 + k * 42], [x0 + 23, 190 + k * 42], [x0 + 23, 222 + k * 42], [x0 + 5, 222 + k * 42]] });
  }
  // кварталы со складами
  for (let gx = 0; gx < 4; gx++) {
    for (let gz = 0; gz < 4; gz++) {
      const cx = grid[gx] + 90;
      const cz = grid[gz] + 90;
      if (gx === 3 && gz === 3) continue; // переулки
      if (gx === 0 && gz === 0) {
        areas.push({ kind: "grass", pts: [[cx - 90, cz - 90], [cx + 90, cz - 90], [cx + 90, cz + 90], [cx - 90, cz + 90]] });
        continue;
      }
      if (gx === 3 && gz === 0) {
        areas.push({ kind: "parking", pts: [[cx - 75, cz - 75], [cx + 75, cz - 75], [cx + 75, cz + 75], [cx - 75, cz + 75]] });
        buildings.push({ h: 5, kind: "ruin", pts: [[cx - 70, cz - 80], [cx - 20, cz - 80], [cx - 20, cz - 70], [cx - 70, cz - 70]] });
        continue;
      }
      if (gx === 2 && gz === 2) {
        // большой асфальтовый пятак — дрифт-площадка
        areas.push({ kind: "parking", pts: [[cx - 80, cz - 80], [cx + 80, cz - 80], [cx + 80, cz + 80], [cx - 80, cz + 80]] });
        continue;
      }
      if (gx === 1 && gz === 1) {
        areas.push({ kind: "parking", pts: [[cx - 70, cz - 60], [cx + 70, cz - 60], [cx + 70, cz + 60], [cx - 70, cz + 60]] });
        buildings.push({ h: 14, kind: "retail", pts: [[cx - 60, cz - 85], [cx + 60, cz - 85], [cx + 60, cz - 62], [cx - 60, cz - 62]] });
        continue;
      }
      if (gx === 0 && gz === 3) {
        // ГСК: ряды гаражей
        for (let r = 0; r < 5; r++) {
          const z0 = cz - 70 + r * 30;
          buildings.push({ h: 3, kind: "garages", pts: [[cx - 70, z0], [cx + 70, z0], [cx + 70, z0 + 8], [cx - 70, z0 + 8]] });
        }
        areas.push({ kind: "garages", pts: [[cx - 80, cz - 80], [cx + 80, cz - 80], [cx + 80, cz + 80], [cx - 80, cz + 80]] });
        continue;
      }
      const n = 2 + Math.floor(rnd() * 3);
      for (let k = 0; k < n; k++) {
        const w = 30 + rnd() * 50;
        const d = 20 + rnd() * 40;
        const bx = cx - 75 + rnd() * (150 - w);
        const bz = cz - 75 + rnd() * (150 - d);
        buildings.push({ h: 6 + rnd() * 18, kind: "industrial", pts: [[bx, bz], [bx + w, bz], [bx + w, bz + d], [bx, bz + d]] });
      }
      areas.push({ kind: "industrial", pts: [[cx - 85, cz - 85], [cx + 85, cz - 85], [cx + 85, cz + 85], [cx - 85, cz + 85]] });
    }
  }
  // вода (бухта) за краем и бетонный парапет
  areas.push({ kind: "water", pts: [[-450, 410], [450, 410], [450, 450], [-450, 450]] });
  barriers.push({ pts: [[-420, -420], [420, -420], [420, 405], [-420, 405], [-420, -420]] });
  return {
    id: "fallback", name: "Port District (процедурная, EU/US-стиль)",
    attribution: "Процедурная карта. Реальный город подключается через scripts/bake-osm.mjs (данные © участники OpenStreetMap, ODbL).",
    size: S, spawn: { x: 40, z: 60, yaw: Math.PI / 2 },
    roads, buildings, areas, barriers,
    spots: [
      { x: -90, z: -90, kind: "parking", name: "Парковка молла", locId: "mall" },
      { x: 270, z: 270, kind: "alley", name: "Задворки", locId: "alley" },
      { x: 270, z: -270, kind: "abandoned", name: "Мёртвый молл", locId: "deadlot" },
      { x: -270, z: 270, kind: "coop", name: "Боксы-хранилища", locId: "coop" },
      { x: -340, z: -170, kind: "private", name: "Сарай на ферме", locId: "private" },
    ],
    zones: [{ x: 90, z: 90, r: 80, mul: 2, name: "Дрифт-пятак ×2" }, { x: -270, z: -270, r: 110, mul: 1.5, name: "Серпантин ×1.5" }],
    clips: [{ x: 40, z: 40 }, { x: 140, z: 140 }, { x: 140, z: 40 }, { x: 40, z: 140 }],
    routes: [
      { id: "loop", name: "Кольцо по складам", pts: [[-180, -180], [180, -180], [180, 180], [-180, 180], [-180, -180]] },
      { id: "serpentine", name: "Серпантин", pts: hill },
    ],
  };
}
