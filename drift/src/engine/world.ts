import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { SkyDome } from "./skyDome";
import type { MapData, AreaKind } from "../data/mapTypes";
import type { Weather } from "../data/world";
import * as T from "./textures";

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
  private puddles: THREE.Group = new THREE.Group();
  private cell = 20;
  private hash = new Map<string, Segment[]>();
  private gripGrid: Uint8Array;
  private gridRes = 2;
  private gridN: number;
  readonly headlight: THREE.SpotLight;
  weather!: Weather;

  constructor(readonly map: MapData, shadowMapSize: number) {
    const s = map.size;
    this.gridN = Math.ceil(s / this.gridRes);
    this.gripGrid = new Uint8Array(this.gridN * this.gridN); // 0 = грунт

    this.hemi = new THREE.HemisphereLight("#cfe3ff", "#4a4036", 0.6);
    this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight("#fff3e0", 3);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(shadowMapSize, shadowMapSize);
    const sc = this.sun.shadow.camera;
    sc.left = sc.bottom = -70;
    sc.right = sc.top = 70;
    sc.near = 1;
    sc.far = 400;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.03;
    this.scene.add(this.sun, this.sun.target);

    this.sky = new SkyDome();
    this.scene.add(this.sky.mesh);

    this.headlight = new THREE.SpotLight("#fff2d6", 0, 90, 0.55, 0.45, 1.4);
    this.scene.add(this.headlight, this.headlight.target);

    // земля
    const groundTex = T.dirtTexture();
    groundTex.repeat.set(s / 8, s / 8);
    this.grassMat = new THREE.MeshStandardMaterial({ map: groundTex, roughness: 1 });
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(s * 2.5, s * 2.5), this.grassMat);
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    this.scene.add(ground);

    this.buildAreas();
    this.buildRoads();
    this.buildBuildings();
    this.buildBarriers();
    this.buildMarkers();
    this.buildSkyline();
    this.scene.add(this.puddles);

    // фонари: делаем пул из 8 реальных источников, двигаем к ближайшим к машине
    this.lampHeadMat = new THREE.MeshStandardMaterial({ color: "#fff", emissive: "#ffd9a0", emissiveIntensity: 0 });
    this.buildLamps();
    for (let i = 0; i < 8; i++) {
      const l = new THREE.PointLight("#ffcf8a", 0, 45, 1.6);
      this.lampLights.push(l);
      this.scene.add(l);
    }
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
      parking: new THREE.MeshStandardMaterial({ map: T.parkingTexture(), roughness: 0.85 }),
      industrial: new THREE.MeshStandardMaterial({ map: T.concreteTexture(), roughness: 0.9 }),
      garages: new THREE.MeshStandardMaterial({ map: T.asphaltTexture(), roughness: 0.92, color: "#a9a59c" }),
      plaza: new THREE.MeshStandardMaterial({ map: T.concreteTexture(), roughness: 0.8 }),
      grass: new THREE.MeshStandardMaterial({ map: T.grassTexture(), roughness: 1 }),
      water: new THREE.MeshStandardMaterial({ color: "#1d3346", roughness: 0.05, metalness: 0.6 }),
    };
    this.roadMats.push(mats.parking, mats.industrial, mats.garages, mats.plaza);
    const groups: Partial<Record<AreaKind, THREE.BufferGeometry[]>> = {};
    const order: AreaKind[] = ["grass", "industrial", "garages", "plaza", "parking", "water"];
    for (const kind of order) {
      for (const a of this.map.areas.filter((x) => x.kind === kind)) {
        const y = kind === "water" ? -0.4 : 0.004 + order.indexOf(kind) * 0.002;
        (groups[kind] ??= []).push(this.polyGeo(a.pts, y, kind === "parking" ? 24 : 12));
        const id = kind === "grass" ? 3 : kind === "industrial" || kind === "plaza" ? 2 : kind === "water" ? 0 : 1;
        this.rasterize(a.pts, id);
        if (kind === "water") for (let i = 0; i < a.pts.length; i++) {
          const p = a.pts[i];
          const q = a.pts[(i + 1) % a.pts.length];
          this.addSeg({ ax: p[0], az: p[1], bx: q[0], bz: q[1] });
        }
      }
    }
    for (const [k, gs] of Object.entries(groups)) {
      if (!gs?.length) continue;
      const m = new THREE.Mesh(mergeGeometries(gs), mats[k as AreaKind]);
      m.receiveShadow = true;
      this.scene.add(m);
    }
  }

  private buildRoads(): void {
    const mat = new THREE.MeshStandardMaterial({ map: T.roadTexture(), roughness: 0.82, polygonOffset: true, polygonOffsetFactor: -1 });
    const serviceMat = new THREE.MeshStandardMaterial({ map: T.asphaltTexture(), roughness: 0.88, polygonOffset: true, polygonOffsetFactor: -1 });
    const trackMat = new THREE.MeshStandardMaterial({ map: T.dirtTexture(), roughness: 1, polygonOffset: true, polygonOffsetFactor: -1 });
    this.roadMats.push(mat, serviceMat);
    const buckets = new Map<THREE.Material, THREE.BufferGeometry[]>();
    for (const r of this.map.roads) {
      const m = r.kind === "track" ? trackMat : r.kind === "service" || r.kind === "residential" ? serviceMat : mat;
      const pos: number[] = [];
      const uv: number[] = [];
      const idx: number[] = [];
      let acc = 0;
      for (let i = 0; i < r.pts.length; i++) {
        const [x, z] = r.pts[i];
        const prev = r.pts[Math.max(0, i - 1)];
        const next = r.pts[Math.min(r.pts.length - 1, i + 1)];
        let dx = next[0] - prev[0];
        let dz = next[1] - prev[1];
        const l = Math.hypot(dx, dz) || 1;
        dx /= l;
        dz /= l;
        if (i > 0) acc += Math.hypot(x - r.pts[i - 1][0], z - r.pts[i - 1][1]);
        const nx = -dz * (r.width / 2);
        const nz = dx * (r.width / 2);
        pos.push(x + nx, 0.02, z + nz, x - nx, 0.02, z - nz);
        const v = acc / (r.width * 1.6);
        uv.push(0, v, 1, v);
        if (i > 0) {
          const b = (i - 1) * 2;
          idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
      g.setIndex(idx);
      g.computeVertexNormals();
      // нормали могут смотреть вниз — выравниваем
      const n = g.attributes.normal;
      for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 1, 0);
      let arr = buckets.get(m);
      if (!arr) buckets.set(m, (arr = []));
      arr.push(g);
      if (r.kind !== "track") this.rasterRoad(r.pts, r.width);
    }
    for (const [m, gs] of buckets) {
      const mesh = new THREE.Mesh(mergeGeometries(gs), m);
      mesh.receiveShadow = true;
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
      let arr = byKind.get(k);
      if (!arr) byKind.set(k, (arr = []));
      arr.push(g);
      for (let i = 0; i < b.pts.length; i++) {
        const p = b.pts[i];
        const q = b.pts[(i + 1) % b.pts.length];
        this.addSeg({ ax: p[0], az: p[1], bx: q[0], bz: q[1] });
      }
    }
    for (const [k, gs] of byKind) {
      const f = T.facadeTexture(k);
      const mat = new THREE.MeshStandardMaterial({ map: f.map, emissiveMap: f.emissive, emissive: "#ffffff", emissiveIntensity: 0, roughness: 0.85 });
      this.windowMats.push(mat);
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
      const m = new THREE.Mesh(mergeGeometries(geos), new THREE.MeshStandardMaterial({ map: T.concreteTexture(), roughness: 0.9 }));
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
      if (r.kind === "service" || r.kind === "track") continue;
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
    this.scene.clear();
  }

  // ---------- погода ----------
  applyWeather(w: Weather): void {
    this.weather = w;
    const elev = w.night ? -8 : w.id === "overcast" || w.id === "rain" ? 25 : 35;
    const sunDir = new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - elev), THREE.MathUtils.degToRad(140));
    const sky = new THREE.Color(w.sky);
    const grey = w.rain || w.id === "fog" || w.id === "overcast" || w.snow;
    this.sky.set({
      top: w.night ? "#020308" : grey ? sky.clone().multiplyScalar(0.8) : "#3a73c4",
      horizon: w.night ? "#0b0e18" : grey ? sky.clone().lerp(new THREE.Color("#ffffff"), 0.25) : "#cde0f2",
      ground: w.night ? "#020203" : "#4a4f55",
      sunDir,
      sunPower: w.night ? 0 : grey ? 0.15 : 3,
      haze: w.night ? 0 : grey ? 0.05 : 0.35,
    });
    this.scene.background = new THREE.Color(w.sky);
    this.scene.fog = new THREE.FogExp2(w.night ? new THREE.Color("#05070d") : grey ? sky.clone().lerp(new THREE.Color("#808890"), 0.3) : new THREE.Color("#c4d6e8"), w.fog);
    this.sun.intensity = w.sun;
    this.sun.color.set(w.night ? "#8fa8ff" : "#fff1dc");
    this.sun.position.copy(sunDir).multiplyScalar(200);
    this.hemi.intensity = w.night ? 0.12 : w.id === "clear" ? 0.7 : 0.9;
    this.hemi.color.set(w.night ? "#334466" : w.sky);
    const wet = w.surface === "wet";
    const snow = w.surface === "snow";
    for (const m of this.roadMats) {
      m.roughness = wet ? 0.18 : snow ? 0.75 : 0.85;
      m.color.set(snow ? "#e8edf2" : wet ? "#7d8186" : "#ffffff");
      m.metalness = wet ? 0.15 : 0;
    }
    this.grassMat.color.set(snow ? "#f2f6fa" : "#ffffff");
    for (const m of this.windowMats) m.emissiveIntensity = w.night ? 1.4 : 0;
    this.lampHeadMat.emissiveIntensity = w.night || w.id === "fog" ? 4 : 0;
    this.headlight.intensity = w.night ? 260 : w.id === "fog" || w.rain ? 70 : 0;
    // лужи
    this.puddles.clear();
    if (wet) {
      const mat = new THREE.MeshStandardMaterial({ color: "#20242a", roughness: 0.02, metalness: 0.9, transparent: true, opacity: 0.8, polygonOffset: true, polygonOffsetFactor: -4 });
      const g = new THREE.CircleGeometry(1, 20);
      g.rotateX(-Math.PI / 2);
      for (let i = 0; i < 160; i++) {
        const r = this.map.roads[Math.floor(Math.random() * this.map.roads.length)];
        const p = r.pts[Math.floor(Math.random() * r.pts.length)];
        const m = new THREE.Mesh(g, mat);
        m.position.set(p[0] + (Math.random() - 0.5) * r.width * 0.7, 0.03, p[1] + (Math.random() - 0.5) * 6);
        m.scale.set(1 + Math.random() * 3, 1, 1 + Math.random() * 2);
        this.puddles.add(m);
      }
    }
  }

  /** Тени и фонари следуют за машиной. */
  follow(pos: THREE.Vector3, yaw: number, headWorld: THREE.Vector3): void {
    this.sky.follow(pos);
    const off = this.sun.position.clone().normalize().multiplyScalar(150);
    this.sun.position.copy(pos).add(off);
    this.sun.target.position.copy(pos);
    if (this.weather?.night || this.weather?.id === "fog") {
      const near = this.lampPositions
        .map((p) => ({ p, d: p.distanceToSquared(pos) }))
        .sort((a, b) => a.d - b.d)
        .slice(0, this.lampLights.length);
      this.lampLights.forEach((l, i) => {
        const n = near[i];
        if (!n) { l.intensity = 0; return; }
        l.position.set(n.p.x, 7.6, n.p.z);
        l.intensity = this.weather.night ? 220 : 60;
      });
    } else this.lampLights.forEach((l) => (l.intensity = 0));
    this.headlight.position.copy(headWorld);
    this.headlight.target.position.set(pos.x + Math.sin(yaw) * 30, 0, pos.z + Math.cos(yaw) * 30);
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
