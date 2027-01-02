/// <reference types="node" />
import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { roadKind } from "../src/data/roadKind";
import { generateMap, THEMES } from "../src/data/mapGen";
import { fallbackMap } from "../src/data/fallbackMap";
import type { MapData } from "../src/data/mapTypes";

const PUBLIC = fileURLToPath(new URL("../public/", import.meta.url));
const load = (rel: string) => JSON.parse(readFileSync(PUBLIC + rel, "utf8")) as MapData;

// Ручной QA: реальные автодромы запечены как kind "track" → world.ts рисовал их грунтом и не клал в сетку сцепления.
describe("покрытие автодромов (raceway)", () => {
  const tracks = readdirSync(PUBLIC + "tracks").filter((f) => f.endsWith(".json")).map((f) => load(`tracks/${f}`));

  it("в каждой запечённой трассе широкие дороги «track» (OSM highway=raceway) — асфальт raceway", () => {
    for (const m of tracks) {
      const wide = m.roads.filter((r) => r.kind === "track" && r.width >= 10);
      for (const r of wide) expect(roadKind(m, r), `${m.id}: ${r.name}`).toBe("raceway");
    }
    expect(tracks.some((m) => m.roads.some((r) => roadKind(m, r) === "raceway"))).toBe(true);
  });

  it("узкие грунтовки (highway=track, 4 м) остаются грунтом; прочие дороги не меняются", () => {
    for (const m of tracks)
      for (const r of m.roads) {
        if (r.kind === "track" && r.width < 10 && !/raceway/i.test(r.name ?? "")) expect(roadKind(m, r)).toBe("track");
        if (r.kind !== "track") expect(roadKind(m, r)).toBe(r.kind);
      }
  });

  it("город и случайные карты: «Farm track» генератора и прочее — без изменений", () => {
    const maps = [load("maps/city.json"), fallbackMap(), ...THEMES.map((t, i) => generateMap(100 + i, t.id))];
    for (const m of maps) for (const r of m.roads) expect(roadKind(m, r)).toBe(r.kind);
  });

  it("новый формат: kind «raceway» уже асфальт", () => {
    const m: MapData = { ...fallbackMap(), id: "track-x" };
    expect(roadKind(m, { kind: "raceway", width: 12 })).toBe("raceway");
    expect(roadKind(m, { kind: "track", width: 12 })).toBe("raceway");
  });
});
