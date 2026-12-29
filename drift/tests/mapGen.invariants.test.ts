/// <reference types="node" />
import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { THEMES, generateMap, parseSeed, periodSeed, seedCode, validateMap } from "../src/data/mapGen";
import { fallbackMap } from "../src/data/fallbackMap";
import type { MapData } from "../src/data/mapTypes";

/** Инварианты генератора карт: то, что ломает езду, рейтинговые матчи и обмен кодом сида. */

const N = 120;
const maps: MapData[] = Array.from({ length: N }, (_, i) => generateMap(i * 104729 + 7, THEMES[i % THEMES.length].id));
const bbox = (pts: [number, number][]) => {
  const xs = pts.map((p) => p[0]);
  const zs = pts.map((p) => p[1]);
  return { x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs) };
};
/** Расстояние от точки до отрезка. */
const segDist = (x: number, z: number, a: [number, number], b: [number, number]) => {
  const dx = b[0] - a[0];
  const dz = b[1] - a[1];
  const l2 = dx * dx + dz * dz || 1;
  const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / l2));
  return Math.hypot(x - (a[0] + dx * t), z - (a[1] + dz * t));
};
const distToRoad = (m: MapData, x: number, z: number) => {
  let best = Infinity;
  for (const r of m.roads) for (let i = 0; i < r.pts.length - 1; i++) best = Math.min(best, segDist(x, z, r.pts[i], r.pts[i + 1]) - r.width / 2);
  return best;
};
/**
 * Пересекает ли отрезок дороги (с полушириной) прямоугольник здания, ужатый на tol.
 * Тупиковые концы дороги (`skipStart`/`skipEnd`, первые/последние halfW+1 м) не считаем: подъезд к воротам
 * сарая законно упирается в стену.
 */
const roadHitsRect = (a: [number, number], b: [number, number], halfW: number, r: ReturnType<typeof bbox>, tol: number, skipStart: boolean, skipEnd: boolean) => {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const steps = Math.max(2, Math.ceil(len));
  for (let k = 0; k <= steps; k++) {
    const along = (len * k) / steps;
    if ((skipStart && along < halfW + 1) || (skipEnd && len - along < halfW + 1)) continue;
    const x = a[0] + ((b[0] - a[0]) * k) / steps;
    const z = a[1] + ((b[1] - a[1]) * k) / steps;
    const dx = Math.max(r.x0 + tol - x, 0, x - (r.x1 - tol));
    const dz = Math.max(r.z0 + tol - z, 0, z - (r.z1 - tol));
    if (Math.hypot(dx, dz) < halfW) return true;
  }
  return false;
};

describe("генератор карт: геометрия", () => {
  it(`${N} карт × 4 темы: все числа конечны, у дорог ≥ 2 точек и ширина > 0, у зданий площадь и высота > 0`, () => {
    for (const m of maps) {
      expect(m.roads.length, m.id).toBeGreaterThan(10);
      for (const r of m.roads) {
        expect(r.pts.length).toBeGreaterThanOrEqual(2);
        expect(r.width).toBeGreaterThan(0);
        for (const p of r.pts) expect(Number.isFinite(p[0]) && Number.isFinite(p[1])).toBe(true);
      }
      for (const b of m.buildings) {
        const r = bbox(b.pts);
        expect(r.x1 - r.x0, m.id).toBeGreaterThan(1);
        expect(r.z1 - r.z0, m.id).toBeGreaterThan(1);
        expect(b.h).toBeGreaterThan(0);
      }
    }
  });

  it("validateMap: ни одной ошибки на всех картах (и на классической)", () => {
    for (const m of [fallbackMap(), ...maps]) expect(validateMap(m), m.id).toEqual([]);
  });

  it("спавн: внутри барьера, не ближе 3 м к стене здания, на ровном месте (не в воде)", () => {
    for (const m of maps) {
      const bar = bbox(m.barriers[0].pts);
      expect(m.spawn.x > bar.x0 && m.spawn.x < bar.x1 && m.spawn.z > bar.z0 && m.spawn.z < bar.z1, m.id).toBe(true);
      for (const b of m.buildings) {
        const r = bbox(b.pts);
        const dx = Math.max(r.x0 - m.spawn.x, 0, m.spawn.x - r.x1);
        const dz = Math.max(r.z0 - m.spawn.z, 0, m.spawn.z - r.z1);
        expect(Math.hypot(dx, dz), `${m.id}: спавн у здания`).toBeGreaterThan(3);
      }
      for (const a of m.areas.filter((x) => x.kind === "water")) {
        const r = bbox(a.pts);
        expect(m.spawn.x > r.x0 && m.spawn.x < r.x1 && m.spawn.z > r.z0 && m.spawn.z < r.z1, `${m.id}: спавн в воде`).toBe(false);
      }
    }
  });

  it("здания не перегораживают дороги (дорожное полотно не заходит в здание глубже 0.5 м)", () => {
    const bad: string[] = [];
    for (const m of maps.slice(0, 40))
      for (const b of m.buildings) {
        const r = bbox(b.pts);
        for (const road of m.roads)
          for (let i = 0; i < road.pts.length - 1; i++) {
            const [a, c] = [road.pts[i], road.pts[i + 1]];
            const hw = road.width / 2;
            // быстрый отсев по bbox отрезка
            if (Math.max(a[0], c[0]) + hw < r.x0 || Math.min(a[0], c[0]) - hw > r.x1 || Math.max(a[1], c[1]) + hw < r.z0 || Math.min(a[1], c[1]) - hw > r.z1) continue;
            if (roadHitsRect(road.pts[i], road.pts[i + 1], road.width / 2, r, 0.5, i === 0, i === road.pts.length - 2)) bad.push(`${m.id}: ${road.name ?? road.kind} × ${b.kind}`);
          }
      }
    expect(bad.slice(0, 10)).toEqual([]);
  });

  it("каждая точка вылазки доезжаема: от неё есть прямой проезд до дороги, не упирающийся в здание", () => {
    // ездить можно и вне асфальта (парковки, газоны) — стены есть только у зданий и барьера
    const reachable = (m: MapData, x: number, z: number) => {
      const rects = m.buildings.map((b) => bbox(b.pts));
      for (let d = 0; d < 16; d++) {
        const a = (d / 16) * Math.PI * 2;
        for (let t = 0; t < 400; t += 1) {
          const px = x + Math.cos(a) * t;
          const pz = z + Math.sin(a) * t;
          if (rects.some((r) => px > r.x0 - 1.5 && px < r.x1 + 1.5 && pz > r.z0 - 1.5 && pz < r.z1 + 1.5)) break;
          if (distToRoad(m, px, pz) <= 0) return true;
        }
      }
      return false;
    };
    for (const m of maps.slice(0, 40))
      for (const s of m.spots) {
        expect(Math.abs(s.x) < m.size / 2 && Math.abs(s.z) < m.size / 2, `${m.id}: ${s.name}`).toBe(true);
        expect(reachable(m, s.x, s.z), `${m.id}: ${s.name}`).toBe(true);
      }
  });

  it("кольцо тайм-атаки замкнуто и каждый его отрезок лежит на дороге", () => {
    for (const m of maps) {
      const loop = m.routes!.find((r) => r.id === "loop")!;
      expect(loop.pts[0]).toEqual(loop.pts[loop.pts.length - 1]);
      for (let i = 0; i < loop.pts.length - 1; i++) {
        const [a, b] = [loop.pts[i], loop.pts[i + 1]];
        for (let k = 0; k <= 20; k++) {
          const x = a[0] + ((b[0] - a[0]) * k) / 20;
          const z = a[1] + ((b[1] - a[1]) * k) / 20;
          expect(distToRoad(m, x, z), `${m.id}: кольцо, отрезок ${i}`).toBeLessThanOrEqual(0);
        }
      }
    }
  });

  it("дрифт-пятак ×2 внутри карты, клипы — внутри пятака", () => {
    for (const m of maps) {
      const pad = m.zones.find((z) => z.mul >= 2)!;
      expect(Math.abs(pad.x) + pad.r).toBeLessThan(m.size / 2 + 1);
      for (const c of m.clips) expect(Math.hypot(c.x - pad.x, c.z - pad.z)).toBeLessThan(pad.r);
    }
  });

  it("тема-оверрайд даёт карту этой темы, id и имя содержат код сида", () => {
    for (const t of THEMES) {
      const m = generateMap(555, t.id);
      expect(m.theme).toBe(t.id);
      expect(m.id).toContain(seedCode(555));
      expect(m.name).toContain(seedCode(555));
    }
  });

  it("генерация быстрая: 50 карт < 1 с (генерим перед каждым матчем)", () => {
    const t0 = performance.now();
    for (let i = 0; i < 50; i++) generateMap(i * 31);
    expect(performance.now() - t0).toBeLessThan(1000);
  });
});

describe("коды сидов", () => {
  it("seedCode — всегда 6 символов [0-9A-Z]; parseSeed — всегда в [0, 36^6)", () => {
    for (const s of [0, 1, 35, 36, 1e6, 2176782335, 123456789]) expect(seedCode(s)).toMatch(/^[0-9A-Z]{6}$/);
    for (const str of ["", " ", "hello world", "привет", "ABCDEFG", "abc", "😀", "zzzzzz"]) {
      const v = parseSeed(str);
      expect(Number.isInteger(v)).toBe(true);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(36 ** 6);
    }
  });

  it("любая строка → сид → код → тот же сид (обмен кодом сохраняет карту)", () => {
    for (const str of ["hello", "Long Beach!", "привет", "x", "  ab12  ", "ZZZZZZ", "1234567"]) {
      const s = parseSeed(str);
      expect(parseSeed(seedCode(s)), str).toBe(s);
    }
  });

  it("код нечувствителен к регистру и пробелам", () => {
    expect(parseSeed(" ab12cd ")).toBe(parseSeed("AB12CD"));
  });

  it("сид дня/недели: одинаковый для всего UTC-дня, меняется на следующий день; неделя с понедельника", () => {
    const d = (iso: string) => new Date(iso);
    expect(periodSeed("day", d("2026-12-20T00:00:00Z"))).toBe(periodSeed("day", d("2026-12-20T23:59:59Z")));
    expect(periodSeed("day", d("2026-12-20T23:59:59Z"))).not.toBe(periodSeed("day", d("2026-12-21T00:00:00Z")));
    // 2026-12-21 — понедельник
    expect(periodSeed("week", d("2026-12-21T00:00:00Z"))).toBe(periodSeed("week", d("2026-12-27T23:59:59Z")));
    expect(periodSeed("week", d("2026-12-20T23:59:59Z"))).not.toBe(periodSeed("week", d("2026-12-21T00:00:00Z")));
  });
});

function pointInPoly(x: number, z: number, pts: [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, zi] = pts[i];
    const [xj, zj] = pts[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

describe("запечённые карты (public/maps, public/tracks)", () => {
  const dir = fileURLToPath(new URL("../public/", import.meta.url));
  const files = ["maps/city.json", ...readdirSync(dir + "tracks").filter((f) => f.endsWith(".json")).map((f) => `tracks/${f}`)];
  // BUG-11 (low): validateMap() проверяет «спавн/точка внутри здания» по bbox, а не по полигону.
  // Для запечённой Варшавы спавн стоит внутри кольца стадиона (bbox здания), но не в самом здании —
  // validateMap вернёт «спавн внутри здания». Сейчас validateMap в рантайме не вызывается, но docs обещают
  // гонять его «перед рейтинговыми матчами» — тогда легальная карта будет отвергнута.
  it("validateMap не даёт ложного «спавн внутри здания» для вогнутых зданий — BUG-11", () => {
    const m = JSON.parse(readFileSync(dir + "tracks/warsaw.json", "utf8")) as MapData;
    expect(validateMap(m).filter((e) => e.includes("спавн"))).toEqual([]);
    // и при этом настоящее попадание в здание ловится
    const conc: MapData = { ...m, spawn: { x: 5, z: 5, yaw: 0 }, buildings: [{ pts: [[0, 0], [10, 0], [10, 10], [0, 10]], h: 5 }] };
    expect(validateMap(conc).filter((e) => e.includes("спавн"))).toEqual(["спавн внутри здания"]);
  });

  for (const f of files) {
    it(`${f}: валидный JSON, числа конечны, спавн в границах и не в здании, есть атрибуция OSM`, () => {
      const m = JSON.parse(readFileSync(dir + f, "utf8")) as MapData;
      expect(m.roads.length).toBeGreaterThan(0);
      for (const r of m.roads) for (const p of r.pts) expect(Number.isFinite(p[0]) && Number.isFinite(p[1])).toBe(true);
      expect(Math.abs(m.spawn.x)).toBeLessThan(m.size / 2);
      expect(Math.abs(m.spawn.z)).toBeLessThan(m.size / 2);
      // validateMap() проверяет попадание по bbox — для вогнутых OSM-зданий (стадион-кольцо в warsaw.json)
      // это ложное срабатывание, поэтому здесь честный point-in-polygon (см. BUG-11 в docs/QA.md)
      for (const b of m.buildings) expect(pointInPoly(m.spawn.x, m.spawn.z, b.pts), `${f}: спавн внутри здания`).toBe(false);
      expect(m.attribution).toMatch(/OpenStreetMap/);
    });
  }
});
