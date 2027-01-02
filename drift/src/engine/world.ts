import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { SkyDome } from "./skyDome";
import type { MapData, AreaKind } from "../data/mapTypes";
import { roadKind } from "../data/roadKind";
import type { Weather } from "../data/world";
import * as T from "./textures";
import { Headlights } from "./effects";
import { atmosphereFor, type Atmosphere } from "./fx/atmosphere";
import { patchGround, groundUniforms } from "./fx/groundMaterial";
import { PlanarReflection } from "./fx/planarReflection";
import { LampFx } from "./fx/lampFx";
import { ShadowFit } from "./fx/shadowFit";
import { activePreset, fxUniforms, LAYER_GROUND, type PreRenderHook } from "./fx/globals";

/** Размер ячейки пространственного разбиения при слиянии геометрии (м): работает frustum culling, в т.ч. для теней. */
const CHUNK = 250;
function chunkKey(x: number, z: number): string {
  return `${Math.floor(x / CHUNK)},${Math.floor(z / CHUNK)}`;
}

/** Добавляет промежуточные точки, чтобы сегменты были не длиннее step. */
function densify(pts: [number, number][], step: number): [number, number][] {
  const out: [number, number][] = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1];
    const [bx, bz] = pts[i];
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / step));
    for (let k = 1; k <= n; k++) out.push([ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n]);
  }
  return out;
}

/** Делит ломаную на диапазоны индексов длиной ≤ maxLen (с общей точкой на стыке); start — пройденная длина (для UV). */
function splitRanges(pts: [number, number][], maxLen: number): { from: number; to: number; start: number }[] {
  const out: { from: number; to: number; start: number }[] = [];
  let from = 0;
  let len = 0;
  let total = 0;
  for (let i = 1; i < pts.length; i++) {
    const d = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    len += d;
    if (len >= maxLen || i === pts.length - 1) {
      out.push({ from, to: i, start: total });
      total += len;
      from = i;
      len = 0;
    }
  }
  return out;
}

/** Материал земли с PBR-набором (альбедо+нормали+шероховатость) и патчем мокрой дороги. */
function groundMat(set: T.SurfaceSet, o: { roughness?: number; color?: THREE.ColorRepresentation; macro?: number; water?: number; offset?: boolean; normal?: number } = {}): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({
    map: set.map, normalMap: set.normalMap, roughnessMap: set.roughnessMap, roughness: o.roughness ?? 1, color: o.color ?? "#ffffff",
    normalScale: new THREE.Vector2(o.normal ?? 0.9, o.normal ?? 0.9),
  });
  if (o.offset) {
    m.polygonOffset = true;
    m.polygonOffsetFactor = -1;
  }
  return patchGround(m, { macro: o.macro, water: o.water });
}

export interface Segment { ax: number; az: number; bx: number; bz: number }

/** Покрытие: множитель зацепа относительно сухого асфальта и «ухабистость». */
export const SURFACE: Record<string, { grip: number; wetGrip: number; snowGrip: number; rough: number; name: string }> = {
  asphalt: { grip: 1, wetGrip: 1, snowGrip: 1, rough: 0, name: "Асфальт" },
  concrete: { grip: 0.97, wetGrip: 0.95, snowGrip: 1, rough: 0.05, name: "Бетон" },
  dirt: { grip: 0.62, wetGrip: 0.5, snowGrip: 0.9, rough: 0.5, name: "Грунт" },
  grass: { grip: 0.5, wetGrip: 0.38, snowGrip: 0.85, rough: 0.7, name: "Трава" },
};
const SURF_IDS = ["dirt", "asphalt", "concrete", "grass"] as const;

function pointInPoly(x: number, z: number, pts: [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, zi] = pts[i];
    const [xj, zj] = pts[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

export class World {
  readonly scene = new THREE.Scene();
  readonly sun: THREE.DirectionalLight;
  readonly hemi: THREE.HemisphereLight;
  private sky: SkyDome;
  private lampPositions: THREE.Vector3[] = [];
  private lampLights: THREE.PointLight[] = [];
  private lampHeadMat: THREE.MeshStandardMaterial;
  private windowMats: THREE.MeshStandardMaterial[] = [];
  private roadMats: THREE.MeshStandardMaterial[] = [];
  private grassMat: THREE.MeshStandardMaterial;
  private groundBaseColor = new Map<THREE.MeshStandardMaterial, THREE.Color>();
  private lampFx: LampFx | null = null;
  private reflection: PlanarReflection | null = null;
  private shadowFit: ShadowFit;
  private atm: Atmosphere | null = null;
  private nearLamps: { p: THREE.Vector3; d: number }[] = [];
  private lampTimer = 0;
  private time0 = performance.now();
  /** Фары (по умолчанию — в мире, двигаются через follow; можно прицепить к машине attachHeadlights). */
  readonly headlights: Headlights;
  private cell = 20;
  private hash = new Map<string, Segment[]>();
  private gripGrid: Uint8Array;
  private gridRes = 2;
  private gridN: number;
  /** Совместимость: первый прожектор фар. */
  readonly headlight: THREE.SpotLight;
  weather!: Weather;

  constructor(readonly map: MapData, shadowMapSize: number) {
    const s = map.size;
    this.gridN = Math.ceil(s / this.gridRes);
    this.gripGrid = new Uint8Array(this.gridN * this.gridN); // 0 = грунт

    const preset = activePreset();
    this.hemi = new THREE.HemisphereLight("#cfe3ff", "#4a4036", 0.6);
    this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight("#fff3e0", 3);
    this.sun.castShadow = true;
    this.shadowFit = new ShadowFit(this.sun);
    this.shadowFit.configure(preset.shadowDistance, Math.min(shadowMapSize, preset.shadowMap), preset.shadowRadius);
    this.scene.add(this.sun, this.sun.target);

    this.sky = new SkyDome();
    this.scene.add(this.sky.mesh);

    this.headlights = new Headlights(preset.lampLights <= 2 ? 1 : 2);
    this.headlight = this.headlights.lights[0];
    this.scene.add(this.headlights.group);

    // земля
    const dirt = T.dirtSet();
    for (const t of [dirt.map, dirt.normalMap, dirt.roughnessMap]) t.repeat.set(s / 8, s / 8);
    this.grassMat = groundMat(dirt, { macro: 0.5, water: 0.6 });
    this.groundBaseColor.set(this.grassMat, new THREE.Color("#ffffff"));
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(s * 2.5, s * 2.5), this.grassMat);
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.05; // запас по глубине под площадками и дорогами
    ground.receiveShadow = true;
    ground.layers.set(LAYER_GROUND);
    this.scene.add(ground);

    this.buildAreas();
    this.buildRoads();
    this.buildBuildings();
    this.buildBarriers();
    this.buildMarkers();
    this.buildSkyline();

    // фонари: световые пятна/ореолы на ВСЕ фонари (3 draw call), плюс пул настоящих PointLight у машины
    this.lampHeadMat = new THREE.MeshStandardMaterial({ color: "#fff", emissive: "#ffd9a0", emissiveIntensity: 0 });
    this.buildLamps();
    this.lampFx = new LampFx(this.lampPositions);
    this.scene.add(this.lampFx.group);
    for (let i = 0; i < preset.lampLights; i++) {
      const l = new THREE.PointLight("#ffcf8a", 0, 38, 1.5);
      this.lampLights.push(l);
      this.scene.add(l);
    }
    if (preset.reflection > 0) this.reflection = new PlanarReflection();
    this.scene.userData.preRender = this.preRender;
    // граница карты
    const h = s / 2;
    for (const seg of [[-h, -h, h, -h], [h, -h, h, h], [h, h, -h, h], [-h, h, -h, -h]] as const) this.addSeg({ ax: seg[0], az: seg[1], bx: seg[2], bz: seg[3] });
  }

  // ---------- покрытие ----------
  private rasterize(pts: [number, number][], id: number): void {
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const [x, z] of pts) { minX = Math.min(minX, x); maxX = Math.max(maxX, x); minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z); }
    const h = this.map.size / 2;
    for (let gx = Math.max(0, Math.floor((minX + h) / this.gridRes)); gx <= Math.min(this.gridN - 1, Math.floor((maxX + h) / this.gridRes)); gx++)
      for (let gz = Math.max(0, Math.floor((minZ + h) / this.gridRes)); gz <= Math.min(this.gridN - 1, Math.floor((maxZ + h) / this.gridRes)); gz++) {
        const x = gx * this.gridRes - h + 1;
        const z = gz * this.gridRes - h + 1;
        if (pointInPoly(x, z, pts)) this.gripGrid[gz * this.gridN + gx] = id;
      }
  }

  private rasterRoad(pts: [number, number][], width: number): void {
    const h = this.map.size / 2;
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, az] = pts[i];
      const [bx, bz] = pts[i + 1];
      const len = Math.hypot(bx - ax, bz - az);
      const steps = Math.ceil(len / 1);
      for (let k = 0; k <= steps; k++) {
        const t = k / steps;
        const cx = ax + (bx - ax) * t;
        const cz = az + (bz - az) * t;
        const r = width / 2 + 0.5;
        for (let gx = Math.floor((cx - r + h) / this.gridRes); gx <= Math.floor((cx + r + h) / this.gridRes); gx++)
          for (let gz = Math.floor((cz - r + h) / this.gridRes); gz <= Math.floor((cz + r + h) / this.gridRes); gz++) {
            if (gx < 0 || gz < 0 || gx >= this.gridN || gz >= this.gridN) continue;
            const x = gx * this.gridRes - h + 1;
            const z = gz * this.gridRes - h + 1;
            if (Math.hypot(x - cx, z - cz) <= r) this.gripGrid[gz * this.gridN + gx] = 1;
          }
      }
    }
  }

  surfaceAt(x: number, z: number): (typeof SURF_IDS)[number] {
    const h = this.map.size / 2;
    const gx = Math.floor((x + h) / this.gridRes);
    const gz = Math.floor((z + h) / this.gridRes);
    if (gx < 0 || gz < 0 || gx >= this.gridN || gz >= this.gridN) return "dirt";
    return SURF_IDS[this.gripGrid[gz * this.gridN + gx]] ?? "dirt";
  }

  gripAt(x: number, z: number): number {
    const sf = SURFACE[this.surfaceAt(x, z)];
    if (!this.weather) return sf.grip;
    if (this.weather.surface === "wet") return sf.wetGrip * sf.grip;
    if (this.weather.surface === "snow") return sf.snowGrip;
    return sf.grip;
  }

  // ---------- коллизии ----------
  private addSeg(s: Segment): void {
    const minX = Math.floor(Math.min(s.ax, s.bx) / this.cell);
    const maxX = Math.floor(Math.max(s.ax, s.bx) / this.cell);
    const minZ = Math.floor(Math.min(s.az, s.bz) / this.cell);
    const maxZ = Math.floor(Math.max(s.az, s.bz) / this.cell);
    for (let x = minX; x <= maxX; x++) for (let z = minZ; z <= maxZ; z++) {
      const k = `${x},${z}`;
      let arr = this.hash.get(k);
      if (!arr) this.hash.set(k, (arr = []));
      arr.push(s);
    }
  }

  /** Окружность против стен: возвращает нормаль и глубину самого глубокого контакта. */
  collide(x: number, z: number, r: number): { nx: number; nz: number; depth: number } | null {
    const cx = Math.floor(x / this.cell);
    const cz = Math.floor(z / this.cell);
    let best: { nx: number; nz: number; depth: number } | null = null;
    const seen = new Set<Segment>();
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const arr = this.hash.get(`${cx + i},${cz + j}`);
      if (!arr) continue;
      for (const s of arr) {
        if (seen.has(s)) continue;
        seen.add(s);
        const dx = s.bx - s.ax;
        const dz = s.bz - s.az;
        const l2 = dx * dx + dz * dz || 1;
        const t = Math.max(0, Math.min(1, ((x - s.ax) * dx + (z - s.az) * dz) / l2));
        const px = s.ax + dx * t;
        const pz = s.az + dz * t;
        const d = Math.hypot(x - px, z - pz);
        if (d < r && (!best || r - d > best.depth)) {
          const inv = d > 1e-4 ? 1 / d : 0;
          best = { nx: d > 1e-4 ? (x - px) * inv : -dz / Math.sqrt(l2), nz: d > 1e-4 ? (z - pz) * inv : dx / Math.sqrt(l2), depth: r - d };
        }
      }
    }
    return best;
  }

  // ---------- геометрия ----------
  private polyGeo(pts: [number, number][], y: number, uvScale: number): THREE.BufferGeometry {
    const shape = new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x, -z)));
    const g = new THREE.ShapeGeometry(shape);
    g.rotateX(-Math.PI / 2);
    g.translate(0, y, 0);
    const pos = g.attributes.position;
    const uv = new Float32Array(pos.count * 2);
    for (let i = 0; i < pos.count; i++) {
      uv[i * 2] = pos.getX(i) / uvScale;
      uv[i * 2 + 1] = pos.getZ(i) / uvScale;
    }
    g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    return g;
  }

  private buildAreas(): void {
    const mats: Record<AreaKind, THREE.MeshStandardMaterial> = {
      parking: groundMat(T.parkingSet(), { macro: 0.35, normal: 0.7 }),
      industrial: groundMat(T.concreteSet(), { macro: 0.45 }),
      garages: groundMat(T.asphaltSet(), { color: "#bdb9b0", macro: 0.4, normal: 0.7 }),
      plaza: groundMat(T.concreteSet(), { roughness: 0.92, macro: 0.3 }),
      grass: groundMat(T.grassSet(), { macro: 0.55, water: 0.3, normal: 0.6 }),
      water: patchGround(new THREE.MeshStandardMaterial({ color: "#1a2a36", roughness: 0.04, metalness: 0 }), { macro: 0, water: 0 }),
    };
    this.roadMats.push(mats.parking, mats.industrial, mats.garages, mats.plaza);
    for (const m of [mats.parking, mats.industrial, mats.garages, mats.plaza, mats.grass]) this.groundBaseColor.set(m, m.color.clone());
    const groups: Partial<Record<AreaKind, Map<string, THREE.BufferGeometry[]>>> = {};
    const order: AreaKind[] = ["grass", "industrial", "garages", "plaza", "parking", "water"];
    for (const kind of order) {
      for (const a of this.map.areas.filter((x) => x.kind === kind)) {
        const y = kind === "water" ? -0.4 : 0.004 + order.indexOf(kind) * 0.002;
        const cx = a.pts.reduce((q, p) => q + p[0], 0) / a.pts.length;
        const cz = a.pts.reduce((q, p) => q + p[1], 0) / a.pts.length;
        const byCell = (groups[kind] ??= new Map());
        const key = chunkKey(cx, cz);
        if (!byCell.has(key)) byCell.set(key, []);
        byCell.get(key)!.push(this.polyGeo(a.pts, y, kind === "parking" ? 24 : 12));
        const id = kind === "grass" ? 3 : kind === "industrial" || kind === "plaza" ? 2 : kind === "water" ? 0 : 1;
        this.rasterize(a.pts, id);
        if (kind === "water") for (let i = 0; i < a.pts.length; i++) {
          const p = a.pts[i];
          const q = a.pts[(i + 1) % a.pts.length];
          this.addSeg({ ax: p[0], az: p[1], bx: q[0], bz: q[1] });
        }
      }
    }
    for (const [k, cells] of Object.entries(groups)) {
      for (const gs of cells?.values() ?? []) {
        const m = new THREE.Mesh(mergeGeometries(gs), mats[k as AreaKind]);
        m.receiveShadow = true;
        m.layers.set(LAYER_GROUND);
        this.scene.add(m);
      }
    }
  }

  private buildRoads(): void {
    const mat = groundMat(T.roadSet(), { offset: true, macro: 0.3, normal: 0.7 });
    const serviceMat = groundMat(T.asphaltSet(), { offset: true, macro: 0.4, normal: 0.7 });
    const trackMat = groundMat(T.dirtSet(), { offset: true, macro: 0.5, water: 0.7 });
    this.roadMats.push(mat, serviceMat);
    for (const m of [mat, serviceMat, trackMat]) this.groundBaseColor.set(m, m.color.clone());
    const buckets = new Map<string, { m: THREE.Material; gs: THREE.BufferGeometry[] }>();
    for (const road of this.map.roads) {
      // автодром (raceway, в т.ч. запечённый как "track") — асфальт и в сетке сцепления; грунт — только настоящие грунтовки
      const kind = roadKind(this.map, road);
      const m = kind === "track" ? trackMat : kind === "service" || kind === "residential" || kind === "raceway" ? serviceMat : mat;
      if (kind !== "track") this.rasterRoad(road.pts, road.width);
      // режем длинные дороги на куски ≤120 м (с общими вершинами) — для frustum culling
      const full = densify(road.pts, 40);
      for (const piece of splitRanges(full, 120)) {
        const pos: number[] = [];
        const uv: number[] = [];
        const idx: number[] = [];
        let acc = piece.start;
        for (let i = piece.from; i <= piece.to; i++) {
          const [x, z] = full[i];
          const prev = full[Math.max(0, i - 1)];
          const next = full[Math.min(full.length - 1, i + 1)];
          let dx = next[0] - prev[0];
          let dz = next[1] - prev[1];
          const l = Math.hypot(dx, dz) || 1;
          dx /= l;
          dz /= l;
          if (i > piece.from) acc += Math.hypot(x - full[i - 1][0], z - full[i - 1][1]);
          const nx = -dz * (road.width / 2);
          const nz = dx * (road.width / 2);
          pos.push(x + nx, 0.02, z + nz, x - nx, 0.02, z - nz);
          const v = acc / (road.width * 1.6);
          uv.push(0, v, 1, v);
          if (i > piece.from) {
            const k = (i - piece.from - 1) * 2;
            idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
          }
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
        g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
        g.setAttribute("normal", new THREE.Float32BufferAttribute(new Float32Array(pos.length).map((_, j) => (j % 3 === 1 ? 1 : 0)), 3));
        g.setIndex(idx);
        const mid = full[(piece.from + piece.to) >> 1];
        const key = `${m.uuid}|${chunkKey(mid[0], mid[1])}`;
        let bk = buckets.get(key);
        if (!bk) buckets.set(key, (bk = { m, gs: [] }));
        bk.gs.push(g);
      }
    }
    for (const { m, gs } of buckets.values()) {
      const mesh = new THREE.Mesh(mergeGeometries(gs), m);
      mesh.receiveShadow = true;
      mesh.layers.set(LAYER_GROUND);
      this.scene.add(mesh);
    }
  }

  private buildBuildings(): void {
    const byKind = new Map<string, THREE.BufferGeometry[]>();
    for (const b of this.map.buildings) {
      if (b.pts.length < 3) continue;
      const shape = new THREE.Shape(b.pts.map(([x, z]) => new THREE.Vector2(x, -z)));
      const g = new THREE.ExtrudeGeometry(shape, { depth: b.h, bevelEnabled: false });
      g.rotateX(-Math.PI / 2);
      // UV фасада: по высоте и длине
      const pos = g.attributes.position;
      const uv = g.attributes.uv as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) uv.setXY(i, (pos.getX(i) + pos.getZ(i)) / 12, pos.getY(i) / 12);
      const k = b.kind ?? "industrial";
      const ck = `${k}|${chunkKey(b.pts[0][0], b.pts[0][1])}`;
      let arr = byKind.get(ck);
      if (!arr) byKind.set(ck, (arr = []));
      arr.push(g);
      for (let i = 0; i < b.pts.length; i++) {
        const p = b.pts[i];
        const q = b.pts[(i + 1) % b.pts.length];
        this.addSeg({ ax: p[0], az: p[1], bx: q[0], bz: q[1] });
      }
    }
    const kindMats = new Map<string, THREE.MeshStandardMaterial>();
    for (const [ck, gs] of byKind) {
      const k = ck.split("|")[0];
      let mat = kindMats.get(k);
      if (!mat) {
        const f = T.facadeTexture(k);
        mat = new THREE.MeshStandardMaterial({ map: f.map, emissiveMap: f.emissive, roughnessMap: f.roughness, emissive: "#ffffff", emissiveIntensity: 0, roughness: 1, envMapIntensity: 1.2 });
        kindMats.set(k, mat);
        this.windowMats.push(mat);
      }
      for (let i = 0; i < gs.length; i += 400) {
        const mesh = new THREE.Mesh(mergeGeometries(gs.slice(i, i + 400)), mat);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        this.scene.add(mesh);
      }
    }
  }

  private buildBarriers(): void {
    const geos: THREE.BufferGeometry[] = [];
    for (const b of this.map.barriers) {
      for (let i = 0; i < b.pts.length - 1; i++) {
        const [ax, az] = b.pts[i];
        const [bx, bz] = b.pts[i + 1];
        const len = Math.hypot(bx - ax, bz - az);
        const g = new THREE.BoxGeometry(0.6, 1.1, len);
        g.rotateY(Math.atan2(bx - ax, bz - az));
        g.translate((ax + bx) / 2, 0.55, (az + bz) / 2);
        geos.push(g);
        this.addSeg({ ax, az, bx, bz });
      }
    }
    if (geos.length) {
      const m = new THREE.Mesh(mergeGeometries(geos), new THREE.MeshStandardMaterial({ ...(({ map, normalMap }) => ({ map, normalMap }))(T.concreteSet()), roughness: 0.9 }));
      m.castShadow = m.receiveShadow = true;
      this.scene.add(m);
    }
  }

  private buildLamps(): void {
    const poleGeo = new THREE.CylinderGeometry(0.09, 0.12, 8, 6);
    poleGeo.translate(0, 4, 0);
    const headGeo = new THREE.BoxGeometry(0.5, 0.15, 1.1);
    const pts: THREE.Vector3[] = [];
    for (const r of this.map.roads) {
      const kind = roadKind(this.map, r);
      if (kind === "service" || kind === "track" || kind === "raceway") continue;
      let acc = 0;
      for (let i = 0; i < r.pts.length - 1; i++) {
        const [ax, az] = r.pts[i];
        const [bx, bz] = r.pts[i + 1];
        const len = Math.hypot(bx - ax, bz - az);
        const nx = -(bz - az) / (len || 1);
        const nz = (bx - ax) / (len || 1);
        for (let d = (40 - acc) % 40; d < len; d += 40) {
          const t = d / len;
          const side = (pts.length % 2) * 2 - 1;
          pts.push(new THREE.Vector3(ax + (bx - ax) * t + nx * (r.width / 2 + 1) * side, 0, az + (bz - az) * t + nz * (r.width / 2 + 1) * side));
        }
        acc = (acc + len) % 40;
      }
    }
    for (const a of this.map.areas.filter((x) => x.kind === "parking")) {
      const cx = a.pts.reduce((s, p) => s + p[0], 0) / a.pts.length;
      const cz = a.pts.reduce((s, p) => s + p[1], 0) / a.pts.length;
      // центральный фонарь не ставим на дрифт-пятак и у спавна — это столб посреди площадки
      const onPad = this.map.zones.some((z) => z.mul >= 2 && (z.x - cx) ** 2 + (z.z - cz) ** 2 < z.r * z.r);
      if (!onPad) pts.push(new THREE.Vector3(cx, 0, cz));
    }
    const sp = this.map.spawn;
    for (let i = pts.length - 1; i >= 0; i--) {
      const p = pts[i];
      if ((p.x - sp.x) ** 2 + (p.z - sp.z) ** 2 < 30 * 30 || this.map.spots.some((s) => (p.x - s.x) ** 2 + (p.z - s.z) ** 2 < 10 * 10)) pts.splice(i, 1);
    }
    const poleMat = new THREE.MeshStandardMaterial({ color: "#3b3f44", metalness: 0.6, roughness: 0.5 });
    const poles = new THREE.InstancedMesh(poleGeo, poleMat, pts.length);
    const heads = new THREE.InstancedMesh(headGeo, this.lampHeadMat, pts.length);
    const m = new THREE.Matrix4();
    pts.forEach((p, i) => {
      m.makeTranslation(p.x, 0, p.z);
      poles.setMatrixAt(i, m);
      m.makeTranslation(p.x, 8, p.z);
      heads.setMatrixAt(i, m);
      this.addSeg({ ax: p.x - 0.15, az: p.z, bx: p.x + 0.15, bz: p.z });
    });
    poles.castShadow = true;
    this.scene.add(poles, heads);
    this.lampPositions = pts;
  }

  private buildMarkers(): void {
    for (const z of this.map.zones) {
      const ring = new THREE.Mesh(new THREE.RingGeometry(z.r - 1.2, z.r, 64), new THREE.MeshBasicMaterial({ color: "#ff3d8b", transparent: true, opacity: 0.45, depthWrite: false }));
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(z.x, 0.05, z.z);
      this.scene.add(ring);
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: T.labelTexture(z.name, "#ff7ab0"), depthWrite: false }));
      sp.scale.set(16, 4, 1);
      sp.position.set(z.x, 9, z.z);
      this.scene.add(sp);
    }
    const stripe = new THREE.MeshStandardMaterial({ map: T.stripeTexture("#e8e8e8", "#d42020"), roughness: 0.6 });
    for (const c of this.map.clips) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 2.4, 10), stripe);
      pole.position.set(c.x, 1.2, c.z);
      pole.castShadow = true;
      this.scene.add(pole);
      const disc = new THREE.Mesh(new THREE.RingGeometry(2.6, 3, 40), new THREE.MeshBasicMaterial({ color: "#ffd23d", transparent: true, opacity: 0.6, depthWrite: false }));
      disc.rotation.x = -Math.PI / 2;
      disc.position.set(c.x, 0.05, c.z);
      this.scene.add(disc);
    }
    for (const s of this.map.spots) {
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.5, 40, 16, 1, true), new THREE.MeshBasicMaterial({ color: "#3dd6ff", transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide }));
      beam.position.set(s.x, 20, s.z);
      this.scene.add(beam);
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: T.labelTexture("🔍 " + s.name, "#9ee9ff"), depthWrite: false }));
      sp.scale.set(14, 3.5, 1);
      sp.position.set(s.x, 6, s.z);
      this.scene.add(sp);
    }
  }

  private buildSkyline(): void {
    const geos: THREE.BufferGeometry[] = [];
    const R = this.map.size * 0.9;
    for (let i = 0; i < 90; i++) {
      const a = (i / 90) * Math.PI * 2;
      const h = 20 + Math.random() * 70;
      const g = new THREE.BoxGeometry(30 + Math.random() * 40, h, 30 + Math.random() * 30);
      g.translate(Math.cos(a) * R, h / 2, Math.sin(a) * R);
      geos.push(g);
    }
    const f = T.facadeTexture("house");
    const mat = new THREE.MeshStandardMaterial({ color: "#7a8592", map: f.map, emissiveMap: f.emissive, emissive: "#ffffff", emissiveIntensity: 0, roughness: 1 });
    this.windowMats.push(mat);
    this.scene.add(new THREE.Mesh(mergeGeometries(geos), mat));
  }

  /** Освобождает GPU-ресурсы при смене карты. */
  dispose(): void {
    const mats = new Set<THREE.Material>();
    this.headlights.dispose();
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose();
      if (o instanceof THREE.InstancedMesh) o.dispose();
      if (o instanceof THREE.Light) o.dispose();
      const mm = m.material as THREE.Material | THREE.Material[] | undefined;
      if (Array.isArray(mm)) mm.forEach((x) => mats.add(x));
      else if (mm) mats.add(mm);
    });
    for (const m of mats) {
      for (const v of Object.values(m)) if (v instanceof THREE.Texture) v.dispose();
      m.dispose();
    }
    this.lampFx?.dispose();
    this.reflection?.dispose();
    if (groundUniforms.uRefl.value === this.reflection?.target.texture) {
      groundUniforms.uRefl.value = null;
      groundUniforms.uReflOn.value = 0;
    }
    delete this.scene.userData.preRender;
    this.scene.clear();
  }

  /**
   * Прицепить фары к машине (вызывать из сессии после buildCarVisual):
   * `world.attachHeadlights(car.root, car.headPos)`. Свет повторяет курс/крен кузова без задержки.
   */
  attachHeadlights(carRoot: THREE.Object3D, headLocal: THREE.Vector3): Headlights {
    this.headlights.attachTo(carRoot, headLocal);
    return this.headlights;
  }

  /** Отвязать фары от машины перед её удалением (иначе уйдут вместе с ней). */
  detachHeadlights(): void {
    if (!this.headlights.isAttached) return;
    this.headlights.group.removeFromParent();
    this.scene.add(this.headlights.group);
    (this.headlights as unknown as { attached: boolean }).attached = false;
  }

  /** Подготовительный проход перед кадром (вызывает Renderer): планарное отражение мокрой земли. */
  private preRender: PreRenderHook = (gl, camera, info) => {
    const t = (performance.now() - this.time0) / 1000;
    groundUniforms.uTime.value = t;
    fxUniforms.time.value = t;
    this.sky.tick(t);
    const refl = this.reflection;
    const want = !!refl && info.preset.reflection > 0 && (this.atm?.wetness ?? 0) > 0.05;
    if (!refl || !want) {
      groundUniforms.uReflOn.value = 0;
      return;
    }
    refl.setSize(info.w * info.preset.reflection, info.h * info.preset.reflection);
    // ореолы фонарей и фар меряют размер в пикселях буфера — подменяем на время прохода
    const vp = fxUniforms.viewport.value;
    const sw = vp.x;
    const sh = vp.y;
    vp.set(refl.target.width, refl.target.height);
    refl.render(gl, this.scene, camera);
    vp.set(sw, sh);
    groundUniforms.uRefl.value = refl.target.texture;
    groundUniforms.uReflMat.value.copy(refl.textureMatrix);
    groundUniforms.uReflOn.value = 1;
  };

  // ---------- погода ----------
  applyWeather(w: Weather): void {
    this.weather = w;
    const a = atmosphereFor(w);
    this.atm = a;
    const preset = activePreset();
    this.sky.set({
      top: a.skyTop, horizon: a.skyHorizon, ground: a.skyGround, sunDir: a.sunDir, sunColor: a.night ? new THREE.Color("#c8d6ff") : a.sunColor,
      sunPower: a.sunPower, haze: a.haze, clouds: a.clouds, stars: a.stars, moon: a.night && a.stars > 0 ? 1 : 0, phys: a.phys, physGain: a.physGain, mie: a.mie,
    });
    this.scene.background = a.skyHorizon.clone();
    this.scene.fog = new THREE.FogExp2(a.fogColor, w.fog);
    this.scene.environmentIntensity = a.envIntensity;
    this.scene.userData.exposure = a.exposure;
    this.sun.intensity = a.sunIntensity;
    this.sun.color.copy(a.sunColor);
    this.sun.shadow.intensity = a.shadowIntensity;
    this.sun.position.copy(a.sunDir).multiplyScalar(200);
    // пасмурно — тени мягче
    this.shadowFit.configure(preset.shadowDistance, this.sun.shadow.mapSize.x, preset.shadowRadius * (a.shadowIntensity < 0.6 ? 2 : 1));
    this.hemi.color.copy(a.hemiSky);
    this.hemi.groundColor.copy(a.hemiGround);
    this.hemi.intensity = a.hemiIntensity;
    // земля: цвет (снег), мокрота, лужи
    const snow = w.surface === "snow";
    for (const [m, base] of this.groundBaseColor) m.color.copy(base).lerp(new THREE.Color("#e8edf2"), snow ? 0.85 : 0);
    groundUniforms.uWet.value = a.wetness;
    groundUniforms.uPuddle.value = a.puddles;
    groundUniforms.uRain.value = w.rain ? 1 : 0;
    // фонари
    const lampK = a.lamps;
    for (const m of this.windowMats) m.emissiveIntensity = a.night ? 1.6 : w.id === "sunset" ? 0.55 : w.rain || w.id === "fog" ? 0.25 : 0;
    this.lampHeadMat.emissiveIntensity = lampK > 0.3 ? 6 * lampK : 0;
    this.lampFx?.set(lampK, w.rain ? 1 : w.id === "fog" ? 1.4 : 0.35, preset.lightShafts);
    this.headlights.set(a.night ? 1 : w.id === "fog" || w.rain ? 0.35 : w.id === "sunset" ? 0.25 : 0);
    // общие униформы частиц/эффектов
    fxUniforms.sunDir.value.copy(a.sunDir);
    fxUniforms.sunColor.value.copy(a.sunColor).multiplyScalar(a.sunIntensity * 0.45);
    fxUniforms.ambient.value.copy(a.hemiSky).multiplyScalar(a.hemiIntensity * 0.55).add(a.skyHorizon.clone().multiplyScalar(a.envIntensity * 0.35));
    fxUniforms.fogColor.value.copy(a.fogColor);
    fxUniforms.fogDensity.value = w.fog;
    fxUniforms.lampColor.value.set("#ffb46b");
    this.lampTimer = 0;
  }

  /** Тени и фонари следуют за машиной. */
  follow(pos: THREE.Vector3, yaw: number, headWorld: THREE.Vector3): void {
    this.sky.follow(pos);
    this.shadowFit.update(pos, yaw, this.atm?.sunDir ?? this.sun.position.clone().normalize());
    const lampK = this.atm?.lamps ?? 0;
    if (lampK > 0.01 && this.lampLights.length) {
      // ближайшие фонари пересчитываем не каждый кадр (сортировка всех фонарей карты)
      if (this.lampTimer-- <= 0) {
        this.lampTimer = 6;
        this.nearLamps = this.lampPositions
          .map((p) => ({ p, d: p.distanceToSquared(pos) }))
          .sort((x, y) => x.d - y.d)
          .slice(0, Math.max(4, this.lampLights.length));
      }
      this.lampLights.forEach((l, i) => {
        const n = this.nearLamps[i];
        if (!n) { l.intensity = 0; return; }
        l.position.set(n.p.x, 7.6, n.p.z);
        // дальние из пула плавно гаснут, чтобы смена ближайших не «щёлкала»
        const fade = 1 - THREE.MathUtils.smoothstep(Math.sqrt(n.d), 45, 70);
        l.intensity = 170 * lampK * fade;
      });
      for (let i = 0; i < 4; i++) {
        const n = this.nearLamps[i];
        const v = fxUniforms.lamps.value[i];
        if (n) v.set(n.p.x, 7.4, n.p.z, 6 * lampK);
        else v.set(0, -1000, 0, 0);
      }
    } else {
      this.lampLights.forEach((l) => (l.intensity = 0));
      for (const v of fxUniforms.lamps.value) v.w = 0;
    }
    this.headlights.place(headWorld, yaw);
  }

  nearestSpot(x: number, z: number, r = 14): MapData["spots"][number] | null {
    let best: MapData["spots"][number] | null = null;
    let bd = r * r;
    for (const s of this.map.spots) {
      const d = (s.x - x) ** 2 + (s.z - z) ** 2;
      if (d < bd) { bd = d; best = s; }
    }
    return best;
  }

  zoneMul(x: number, z: number): { mul: number; name: string | null } {
    for (const zn of this.map.zones) if ((zn.x - x) ** 2 + (zn.z - z) ** 2 < zn.r * zn.r) return { mul: zn.mul, name: zn.name };
    return { mul: 1, name: null };
  }
}
