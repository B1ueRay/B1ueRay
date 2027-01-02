/// <reference types="node" />
import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { CULTURES, SPAWN_CLEAR, Traffic, type DrivingCulture, type TrafficCar } from "../src/core/traffic";
import { fallbackMap } from "../src/data/fallbackMap";
import { generateMap, THEMES } from "../src/data/mapGen";
import { mulberry32 } from "../src/core/game";
import type { MapData } from "../src/data/mapTypes";

const PUBLIC = fileURLToPath(new URL("../public/", import.meta.url));
const loadJson = (rel: string) => JSON.parse(readFileSync(PUBLIC + rel, "utf8")) as MapData;

/** Все карты, по которым может ехать трафик: классика, реальный город, IRL-трассы, сгенерированные. */
function allMaps(): MapData[] {
  const maps: MapData[] = [fallbackMap(), loadJson("maps/city.json")];
  for (const f of readdirSync(PUBLIC + "tracks").filter((x) => x.endsWith(".json"))) maps.push(loadJson(`tracks/${f}`));
  for (let i = 0; i < 24; i++) maps.push(generateMap(i * 7919 + 13, THEMES[i % THEMES.length].id));
  return maps;
}

/** Расстояние от точки до ближайшей дороги (до осевой). */
function distToRoads(m: MapData, x: number, z: number): number {
  let best = Infinity;
  for (const r of m.roads)
    for (let i = 0; i < r.pts.length - 1; i++) {
      const [ax, az] = r.pts[i];
      const [bx, bz] = r.pts[i + 1];
      const dx = bx - ax;
      const dz = bz - az;
      const l2 = dx * dx + dz * dz || 1;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2));
      best = Math.min(best, Math.hypot(x - (ax + dx * t), z - (az + dz * t)));
    }
  return best;
}

const CAR_CLEARANCE = 8; // м: длина машины ~4.5 м + радиус столкновения в Session (~2 м)

describe("трафик: спавн не на игроке", () => {
  const maps = allMaps();

  it("стартовый трафик (22 машины × 200 сидов × все карты) не появляется в машине игрока на спавне", () => {
    const bad: string[] = [];
    for (const m of maps)
      for (let seed = 1; seed <= 200; seed++) {
        const t = new Traffic(m, CULTURES[seed % CULTURES.length], 22, mulberry32(seed));
        for (const c of t.cars) {
          const d = Math.hypot(c.x - m.spawn.x, c.z - m.spawn.z);
          if (d < CAR_CLEARANCE) bad.push(`${m.id} seed ${seed}: машина ${c.id} в ${d.toFixed(1)} м от спавна`);
        }
      }
    expect(bad.slice(0, 10)).toEqual([]);
  });

  // BUG-09 (low): конструктор Traffic вызывает spawn() без `avoid`, т.е. стартовые машины не обходят игрока.
  // На нынешних картах спавн стоит на парковке, и это не стреляет (минимум ~10 м на city.json), но
  // bake-osm.mjs для трасс ставит спавн прямо на дорогу (routeRoad / raceway) — включи трафик на такой
  // карте, и машина появится внутри игрока. Фикс: в конструкторе передавать map.spawn как avoid (≥ 30 м).
  it("гарантия: даже если спавн стоит прямо на дороге, трафик не появляется ближе 8 м — BUG-09", () => {
    const m: MapData = { ...fallbackMap(), spawn: { x: 0, z: 0, yaw: 0 }, roads: [{ pts: [[0, -60], [0, 60]], width: 11, kind: "secondary" }] };
    for (let seed = 1; seed <= 100; seed++) {
      const t = new Traffic(m, CULTURES[1], 6, mulberry32(seed));
      for (const c of t.cars) expect(Math.hypot(c.x, c.z)).toBeGreaterThan(CAR_CLEARANCE);
    }
  });

  it("стартовый трафик держится ~25 м от точки спавна игрока (SPAWN_CLEAR), если дорога позволяет — BUG-09", () => {
    const m: MapData = { ...fallbackMap(), spawn: { x: 0, z: 0, yaw: 0 }, roads: [{ pts: [[0, -120], [0, 120]], width: 11, kind: "secondary" }] };
    for (let seed = 1; seed <= 100; seed++) {
      const t = new Traffic(m, CULTURES[seed % CULTURES.length], 8, mulberry32(seed));
      for (const c of t.cars) expect(Math.hypot(c.x, c.z)).toBeGreaterThan(SPAWN_CLEAR);
    }
  });

  it("перенос дальних машин к игроку: новая позиция всегда ≥ 90 м от игрока", () => {
    const bad: string[] = [];
    for (const m of maps.slice(0, 8)) {
      const t = new Traffic(m, CULTURES[3], 22, mulberry32(m.id.length));
      const prev = t.cars.map((c) => ({ x: c.x, z: c.z }));
      // игрок катается по большому кругу вокруг центра — машины то и дело оказываются дальше 400 м
      const R = Math.min(600, m.size / 2.2);
      let teleports = 0;
      for (let i = 0; i < 60 * 120; i++) {
        const a = i / (60 * 20);
        const player = { x: Math.cos(a) * R, z: Math.sin(a) * R, vx: -Math.sin(a) * 25, vz: Math.cos(a) * 25 };
        t.update(1 / 60, player, () => undefined);
        t.cars.forEach((c, k) => {
          if (Math.hypot(c.x - prev[k].x, c.z - prev[k].z) > 60) {
            teleports++;
            const d = Math.hypot(c.x - player.x, c.z - player.z);
            if (d < 90) bad.push(`${m.id}: машина ${c.id} перенесена в ${d.toFixed(1)} м от игрока`);
          }
          prev[k] = { x: c.x, z: c.z };
        });
      }
      expect(teleports, m.id).toBeGreaterThan(0);
    }
    expect(bad.slice(0, 10)).toEqual([]);
  });
});

describe("трафик: поведение", () => {
  it("2 минуты движения: координаты конечны, машины остаются на дорогах (в пределах полосы)", () => {
    for (const m of [fallbackMap(), loadJson("maps/city.json"), generateMap(4242, "port")]) {
      const t = new Traffic(m, CULTURES[4], 22, mulberry32(3));
      for (let i = 0; i < 60 * 120; i++) t.update(1 / 60, { x: m.spawn.x, z: m.spawn.z, vx: 0, vz: 0 }, () => undefined);
      for (const c of t.cars) {
        for (const v of [c.x, c.z, c.yaw, c.speed, c.t]) expect(Number.isFinite(v)).toBe(true);
        expect(c.speed).toBeGreaterThanOrEqual(0);
        expect(distToRoads(m, c.x, c.z), `${m.id} машина ${c.id}`).toBeLessThan(9);
      }
    }
  });

  it("детерминизм: один сид ГСЧ → одинаковый поток", () => {
    const run = () => {
      const m = generateMap(99);
      const t = new Traffic(m, CULTURES[2], 14, mulberry32(77));
      for (let i = 0; i < 1200; i++) t.update(1 / 60, { x: m.spawn.x + i * 0.2, z: m.spawn.z, vx: 12, vz: 0 }, () => undefined);
      return JSON.stringify(t.cars);
    };
    expect(run()).toBe(run());
  });

  it("сторона движения: правостороннее — справа от осевой по ходу, левостороннее (JP/UK) — слева", () => {
    const m: MapData = { ...fallbackMap(), roads: [{ pts: [[0, -400], [0, 400]], width: 16, kind: "primary" }] };
    for (const cu of CULTURES) {
      const t = new Traffic(m, cu, 20, mulberry32(5));
      for (const c of t.cars) {
        // «право» по ходу — тот же вектор, что в Traffic.place(): (−fz, fx); осевая дороги — x = 0
        const fx = Math.sin(c.yaw);
        const fz = Math.cos(c.yaw);
        const rightX = -fz;
        const rightZ = fx;
        const side = c.x * rightX + 0 * rightZ;
        if (cu.side === "right") expect(side, cu.id).toBeGreaterThan(0);
        else expect(side, cu.id).toBeLessThan(0);
      }
    }
  });

  const RAMMING = new Set(["it", "east"]);
  for (const cu of CULTURES) {
    // BUG-06 (medium): в культурах с высокой агрессией (it, east) трафик въезжает в СТОЯЩУЮ машину игрока
    // на полной скорости. traffic.ts update(): safe = speed·gap·(1 + (1 − aggression)) ≈ 20 м при 19 м/с,
    // а с замедлением 7 м/с² нужно ~26 м → тормозить начинают слишком поздно, и по факту машина проходит
    // сквозь игрока (gap 0.03 м) → «ДТП! Штраф и повреждения» и сгоревшая связка, хотя игрок стоял.
    // Фикс: тормозной путь v²/(2·7) + 5 м как нижняя граница safe для игрока (агрессия — про дистанцию в потоке, а не про таран).
    it(`${cu.id}: машина трафика останавливается перед стоящим в полосе игроком${RAMMING.has(cu.id) ? " — BUG-06" : ""}`, () => {
      expect(stopsBeforePlayer(cu)).toBeGreaterThan(2.5);
    });
  }

  it("после ДТП машина трафика встаёт и стоит ~6 с", () => {
    const m = fallbackMap();
    const t = new Traffic(m, CULTURES[1], 1, mulberry32(8));
    const c = t.cars[0];
    t.hit(c, 5, 0);
    // игрок стоит в 50 м сбоку: не в полосе (не мешает) и не дальше 400 м (машину не перенесут)
    const aside = () => ({ x: c.x + 50, z: c.z, vx: 0, vz: 0 });
    let i = 0;
    for (; i < 60 * 3; i++) t.update(1 / 60, aside(), () => undefined);
    expect(c.speed).toBe(0);
    for (; i < 60 * 8; i++) t.update(1 / 60, aside(), () => undefined);
    expect(c.stunned).toBeLessThanOrEqual(0);
    expect(c.speed).toBeGreaterThan(0);
  });

  // BUG-10 (low): карта без «обычных» дорог (только kind:"track" — запечённый автодром) роняет конструктор:
  // roads.filter(...) пустой → this.roads[0] undefined → TypeError в place(). Сейчас трафик на трассах выключен,
  // но любой режим с трафиком на такой карте упадёт. Фикс: при пустом списке дорог не создавать машин.
  it("карта без дорог для трафика не роняет конструктор — BUG-10", () => {
    const m: MapData = { ...fallbackMap(), roads: [{ pts: [[0, 0], [100, 0]], width: 12, kind: "track" }] };
    expect(() => new Traffic(m, CULTURES[0], 5, mulberry32(1))).not.toThrow();
    const t = new Traffic(m, CULTURES[0], 5, mulberry32(1));
    expect(t.cars.length).toBe(0);
    expect(() => t.update(1 / 60, { x: 0, z: 0, vx: 0, vz: 0 }, () => undefined)).not.toThrow();
  });
});

/** Ставит одну машину трафика на прямой и игрока в её полосе в 100 м впереди; возвращает минимальный зазор. */
function stopsBeforePlayer(cu: DrivingCulture): number {
  const m: MapData = { ...fallbackMap(), roads: [{ pts: [[0, -400], [0, 400]], width: 16, kind: "primary" }] };
  const t = new Traffic(m, cu, 1, mulberry32(1));
  const c = t.cars[0];
  Object.assign(c, { road: 0, seg: 0, dir: 1, t: 0.1, speed: 16.7 * cu.speedFactor, target: 16.7 * cu.speedFactor, pushX: 0, pushZ: 0 });
  (t as unknown as { place(c: TrafficCar): void }).place(c); // пересчитать позицию на новой полосе
  const player = { x: c.x, z: c.z + 100, vx: 0, vz: 0 };
  let gap = Infinity;
  for (let i = 0; i < 60 * 15; i++) {
    t.update(1 / 60, player, () => undefined);
    gap = Math.min(gap, Math.hypot(c.x - player.x, c.z - player.z));
  }
  return gap;
}
