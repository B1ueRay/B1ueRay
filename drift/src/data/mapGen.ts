import type { AreaKind, MapData, RoadKind } from "./mapTypes";

/**
 * Генератор случайных районов по сиду.
 * Один и тот же сид всегда даёт ту же карту: на этом держатся таблицы лидеров
 * «карта дня/недели» и обмен картами кодом (как тюнами).
 */

export type MapTheme = "port" | "industrial" | "suburb" | "hills";

export const THEMES: { id: MapTheme; name: string; desc: string }[] = [
  { id: "port", name: "Порт", desc: "Доки, склады, вода с одной стороны. Длинные прямые под заход." },
  { id: "industrial", name: "Промзона", desc: "Плотные кварталы складов, много бетонных площадок." },
  { id: "suburb", name: "Пригород", desc: "Частный сектор, молл, переулки. Узко и нервно." },
  { id: "hills", name: "Холмы", desc: "Меньше кварталов, больше серпантинов и пустырей." },
];

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Короткий код сида для обмена: 6 символов base36. */
export function seedCode(seed: number): string {
  return (seed >>> 0).toString(36).toUpperCase().padStart(6, "0").slice(-6);
}

/** Код или любая строка → сид. Корректный код возвращает исходный сид. */
export function parseSeed(s: string): number {
  const t = s.trim().toUpperCase();
  if (/^[0-9A-Z]{1,6}$/.test(t)) return parseInt(t, 36) >>> 0;
  let h = 0x811c9dc5;
  for (let i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 0x01000193);
  return (h >>> 0) % 2176782336; // 36^6 — чтобы код влезал в 6 символов
}

export function randomSeed(): number {
  return Math.floor(Math.random() * 2176782336);
}

/** Сид дня/недели (UTC) — одинаковый у всех игроков. */
export function periodSeed(kind: "day" | "week", date = new Date()): number {
  const day = Math.floor(date.getTime() / 86400000);
  const n = kind === "day" ? day : Math.floor((day + 3) / 7); // недели с понедельника
  return parseSeed(`${kind}-${n}`);
}

const NAME_A = ["Rust", "Iron", "Cedar", "Salt", "Copper", "Grey", "Harbor", "Mill", "Ash", "Stone", "Dock", "Granite", "Pine", "Canal", "Brick"];
const NAME_B = ["water", "bridge", "field", "gate", "wood", "haven", "point", "ford", "side", "yard", "port", "ridge", "brook", "vale", "end"];
const NAME_C: Record<MapTheme, string[]> = {
  port: ["Docks", "Wharf", "Terminal", "Pier District"],
  industrial: ["Industrial Park", "Works", "Freight Yard", "Trade Estate"],
  suburb: ["Heights", "Flats", "Commons", "Township"],
  hills: ["Hills", "Canyon", "Pass", "Overlook"],
};

type Cell = { ix: number; iz: number; x0: number; x1: number; z0: number; z1: number; cx: number; cz: number; w: number; d: number; edge: boolean; corner: boolean };

export function generateMap(seed: number, themeArg?: MapTheme): MapData {
  const rnd = mulberry32(seed);
  const pick = <T>(a: readonly T[]): T => a[Math.floor(rnd() * a.length)];
  const range = (a: number, b: number) => a + rnd() * (b - a);
  const drawn = pick(["port", "industrial", "suburb", "hills"] as const); // тянем всегда, чтобы сид давал одну геометрию
  const theme: MapTheme = themeArg ?? drawn;
  const S = 900 + Math.floor(rnd() * 4) * 120; // 900…1260 м
  const half = S / 2 - 40;

  // ---------- сетка улиц с неравным шагом ----------
  const minStep = theme === "hills" ? 200 : theme === "suburb" ? 150 : 165;
  const maxStep = theme === "hills" ? 270 : theme === "suburb" ? 200 : 235;
  const lines = (): number[] => {
    const out = [-half];
    while (out[out.length - 1] + minStep < half) {
      const next = out[out.length - 1] + range(minStep, maxStep);
      out.push(next > half - minStep * 0.6 ? half : next);
      if (out[out.length - 1] === half) break;
    }
    if (out[out.length - 1] !== half) out.push(half);
    return out;
  };
  const xs = lines();
  const zs = lines();
  const midX = Math.floor(xs.length / 2);
  const midZ = Math.floor(zs.length / 2);

  const roads: MapData["roads"] = [];
  const buildings: MapData["buildings"] = [];
  const areas: MapData["areas"] = [];
  const spots: MapData["spots"] = [];
  const zones: MapData["zones"] = [];
  const routes: NonNullable<MapData["routes"]> = [];

  const streetNames = ["Harbor St", "Mill Rd", "Foundry Ave", "Canal St", "Station Rd", "Dockside", "Granary Ln", "Union Ave", "Freight Rd", "King St", "Market St", "Bridge Rd"];
  // улицы режем на отрезки между перекрёстками — трафик поворачивает на стыках
  const gapsX = new Set<string>();
  const gapsZ = new Set<string>();
  for (let i = 0; i < xs.length; i++) {
    const primary = i === midX;
    const edge = i === 0 || i === xs.length - 1;
    const name = primary ? "Main Ave" : pick(streetNames);
    for (let j = 0; j < zs.length - 1; j++) {
      if (!primary && !edge && rnd() < 0.14) { gapsX.add(`${i},${j}`); continue; }
      roads.push({ pts: [[xs[i], zs[j]], [xs[i], zs[j + 1]]], width: primary ? 16 : 11, kind: primary ? "primary" : "secondary", name });
    }
  }
  for (let j = 0; j < zs.length; j++) {
    const primary = j === midZ;
    const edge = j === 0 || j === zs.length - 1;
    const name = primary ? "Harbor Blvd" : pick(streetNames);
    for (let i = 0; i < xs.length - 1; i++) {
      if (!primary && !edge && rnd() < 0.14) { gapsZ.add(`${i},${j}`); continue; }
      roads.push({ pts: [[xs[i], zs[j]], [xs[i + 1], zs[j]]], width: primary ? 16 : 11, kind: primary ? "primary" : "secondary", name });
    }
  }

  // ---------- кварталы ----------
  const cells: Cell[] = [];
  for (let i = 0; i < xs.length - 1; i++)
    for (let j = 0; j < zs.length - 1; j++) {
      const m = 13;
      const x0 = xs[i] + m, x1 = xs[i + 1] - m, z0 = zs[j] + m, z1 = zs[j + 1] - m;
      const edge = i === 0 || j === 0 || i === xs.length - 2 || j === zs.length - 2;
      const corner = (i === 0 || i === xs.length - 2) && (j === 0 || j === zs.length - 2);
      cells.push({ ix: i, iz: j, x0, x1, z0, z1, cx: (x0 + x1) / 2, cz: (z0 + z1) / 2, w: x1 - x0, d: z1 - z0, edge, corner });
    }
  const used = new Set<Cell>();
  const take = (pred: (c: Cell) => boolean, score: (c: Cell) => number): Cell => {
    const free = cells.filter((c) => !used.has(c));
    const ok = free.filter(pred);
    const pool = ok.length ? ok : free;
    pool.sort((a, b) => score(b) - score(a));
    const c = pool[Math.min(pool.length - 1, Math.floor(rnd() * Math.min(2, pool.length)))];
    used.add(c);
    return c;
  };
  const rect = (x0: number, z0: number, x1: number, z1: number): [number, number][] => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
  const area = (c: Cell, kind: AreaKind, inset = 0) => areas.push({ kind, pts: rect(c.x0 + inset, c.z0 + inset, c.x1 - inset, c.z1 - inset) });

  // 1) Дрифт-пятак: самый крупный квартал ближе к центру
  const pad = take(() => true, (c) => Math.min(c.w, c.d) - Math.hypot(c.cx, c.cz) * 0.25);
  area(pad, "parking");
  zones.push({ x: pad.cx, z: pad.cz, r: Math.min(pad.w, pad.d) / 2, mul: 2, name: "Дрифт-пятак ×2" });
  const cr = Math.min(pad.w, pad.d) * 0.28;
  const clips = [
    { x: pad.cx - cr, z: pad.cz - cr }, { x: pad.cx + cr, z: pad.cz - cr },
    { x: pad.cx + cr, z: pad.cz + cr }, { x: pad.cx - cr, z: pad.cz + cr },
  ];
  const spawn = { x: pad.x0 + 20, z: pad.cz, yaw: Math.PI / 2 };

  // 2) Серпантин в угловом квартале
  const hillsN = theme === "hills" ? 2 : 1;
  for (let n = 0; n < hillsN; n++) {
    const hc = take((c) => c.corner || c.edge, (c) => (c.corner ? 100 : 0) + Math.min(c.w, c.d));
    area(hc, "grass");
    const pts: [number, number][] = [];
    const amp = hc.w * 0.36;
    const turns = 2 + Math.floor(rnd() * 3);
    const phase = rnd() * Math.PI;
    for (let k = 0; k <= 48; k++) {
      const t = k / 48;
      pts.push([hc.cx + Math.sin(t * Math.PI * turns + phase) * amp * (0.7 + 0.3 * Math.sin(t * 7)), hc.z0 - 13 + t * (hc.d + 26)]);
    }
    roads.push({ pts, width: 8.5, kind: "residential", name: n === 0 ? "Серпантин" : "Serpentine Drive" });
    zones.push({ x: hc.cx, z: hc.cz, r: Math.max(hc.w, hc.d) * 0.6, mul: 1.5, name: n === 0 ? "Серпантин ×1.5" : "Каньон ×1.5" });
    if (n === 0) routes.push({ id: "serpentine", name: "Серпантин", pts });
  }

  // 3) Молл с парковкой
  const mall = take((c) => !c.edge, (c) => c.w * c.d);
  area(mall, "parking");
  buildings.push({ h: 12 + rnd() * 6, kind: "retail", pts: rect(mall.x0 + 8, mall.z0 + 4, mall.x1 - 8, mall.z0 + Math.min(34, mall.d * 0.3)) });
  spots.push({ x: mall.cx, z: mall.cz + mall.d * 0.15, kind: "parking", name: "Парковка молла", locId: "mall" });

  // 4) Задворки: переулки и плотная застройка
  const alley = take(() => true, (c) => -Math.abs(c.w - 170));
  const lanes = Math.max(3, Math.floor(alley.w / 30));
  for (let k = 0; k <= lanes; k++) {
    const x = alley.x0 + (k / lanes) * alley.w;
    roads.push({ pts: [[x, alley.z0 - 13], [x, alley.z1 + 13]], width: 5, kind: "service", name: "Alley" });
    if (k < lanes) {
      const bw = alley.w / lanes;
      for (let r = 0; r < Math.floor(alley.d / 44); r++)
        buildings.push({ h: 8 + rnd() * 10, kind: "house", pts: rect(x + 5, alley.z0 + 6 + r * 44, x + bw - 5, alley.z0 + 38 + r * 44) });
    }
  }
  spots.push({ x: alley.x0 + (Math.floor(lanes / 2) / lanes) * alley.w, z: alley.cz, kind: "alley", name: "Задворки", locId: "alley" });

  // 5) Мёртвый молл
  const dead = take((c) => c.edge, (c) => c.w * c.d * 0.001 + rnd());
  area(dead, "parking", 6);
  buildings.push({ h: 5, kind: "ruin", pts: rect(dead.x0 + 10, dead.z0 + 4, dead.x0 + dead.w * 0.45, dead.z0 + 16) });
  spots.push({ x: dead.cx, z: dead.cz, kind: "abandoned", name: "Мёртвый молл", locId: "deadlot" });

  // 6) Боксы-хранилища
  const st = take(() => true, () => rnd());
  area(st, "garages");
  const rows = Math.max(2, Math.floor(st.d / 30));
  for (let r = 0; r < rows; r++) {
    const z0 = st.z0 + 10 + r * 30;
    if (z0 + 8 > st.z1 - 4) break;
    buildings.push({ h: 3, kind: "garages", pts: rect(st.x0 + 8, z0, st.x1 - 8, z0 + 8) });
  }
  spots.push({ x: st.cx, z: st.z0 + 24, kind: "coop", name: "Боксы-хранилища", locId: "coop" });

  // 7) Сарай на окраине
  const barnC = take((c) => c.edge, () => rnd());
  area(barnC, "grass");
  const bx = barnC.x0 + range(20, barnC.w - 40);
  const bz = barnC.z0 + range(20, barnC.d - 40);
  buildings.push({ h: 7, kind: "ruin", pts: rect(bx, bz, bx + 18, bz + 12) });
  roads.push({ pts: [[bx + 9, bz + 12], [bx + 9, barnC.z1 + 13]], width: 4, kind: "track", name: "Farm track" });
  spots.push({ x: bx + 9, z: bz + 22, kind: "private", name: "Сарай на ферме", locId: "private" });

  // 8) Остальные кварталы по теме
  const weights: Record<MapTheme, [string, number][]> = {
    port: [["industrial", 5], ["plaza", 1], ["grass", 1], ["houses", 1]],
    industrial: [["industrial", 6], ["plaza", 2], ["grass", 1]],
    suburb: [["houses", 5], ["grass", 2], ["industrial", 1], ["plaza", 1]],
    hills: [["grass", 4], ["houses", 2], ["industrial", 1]],
  };
  const wsum = weights[theme].reduce((s, [, w]) => s + w, 0);
  for (const c of cells) {
    if (used.has(c)) continue;
    let r = rnd() * wsum;
    let kind = weights[theme][0][0];
    for (const [k, w] of weights[theme]) { if ((r -= w) <= 0) { kind = k; break; } }
    if (kind === "industrial") {
      area(c, "industrial");
      const n = 2 + Math.floor(rnd() * 3);
      for (let k = 0; k < n; k++) {
        const w = Math.min(c.w - 10, 30 + rnd() * 50);
        const d = Math.min(c.d - 10, 20 + rnd() * 40);
        const x = c.x0 + 5 + rnd() * (c.w - w - 10);
        const z = c.z0 + 5 + rnd() * (c.d - d - 10);
        buildings.push({ h: 6 + rnd() * 18, kind: "industrial", pts: rect(x, z, x + w, z + d) });
      }
    } else if (kind === "houses") {
      area(c, "grass");
      const nx = Math.max(1, Math.floor(c.w / 34));
      const nz = Math.max(1, Math.floor(c.d / 34));
      for (let a = 0; a < nx; a++)
        for (let b = 0; b < nz; b++) {
          if (rnd() < 0.2) continue;
          const x = c.x0 + 6 + a * 34;
          const z = c.z0 + 6 + b * 34;
          buildings.push({ h: 6 + rnd() * 5, kind: "house", pts: rect(x, z, x + 20, z + 16) });
        }
    } else if (kind === "plaza") area(c, "plaza");
    else area(c, "grass");
  }

  // ---------- вода и границы ----------
  const side = theme === "port" ? Math.floor(rnd() * 4) : -1;
  const W = half + 30;
  const barrierPts: [number, number][] = [[-W, -W], [W, -W], [W, W], [-W, W], [-W, -W]];
  if (side === 0) areas.push({ kind: "water", pts: rect(-W - 40, W + 5, W + 40, W + 60) });
  if (side === 1) areas.push({ kind: "water", pts: rect(-W - 40, -W - 60, W + 40, -W - 5) });
  if (side === 2) areas.push({ kind: "water", pts: rect(W + 5, -W - 40, W + 60, W + 40) });
  if (side === 3) areas.push({ kind: "water", pts: rect(-W - 60, -W - 40, -W - 5, W + 40) });

  // кольцо для тайм-атаки: периметр центральных кварталов (по улицам без разрывов)
  const i0 = Math.max(0, midX - 1), i1 = Math.min(xs.length - 1, midX + 1);
  const j0 = Math.max(0, midZ - 1), j1 = Math.min(zs.length - 1, midZ + 1);
  routes.push({ id: "loop", name: "Кольцо района", pts: [[xs[i0], zs[j0]], [xs[i1], zs[j0]], [xs[i1], zs[j1]], [xs[i0], zs[j1]], [xs[i0], zs[j0]]] });
  // на кольце разрывов быть не должно — достраиваем недостающие отрезки
  const ensure = (a: [number, number], b: [number, number]) => {
    const has = roads.some((r) => r.pts.length === 2 && ((r.pts[0][0] === a[0] && r.pts[0][1] === a[1] && r.pts[1][0] === b[0] && r.pts[1][1] === b[1]) || (r.pts[1][0] === a[0] && r.pts[1][1] === a[1] && r.pts[0][0] === b[0] && r.pts[0][1] === b[1])));
    if (!has) roads.push({ pts: [a, b], width: 11, kind: "secondary" as RoadKind, name: "Ring Rd" });
  };
  const loop = routes[routes.length - 1].pts;
  for (let k = 0; k < loop.length - 1; k++) {
    const [a, b] = [loop[k], loop[k + 1]];
    const ax = a[0] === b[0];
    const list = ax ? zs : xs;
    const from = list.indexOf(ax ? Math.min(a[1], b[1]) : Math.min(a[0], b[0]));
    const to = list.indexOf(ax ? Math.max(a[1], b[1]) : Math.max(a[0], b[0]));
    for (let s = from; s < to; s++) ensure(ax ? [a[0], list[s]] : [list[s], a[1]], ax ? [a[0], list[s + 1]] : [list[s + 1], a[1]]);
  }

  const name = `${pick(NAME_A)}${pick(NAME_B)} ${pick(NAME_C[theme])}`;
  return {
    id: `gen-${theme}-${seedCode(seed)}`,
    name: `${name} · #${seedCode(seed)}`,
    attribution: `Случайная карта, сид #${seedCode(seed)} (${THEMES.find((t) => t.id === theme)!.name}).`,
    size: S + 80,
    spawn,
    roads, buildings, areas,
    barriers: [{ pts: barrierPts }],
    spots, zones, clips, routes,
    seed, theme,
  };
}

/**
 * Точка внутри многоугольника (чётность пересечений луча). Честно для вогнутых OSM-зданий
 * (стадион-кольцо: точка внутри bbox, но не в самом здании — BUG-11).
 */
export function pointInPolygon(x: number, z: number, pts: [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, zi] = pts[i];
    const [xj, zj] = pts[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

/** Проверка честности сгенерированной карты (используется в тестах и перед рейтинговыми матчами). */
export function validateMap(m: MapData): string[] {
  const errs: string[] = [];
  for (const b of m.buildings) {
    if (pointInPolygon(m.spawn.x, m.spawn.z, b.pts)) errs.push("спавн внутри здания");
    for (const s of m.spots) if (pointInPolygon(s.x, s.z, b.pts)) errs.push(`точка «${s.name}» внутри здания`);
  }
  for (const id of ["mall", "alley", "deadlot", "coop", "private"]) if (!m.spots.some((s) => s.locId === id)) errs.push(`нет точки ${id}`);
  if (!m.zones.some((z) => z.mul >= 2)) errs.push("нет дрифт-пятака");
  if (!m.routes?.some((r) => r.id === "loop")) errs.push("нет кольца для тайм-атаки");
  const lim = m.size / 2;
  for (const r of m.roads) for (const p of r.pts) if (Math.abs(p[0]) > lim || Math.abs(p[1]) > lim) { errs.push("дорога за границей карты"); break; }
  return errs;
}
