import * as THREE from "three";
import type { CarSpec } from "../data/cars";
import type { Build, Compound, Tune } from "../data/parts";
import type { CarState } from "../core/physics";
import { buildShell, makeBodyCtx, WHEEL_R as BODY_WHEEL_R, type BodyCtx } from "./car/body";
import { Holder } from "./car/cache";
import { buildDetails } from "./car/details";
import { GeoBuilder, hashString } from "./car/geo";
import { styleFor } from "./car/styles";
import { makeTrafficMaterial, Region } from "./car/trafficMaterial";
import {
  makeContactShadow, makeFlakeNormal, makeLensAtlas, makeSeamTexture, makeTrimAtlas, makeWeatheredPaint, makeWheelAtlas,
  type BodyLayout, type LensAtlas, type PbrAtlas,
} from "./car/textures";
import { buildCaliperGeometry, buildWheelGeometry, type WheelSpec } from "./car/wheels";

export const WHEEL_R = BODY_WHEEL_R;

export type CarLod = "high" | "low" | "auto";

export interface CarVisualOpts {
  /**
   * "high": full detail (≈40–60k tris), "low": traffic / mobile (≤8k tris),
   * "auto" (default): THREE.LOD that switches to low beyond `lodDistance`.
   */
  lod?: CarLod;
  lodDistance?: number;
  /** physical transmission on the glass (default: on for high detail) */
  transmission?: boolean;
}

export interface CarVisual {
  root: THREE.Group;
  /** true for the merged single-material traffic car (`buildTrafficVisual`) */
  merged?: boolean;
  body: THREE.Group;
  wheels: { pivot: THREE.Group; spin: THREE.Group; front: boolean; side: number }[];
  exhaustLocal: THREE.Vector3[];
  headPos: THREE.Vector3;
  tailMat: THREE.MeshStandardMaterial;
  headMat: THREE.MeshStandardMaterial;
  /** body paint; for a merged traffic car — its single region material */
  paint: THREE.MeshStandardMaterial;
  rearWheelLocal: THREE.Vector3[];
  /** render statistics per detail level */
  stats: { high: LevelStats | null; low: LevelStats | null };
  dispose(): void;
}

export interface LevelStats {
  triangles: number;
  drawCalls: number;
}

let defaultLod: CarLod = "auto";
/** Change the LOD used when `buildCarVisual` is called without options (e.g. phones). */
export function setDefaultCarLod(l: CarLod): void {
  defaultLod = l;
}

/* ------------------------------------------------------------- shared kit */

interface LevelGeo {
  paint: THREE.BufferGeometry;
  glass: THREE.BufferGeometry;
  trim: THREE.BufferGeometry;
  head: THREE.BufferGeometry;
  tail: THREE.BufferGeometry;
}

interface Kit {
  high: LevelGeo | null;
  low: LevelGeo | null;
  layout: BodyLayout;
  exhaustLocal: THREE.Vector3[];
  headPos: THREE.Vector3;
}

function disposeLevel(l: LevelGeo | null): void {
  if (!l) return;
  Object.values(l).forEach((g) => g.dispose());
}

function cageFor(build: Build): boolean {
  return build.weight >= 2 || build.angleKit === "pro";
}

function interiorColor(spec: CarSpec): string {
  if (spec.body.style === "box") return "#6b4a34";
  if (spec.origin === "EU") return "#3d3631";
  if (spec.origin === "EXCL") return "#2a1f1f";
  return "#323337";
}

function buildKit(c: BodyCtx, build: Build, levels: ("high" | "low")[]): Kit {
  const hi = buildShell(c, "high", true);
  const probe = hi.probe!;
  const kit: Kit = { high: null, low: null, layout: hi.layout, exhaustLocal: [], headPos: new THREE.Vector3() };
  const cage = cageFor(build);
  const rhd = c.spec.origin === "JDM";
  for (const lod of levels) {
    const sh = lod === "high" ? hi : buildShell(c, "low", false);
    const d = buildDetails(c, { lod, probe, build, cage, rhd, interiorColor: interiorColor(c.spec) });
    const merge = (a: GeoBuilder, b: GeoBuilder) => {
      a.merge(b);
      return a.build();
    };
    const level: LevelGeo = {
      paint: merge(sh.paint, d.paint),
      glass: merge(sh.glass, d.glass),
      trim: merge(sh.trim, d.trim),
      head: d.head.build(),
      tail: d.tail.build(),
    };
    if (lod === "high") kit.high = level;
    else kit.low = level;
    kit.exhaustLocal = d.exhaustLocal;
    kit.headPos = d.headPos;
  }
  return kit;
}

/* ------------------------------------------------------------- materials */

function isMetallic(hex: string): boolean {
  const c = new THREE.Color(hex);
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl);
  // bright whites and pure reds look best as solid paint
  return !(hsl.l > 0.62 && hsl.s < 0.25);
}

const COMPOUND_BAND: Record<Compound, number> = { street: 0, sport: 1, drift: 1, slick: 2, rain: 3, snow: 3 };

function wheelSpecFor(spec: CarSpec, build: Build, front: boolean, lod: "high" | "low"): WheelSpec {
  const st = styleFor(spec);
  const base = spec.body.style === "box" ? 0.19 : spec.year < 1990 ? 0.2 : spec.year < 2010 ? 0.215 : spec.body.style === "hyper" ? 0.25 : 0.235;
  const rimR = Math.min(0.262, base + { stock: 0, wide: 0.012, xwide: 0.024 }[build.wheels]);
  const width = 0.21 + { stock: 0, wide: 0.03, xwide: 0.06 }[build.wheels];
  let style = st.wheel;
  let rimColor = { steel: "#9ea3a9", mesh: "#c3c7cc", five: "#b8bdc3", six: "#b8bdc3", split: "#45484e", turbofan: "#2a2c30", dish: "#c8ccd1" }[style];
  let lip: WheelSpec["lip"] = style === "dish" || style === "mesh" ? "polished" : "paint";
  if (build.wheels === "wide") {
    style = "six";
    rimColor = "#9a7640";
    lip = "paint";
  } else if (build.wheels === "xwide") {
    const modern = spec.year >= 2010;
    style = modern ? "split" : "mesh";
    rimColor = modern ? "#2b2d32" : "#c9a54f";
    lip = "polished";
  }
  return { style, width, rimR, rimColor, lip, band: COMPOUND_BAND[front ? build.tireF : build.tireR], lod };
}

function caliperColor(spec: CarSpec, build: Build): string {
  if (build.wheels === "xwide" || build.engine >= 3) return "#d7a018";
  if (build.engine >= 2 || spec.tier >= 4) return "#c41d1d";
  if (spec.year >= 2010) return "#2e3034";
  return "#55575b";
}

/** Cache key of the body kit: everything in the build that changes body geometry. */
function kitKeyFor(spec: CarSpec, build: Build, levels: readonly string[]): string {
  return `kit|${spec.id}|${build.widebody}|${build.wing}|${build.exhaust}|${build.bumperF}|${build.bumperR}|${build.skirts}|${build.face}|${cageFor(build)}|${build.weight >= 1}|${levels.join("+")}`;
}

interface WheelMount {
  x: number;
  z: number;
  front: boolean;
  side: number;
  /** pivot rotation.z, rad */
  rotZ: number;
}

function wheelMounts(c: BodyCtx, spec: CarSpec, build: Build, tune: Tune): WheelMount[] {
  const wide = build.widebody ? 0.16 : 0;
  const trackHalf = (spec.track + wide + { stock: 0, wide: 0.06, xwide: 0.12 }[build.wheels]) / 2;
  const out: WheelMount[] = [];
  for (const [z, front] of [[c.axleF, true], [c.axleR, false]] as const) {
    for (const side of [1, -1]) {
      const camber = (front ? tune.camberF : tune.camberR) * (build.suspension === "pro" ? 1 : 0.3);
      // колея — расстояние между серединами пятен: центр колеса ровно на половине колеи
      // (раньше колесо сидело на 6.5 см внутри и «тонуло» в арке)
      out.push({ x: side * trackHalf, z, front, side, rotZ: -side * THREE.MathUtils.degToRad(camber) });
    }
  }
  return out;
}

/** Ride height / rake of the body relative to the wheels. */
function bodyPose(spec: CarSpec, build: Build, tune: Tune): { y: number; pitch: number } {
  const hF = tune.heightF / 1000;
  const hR = tune.heightR / 1000;
  const adjustable = build.suspension !== "stock";
  return { y: adjustable ? (hF + hR) / 2 : 0, pitch: adjustable ? Math.atan2(hR - hF, spec.wheelbase) : 0 };
}

/** Paint colour clamp: real paint never exceeds ~0.8 albedo; brighter values blow out under the garage spots + bloom. */
function clampPaint(c: THREE.Color): THREE.Color {
  const lum = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
  if (lum > 0.62) c.multiplyScalar(0.62 / lum);
  return c;
}

/* ------------------------------------------------------------------ build */

export function buildCarVisual(spec: CarSpec, build: Build, tune: Tune, color: string, bodyCond = 100, opts: CarVisualOpts = {}): CarVisual {
  const lodMode: CarLod = opts.lod ?? defaultLod;
  const levels: ("high" | "low")[] = lodMode === "auto" ? ["high", "low"] : [lodMode];
  const hold = new Holder();
  const own: { dispose(): void }[] = [];
  const style = styleFor(spec, build);
  const c = makeBodyCtx(spec, build, style);
  const kitKey = kitKeyFor(spec, build, levels);
  const kit = hold.get(kitKey, () => buildKit(c, build, levels), (k) => {
    disposeLevel(k.high);
    disposeLevel(k.low);
  });
  const trimAtlas = hold.get<PbrAtlas>("trimAtlas", makeTrimAtlas, (a) => a.dispose());
  const wheelAtlas = hold.get<PbrAtlas>("wheelAtlas", makeWheelAtlas, (a) => a.dispose());
  const lens = hold.get<LensAtlas>("lensAtlas", makeLensAtlas, (a) => a.dispose());
  const flakes = hold.get("flakes", makeFlakeNormal, (t) => t.dispose());
  const shadowTex = hold.get("contactShadow", makeContactShadow, (t) => t.dispose());

  // ---- materials (shared where nothing per-car changes)
  const trimMat = hold.get("mat|trim", () => new THREE.MeshStandardMaterial({
    vertexColors: true, map: trimAtlas.albedo, roughnessMap: trimAtlas.orm, metalnessMap: trimAtlas.orm, normalMap: trimAtlas.normal,
    roughness: 1, metalness: 1, side: THREE.DoubleSide,
  }), (m) => m.dispose());
  const wheelMat = hold.get("mat|wheel", () => new THREE.MeshStandardMaterial({
    vertexColors: true, map: wheelAtlas.albedo, roughnessMap: wheelAtlas.orm, metalnessMap: wheelAtlas.orm, normalMap: wheelAtlas.normal,
    normalScale: new THREE.Vector2(1, 1), roughness: 1, metalness: 1, side: THREE.DoubleSide,
  }), (m) => m.dispose());
  const useTransmission = opts.transmission ?? true;
  const glassHigh = hold.get(`mat|glass|${useTransmission}`, () => useTransmission
    ? new THREE.MeshPhysicalMaterial({ color: "#3e484f", metalness: 0, roughness: 0.02, transmission: 1, thickness: 0.004, ior: 1.52, specularIntensity: 1, envMapIntensity: 1.3 })
    : new THREE.MeshPhysicalMaterial({ color: "#0d1216", metalness: 0, roughness: 0.03, transparent: true, opacity: 0.45, envMapIntensity: 1.5, depthWrite: false, side: THREE.DoubleSide }),
  (m) => m.dispose());
  const glassLow = hold.get("mat|glassLow", () => new THREE.MeshPhysicalMaterial({
    color: "#0b0f13", metalness: 0.2, roughness: 0.05, transparent: true, opacity: 0.82, envMapIntensity: 1.4, clearcoat: 1, clearcoatRoughness: 0.05,
  }), (m) => m.dispose());
  const shadowMat = hold.get("mat|shadow", () => new THREE.MeshBasicMaterial({
    map: shadowTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, toneMapped: false,
  }), (m) => m.dispose());

  const metallic = isMetallic(color);
  const baseRough = metallic ? 0.34 : 0.2;
  const baseMetal = metallic ? 0.55 : 0.02;
  const paint = new THREE.MeshPhysicalMaterial({
    color, metalness: baseMetal, roughness: baseRough, clearcoat: 1, clearcoatRoughness: 0.035, side: THREE.DoubleSide, envMapIntensity: 1.1,
  });
  own.push(paint);
  clampPaint(paint.color);
  if (bodyCond < 95) {
    const w = makeWeatheredPaint(kit.layout, paint.color.clone(), bodyCond, hashString(spec.id + color) ^ Math.round(bodyCond), baseMetal, baseRough);
    own.push(w);
    paint.color.set("#ffffff");
    paint.map = w.map;
    paint.roughnessMap = w.mask;
    paint.metalnessMap = w.mask;
    paint.clearcoatMap = w.mask;
    paint.roughness = 1;
    paint.metalness = 1;
    paint.bumpMap = w.bump;
    paint.bumpScale = 1.5;
  } else {
    const seams = hold.get(`seams|${spec.id}|${build.widebody}`, () => makeSeamTexture(kit.layout), (t) => t.dispose());
    paint.map = seams;
    paint.aoMap = seams;
    paint.aoMapIntensity = 1;
    if (metallic) {
      paint.normalMap = flakes;
      paint.normalScale.set(0.05, 0.05);
    }
  }
  const headMat = new THREE.MeshPhysicalMaterial({
    color: "#ffffff", map: lens.albedo, emissive: "#ffffff", emissiveMap: lens.emissive, emissiveIntensity: 1.2,
    roughness: 0.06, metalness: 0.2, clearcoat: 1, clearcoatRoughness: 0.02,
  });
  const tailMat = new THREE.MeshPhysicalMaterial({
    color: "#ffffff", map: lens.albedo, emissive: "#ffffff", emissiveMap: lens.emissive, emissiveIntensity: 0.6,
    roughness: 0.1, metalness: 0.0, clearcoat: 1, clearcoatRoughness: 0.03,
  });
  own.push(headMat, tailMat);

  const root = new THREE.Group();
  root.name = `car:${spec.id}`;
  const body = new THREE.Group();
  root.add(body);

  // ---- body levels
  const makeLevel = (geo: LevelGeo, high: boolean): THREE.Group => {
    const g = new THREE.Group();
    const add = (geom: THREE.BufferGeometry, m: THREE.Material, shadow = true) => {
      if (!geom.getIndex() || geom.getIndex()!.count === 0) return;
      const mesh = new THREE.Mesh(geom, m);
      mesh.castShadow = shadow;
      mesh.receiveShadow = true;
      g.add(mesh);
    };
    add(geo.paint, paint);
    add(geo.trim, trimMat);
    add(geo.glass, high ? glassHigh : glassLow, false);
    add(geo.head, headMat, false);
    add(geo.tail, tailMat, false);
    return g;
  };
  const lodDist = opts.lodDistance ?? 32;
  let bodyHigh: THREE.Group | null = null;
  let bodyLow: THREE.Group | null = null;
  if (kit.high) bodyHigh = makeLevel(kit.high, true);
  if (kit.low) bodyLow = makeLevel(kit.low, false);
  const lodNodes: THREE.LOD[] = [];
  const levelPair = (hiObj: THREE.Object3D | null, loObj: THREE.Object3D | null): THREE.Object3D => {
    if (hiObj && loObj) {
      const l = new THREE.LOD();
      l.addLevel(hiObj, 0, 0.1);
      l.addLevel(loObj, lodDist, 0.1);
      lodNodes.push(l);
      return l;
    }
    return (hiObj ?? loObj)!;
  };
  body.add(levelPair(bodyHigh, bodyLow));

  // contact shadow (grounds the car in the garage and with shadows off)
  const shadowGeo = new THREE.PlaneGeometry(c.W + 0.5, c.L + 0.6);
  shadowGeo.rotateX(-Math.PI / 2);
  own.push(shadowGeo);
  const blob = new THREE.Mesh(shadowGeo, shadowMat);
  blob.position.y = 0.012;
  blob.renderOrder = -1;
  root.add(blob);

  // ---- wheels
  const wheels: CarVisual["wheels"] = [];
  const rearWheelLocal: THREE.Vector3[] = [];
  const calCol = caliperColor(spec, build);
  const wheelGeo = (front: boolean, lod: "high" | "low") => {
    const ws = wheelSpecFor(spec, build, front, lod);
    const key = `wheel|${JSON.stringify(ws)}`;
    return hold.get(key, () => buildWheelGeometry(ws), (g) => g.dispose());
  };
  const caliperGeo = (front: boolean) => {
    const ws = wheelSpecFor(spec, build, front, "high");
    const key = `caliper|${ws.rimR}|${ws.width}|${calCol}|${front}`;
    return hold.get(key, () => buildCaliperGeometry(ws, calCol, front), (g) => g.dispose());
  };
  for (const { x, z, front, side, rotZ } of wheelMounts(c, spec, build, tune)) {
    const pivot = new THREE.Group();
    pivot.position.set(x, WHEEL_R, z);
    pivot.rotation.z = rotZ;
    const spin = new THREE.Group();
    const mk = (g: THREE.BufferGeometry) => {
      const m = new THREE.Mesh(g, wheelMat);
      m.scale.x = side;
      m.castShadow = true;
      m.receiveShadow = true;
      return m;
    };
    const hiW = levels.includes("high") ? mk(wheelGeo(front, "high")) : null;
    const loW = levels.includes("low") ? mk(wheelGeo(front, "low")) : null;
    spin.add(levelPair(hiW, loW));
    pivot.add(spin);
    if (levels.includes("high")) {
      const cal = new THREE.Mesh(caliperGeo(front), wheelMat);
      cal.scale.x = side;
      if (loW) {
        const l = new THREE.LOD();
        l.addLevel(cal, 0, 0.1);
        l.addLevel(new THREE.Object3D(), lodDist, 0.1);
        lodNodes.push(l);
        pivot.add(l);
      } else pivot.add(cal);
    }
    root.add(pivot);
    wheels.push({ pivot, spin, front, side });
    if (!front) rearWheelLocal.push(new THREE.Vector3(pivot.position.x, 0.02, z));
  }

  // ---- ride height relative to the wheels
  const pose = bodyPose(spec, build, tune);
  body.userData.baseY = pose.y;
  body.userData.basePitch = pose.pitch;
  body.position.y = body.userData.baseY;
  body.rotation.x = body.userData.basePitch;

  // ---- statistics
  const stat = (lod: "high" | "low", geo: LevelGeo | null): LevelStats | null => {
    if (!geo) return null;
    let tris = 0;
    let calls = 1; // contact shadow
    for (const g of Object.values(geo)) {
      const n = g.getIndex()?.count ?? 0;
      if (n > 0) {
        tris += n / 3;
        calls++;
      }
    }
    tris += 2;
    for (const front of [true, false]) {
      tris += ((wheelGeo(front, lod).getIndex()?.count ?? 0) / 3) * 2;
      calls += 2;
      if (lod === "high") {
        tris += ((caliperGeo(front).getIndex()?.count ?? 0) / 3) * 2;
        calls += 2;
      }
    }
    return { triangles: Math.round(tris), drawCalls: calls };
  };
  const stats = { high: stat("high", kit.high), low: stat("low", kit.low) };
  root.userData.carStats = stats;

  return {
    root, body, wheels,
    exhaustLocal: kit.exhaustLocal.map((v) => v.clone()),
    headPos: kit.headPos.clone(),
    tailMat, headMat, paint, rearWheelLocal, stats,
    dispose() {
      own.forEach((d) => d.dispose());
      hold.releaseAll();
      root.removeFromParent();
    },
  };
}

/* ---------------------------------------------------------- traffic (BUG-14) */

export interface TrafficVisualOpts {
  /** hide the whole car beyond this camera distance, m (default 160; pass the fog-visible distance) */
  cullDistance?: number;
  /** hide the contact-shadow blob beyond this distance, m */
  shadowDistance?: number;
}

/** Distance at which FogExp2 of this density is ~98.5% opaque, capped at `max`: traffic beyond it is invisible anyway. */
export function fogCullDistance(density: number, max = 160): number {
  return density > 0 ? Math.min(max, 2.05 / density) : max;
}

interface TrafficKit {
  geo: THREE.BufferGeometry;
  layout: BodyLayout;
  exhaustLocal: THREE.Vector3[];
  headPos: THREE.Vector3;
  rearWheelLocal: THREE.Vector3[];
  stats: LevelStats;
}

/**
 * Low-LOD body + trim + glass + lamps + 4 static wheels merged into ONE indexed geometry with a per-vertex `aRegion`
 * (see trafficMaterial.ts). Built once per (model, body kit) and shared by every traffic car of that model.
 */
function buildTrafficKit(c: BodyCtx, spec: CarSpec, build: Build, tune: Tune): TrafficKit {
  const kit = buildKit(c, build, ["low"]);
  const low = kit.low!;
  const gb = new GeoBuilder();
  const region: number[] = [];
  const put = (g: THREE.BufferGeometry, m: THREE.Matrix4, r: Region, keepColor: boolean) => {
    if (!g.getIndex() || g.getIndex()!.count === 0) return;
    const n0 = gb.vertexCount;
    gb.add(g, m, keepColor ? {} : { color: 0xffffff });
    for (let i = n0; i < gb.vertexCount; i++) region.push(r);
  };
  const pose = bodyPose(spec, build, tune);
  const bodyM = new THREE.Matrix4().compose(new THREE.Vector3(0, pose.y, 0), new THREE.Quaternion().setFromEuler(new THREE.Euler(pose.pitch, 0, 0)), new THREE.Vector3(1, 1, 1));
  // only trim/wheels use vertex colours in the full car; the rest is white so the region shader decides
  put(low.paint, bodyM, Region.Paint, false);
  put(low.trim, bodyM, Region.Trim, true);
  put(low.glass, bodyM, Region.Glass, false);
  put(low.head, bodyM, Region.Head, false);
  put(low.tail, bodyM, Region.Tail, false);
  const wheelGeos = new Map<boolean, THREE.BufferGeometry>();
  const rearWheelLocal: THREE.Vector3[] = [];
  for (const w of wheelMounts(c, spec, build, tune)) {
    let g = wheelGeos.get(w.front);
    if (!g) wheelGeos.set(w.front, (g = buildWheelGeometry(wheelSpecFor(spec, build, w.front, "low"))));
    // pivot (position + camber) × mesh mirror (scale.x = side); GeoBuilder fixes the winding of mirrored copies
    const m = new THREE.Matrix4().makeTranslation(w.x, WHEEL_R, w.z)
      .multiply(new THREE.Matrix4().makeRotationZ(w.rotZ))
      .multiply(new THREE.Matrix4().makeScale(w.side, 1, 1));
    put(g, m, Region.Wheel, true);
    if (!w.front) rearWheelLocal.push(new THREE.Vector3(w.x, 0.02, w.z));
  }
  wheelGeos.forEach((g) => g.dispose());
  const geo = gb.build();
  geo.setAttribute("aRegion", new THREE.Uint8BufferAttribute(region, 1));
  disposeLevel(low);
  return {
    geo, layout: kit.layout, exhaustLocal: kit.exhaustLocal, headPos: kit.headPos, rearWheelLocal,
    stats: { triangles: Math.round(gb.triCount + 2), drawCalls: 2 },
  };
}

/**
 * Cheap visual for AI traffic: 1 draw call for the whole car + 1 for the contact shadow (near cars only), vs 9–14 for
 * `buildCarVisual(..., { lod: "low" })` and ~50 for "high". Geometry is shared per model, the material program is
 * shared by all traffic; paint colour and lamp brightness are per car. Wheels are baked in (they don't spin) and
 * `wheels` is empty. The player car never uses this path.
 */
export function buildTrafficVisual(spec: CarSpec, build: Build, tune: Tune, color: string, opts: TrafficVisualOpts = {}): CarVisual {
  const hold = new Holder();
  const own: { dispose(): void }[] = [];
  const style = styleFor(spec, build);
  const c = makeBodyCtx(spec, build, style);
  const tk = hold.get(`traffic|${kitKeyFor(spec, build, ["low"])}|${build.wheels}|${build.suspension}|${tune.camberF}|${tune.camberR}|${tune.heightF}|${tune.heightR}`,
    () => buildTrafficKit(c, spec, build, tune), (k) => k.geo.dispose());
  const trimAtlas = hold.get<PbrAtlas>("trimAtlas", makeTrimAtlas, (a) => a.dispose());
  const wheelAtlas = hold.get<PbrAtlas>("wheelAtlas", makeWheelAtlas, (a) => a.dispose());
  const lens = hold.get<LensAtlas>("lensAtlas", makeLensAtlas, (a) => a.dispose());
  const shadowTex = hold.get("contactShadow", makeContactShadow, (t) => t.dispose());
  const seams = hold.get(`seams|${spec.id}|${build.widebody}`, () => makeSeamTexture(tk.layout), (t) => t.dispose());
  const shadowMat = hold.get("mat|shadow", () => new THREE.MeshBasicMaterial({
    map: shadowTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, toneMapped: false,
  }), (m) => m.dispose());
  const shadowGeo = hold.get(`shadowGeo|${c.W}|${c.L}`, () => {
    const g = new THREE.PlaneGeometry(c.W + 0.5, c.L + 0.6);
    g.rotateX(-Math.PI / 2);
    return g;
  }, (g) => g.dispose());

  // lamp brightness holders: callers drive them exactly like the full car's head/tail materials
  const headMat = new THREE.MeshStandardMaterial({ emissiveIntensity: 1.2 });
  const tailMat = new THREE.MeshStandardMaterial({ emissiveIntensity: 0.6 });
  const metallic = isMetallic(color);
  const mat = makeTrafficMaterial({
    paint: clampPaint(new THREE.Color(color)),
    // no clearcoat layer here: slightly glossier base to keep the lacquer highlight
    paintRough: metallic ? 0.28 : 0.16, paintMetal: metallic ? 0.55 : 0.02,
    seams, trim: trimAtlas, wheel: wheelAtlas, lens, lamps: { head: headMat, tail: tailMat },
  });
  own.push(headMat, tailMat, mat);

  const root = new THREE.Group();
  root.name = `traffic:${spec.id}`;
  // distance culling via THREE.LOD: the renderer updates it from the camera every frame, no per-frame game code.
  // root (moved by the session) → cull LOD → content | nothing beyond `cullDistance`
  const content = new THREE.Group();
  const cull = new THREE.LOD();
  cull.addLevel(content, 0, 0.05);
  cull.addLevel(new THREE.Object3D(), opts.cullDistance ?? 160, 0.05);
  root.add(cull);
  const body = new THREE.Group();
  body.userData.baseY = 0;
  body.userData.basePitch = 0;
  content.add(body);
  const mesh = new THREE.Mesh(tk.geo, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  body.add(mesh);
  const blob = new THREE.Mesh(shadowGeo, shadowMat);
  blob.position.y = 0.012;
  blob.renderOrder = -1;
  const shadowLod = new THREE.LOD();
  shadowLod.addLevel(blob, 0, 0.1);
  shadowLod.addLevel(new THREE.Object3D(), opts.shadowDistance ?? 60, 0.1);
  content.add(shadowLod);

  return {
    root, body, wheels: [], merged: true,
    exhaustLocal: tk.exhaustLocal.map((v) => v.clone()),
    headPos: tk.headPos.clone(),
    tailMat, headMat, paint: mat, rearWheelLocal: tk.rearWheelLocal.map((v) => v.clone()),
    stats: { high: null, low: tk.stats },
    dispose() {
      own.forEach((d) => d.dispose());
      hold.releaseAll();
      root.removeFromParent();
    },
  };
}

export function updateCarVisual(v: CarVisual, s: CarState, dt: number, rollStiff: number, braking: boolean): void {
  v.root.position.set(s.x, 0, s.z);
  v.root.rotation.y = s.yaw;
  const k = 0.016 / Math.max(0.3, rollStiff);
  const rollT = THREE.MathUtils.clamp(s.ay * k, -0.09, 0.09);
  const pitchT = THREE.MathUtils.clamp(-s.ax * k * 0.7, -0.05, 0.05);
  v.body.rotation.z += (rollT - v.body.rotation.z) * Math.min(1, dt * 8);
  v.body.rotation.x += (v.body.userData.basePitch + pitchT - v.body.rotation.x) * Math.min(1, dt * 8);
  const u = s.vx * Math.sin(s.yaw) + s.vz * Math.cos(s.yaw);
  for (const w of v.wheels) {
    if (w.front) w.pivot.rotation.y = s.delta;
    const omega = w.front ? u / WHEEL_R : w.side > 0 ? s.wL : s.wR;
    w.spin.rotation.x += omega * dt;
  }
  v.tailMat.emissiveIntensity = braking ? 3 : 0.6;
}
