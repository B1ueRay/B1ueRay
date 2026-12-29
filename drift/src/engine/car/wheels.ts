import * as THREE from "three";
import { GeoBuilder, mat, type UvRect } from "./geo";
import { WHEEL } from "./textures";
import type { RimStyle } from "./styles";
import { WHEEL_R } from "./body";
import { fixWinding } from "./probe";

export interface WheelSpec {
  style: RimStyle;
  width: number;
  rimR: number;
  rimColor: string;
  lip: "polished" | "paint";
  /** tread band of the wheel atlas (compound) */
  band: number;
  lod: "high" | "low";
}

type Prof = [number, number][]; // (r, x)

/**
 * Lathe around the x axis with hard edges between profile segments
 * (machined look). uvFn maps (r, x, angle, segIndex) to an atlas UV.
 */
function lathe(gb: GeoBuilder, prof: Prof, segs: number, uv: (r: number, x: number, a: number) => [number, number], color?: THREE.Color, smooth = false): void {
  const n = prof.length;
  // per-point normals in the (r, x) plane
  const segN: [number, number][] = [];
  for (let i = 0; i < n - 1; i++) {
    const dr = prof[i + 1][0] - prof[i][0];
    const dx = prof[i + 1][1] - prof[i][1];
    const l = Math.hypot(dr, dx) || 1;
    // outward normal: rotate tangent (dr, dx) by -90° in (r, x)
    segN.push([dx / l, -dr / l]);
  }
  for (let i = 0; i < n - 1; i++) {
    const nA = smooth && i > 0 ? avg(segN[i - 1], segN[i]) : segN[i];
    const nB = smooth && i < n - 2 ? avg(segN[i], segN[i + 1]) : segN[i];
    const base = gb.vertexCount;
    for (let k = 0; k <= segs; k++) {
      const a = (k / segs) * Math.PI * 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      for (const [[r, x], [nr, nx]] of [[prof[i], nA], [prof[i + 1], nB]] as const) {
        const [u, v] = uv(r, x, a);
        gb.vertex(x, r * ca, r * sa, nx, nr * ca, nr * sa, u, v, color);
      }
    }
    for (let k = 0; k < segs; k++) {
      const a0 = base + k * 2;
      const a1 = a0 + 2;
      gb.quad(a0, a0 + 1, a1 + 1, a1);
    }
  }
}

function avg(a: [number, number], b: [number, number]): [number, number] {
  const x = a[0] + b[0];
  const y = a[1] + b[1];
  const l = Math.hypot(x, y) || 1;
  return [x / l, y / l];
}

const fixed = (c: readonly [number, number]) => () => [c[0], c[1]] as [number, number];

/** Tire: rounded carcass, tread band textured around the circumference, lettered sidewalls. */
function tire(gb: GeoBuilder, w: number, rimR: number, band: number, high: boolean): void {
  const R = WHEEL_R;
  const hw = w / 2;
  const segs = high ? 60 : 18;
  const repeats = high ? 20 : 6;
  const tr: UvRect = WHEEL.tread(band);
  const side = WHEEL.side;
  const sideUv = (r: number, _x: number, a: number): [number, number] => {
    const k = 0.55 + (0.45 * (r - rimR)) / (R - rimR);
    return [side.cu + Math.cos(a) * side.r * k, side.cv + Math.sin(a) * side.r * k];
  };
  const bulge = 0.012;
  const shoulder = high ? 4 : 2;
  // sidewalls (inner then outer), smooth carcass
  for (const sgn of [-1, 1]) {
    const prof: Prof = [];
    const steps = high ? 6 : 2;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const r = rimR + 0.004 + (R - 0.03 - rimR) * t;
      const x = sgn * (hw - 0.008 + bulge * Math.sin(Math.PI * Math.min(1, t * 1.15)));
      prof.push([r, x]);
    }
    for (let i = 1; i <= shoulder; i++) {
      const a = (i / shoulder) * (Math.PI / 2);
      prof.push([R - 0.03 + Math.sin(a) * 0.03, sgn * (hw - 0.008 - 0.03 + Math.cos(a) * 0.03)]);
    }
    if (sgn > 0) prof.reverse();
    lathe(gb, prof, segs, sideUv, undefined, true);
  }
  // tread band: pattern repeats, columns duplicated at each period boundary
  const per = segs / repeats;
  const rows = high ? 4 : 1;
  const x0 = -(hw - 0.038);
  const x1 = hw - 0.038;
  for (let rep = 0; rep < repeats; rep++) {
    const base = gb.vertexCount;
    for (let k = 0; k <= per; k++) {
      const a = ((rep * per + k) / segs) * Math.PI * 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      for (let r = 0; r <= rows; r++) {
        const t = r / rows;
        const x = x0 + (x1 - x0) * t;
        const rr = R + 0.002 * (1 - Math.pow(2 * t - 1, 2));
        gb.vertex(x, rr * ca, rr * sa, 0, ca, sa, tr[0] + (tr[2] - tr[0]) * (k / per), tr[1] + (tr[3] - tr[1]) * (0.07 + 0.86 * t));
      }
    }
    for (let k = 0; k < per; k++) {
      for (let r = 0; r < rows; r++) {
        const a = base + k * (rows + 1) + r;
        const b = a + rows + 1;
        gb.quad(a, b, b + 1, a + 1);
      }
    }
  }
}

/** Outline of one spoke in the face plane, as a closed polygon (y, z) at angle `a`. */
function spokeShape(a: number, r0: number, r1: number, h0: number, h1: number, twist = 0, steps = 4): THREE.Shape {
  const d = new THREE.Vector2(Math.cos(a), Math.sin(a));
  const p = new THREE.Vector2(-d.y, d.x);
  const pts: THREE.Vector2[] = [];
  const at = (r: number, side: number) => {
    const t = (r - r0) / (r1 - r0);
    const h = h0 + (h1 - h0) * t;
    const tw = twist * t * t;
    return d.clone().multiplyScalar(r).add(p.clone().multiplyScalar(side * h + tw));
  };
  for (let i = 0; i <= steps; i++) pts.push(at(r0 + ((r1 - r0) * i) / steps, -1));
  for (let i = steps; i >= 0; i--) pts.push(at(r0 + ((r1 - r0) * i) / steps, 1));
  return new THREE.Shape(pts);
}

/** Extrude a face-plane shape along +x and bend it onto the concave face. */
function faceExtrude(gb: GeoBuilder, shape: THREE.Shape, faceX: number, depth: number, concave: number, rFace: number, uv: readonly [number, number], color: THREE.Color, high: boolean, holes = false): void {
  const g = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: high,
    bevelThickness: 0.004,
    bevelSize: 0.003,
    bevelSegments: 1,
    curveSegments: holes ? (high ? 16 : 6) : 3,
  });
  // shape (x, y) → (y_world, z_world); extrude z → +x
  const pa = g.getAttribute("position");
  for (let i = 0; i < pa.count; i++) {
    const sx = pa.getX(i);
    const sy = pa.getY(i);
    const sz = pa.getZ(i);
    const r = Math.hypot(sx, sy);
    const c = concave * (1 - Math.min(1, r / rFace)) ** 1.3;
    pa.setXYZ(i, faceX + sz - depth - c, sx, sy);
  }
  g.deleteAttribute("normal");
  g.computeVertexNormals();
  gb.add(g, null, { uv, color });
  g.dispose();
}

/** Traffic / phone wheel: ~300 triangles, one draw call, same silhouette and colours. */
function buildLowWheel(ws: WheelSpec): THREE.BufferGeometry {
  const gb = new GeoBuilder();
  const R = WHEEL_R;
  const hw = ws.width / 2;
  const rimR = ws.rimR;
  const segs = 16;
  const rimCol = new THREE.Color(ws.rimColor);
  const tr = WHEEL.tread(ws.band);
  const side = WHEEL.side;
  const sideUv = (r: number, _x: number, a: number): [number, number] => {
    const k = 0.55 + (0.45 * (r - rimR)) / (R - rimR);
    return [side.cu + Math.cos(a) * side.r * k, side.cv + Math.sin(a) * side.r * k];
  };
  // carcass: inner sidewall → tread → outer sidewall
  lathe(gb, [[rimR, -hw + 0.01], [R - 0.035, -hw - 0.004], [R - 0.004, -hw + 0.02]], segs, sideUv, undefined, true);
  lathe(gb, [[R - 0.004, -hw + 0.02], [R, 0], [R - 0.004, hw - 0.02]], segs, (_r, x) => [tr[0] + (tr[2] - tr[0]) * 0.5, tr[1] + (tr[3] - tr[1]) * (0.5 + x / (2 * hw))], undefined, true);
  lathe(gb, [[R - 0.004, hw - 0.02], [R - 0.035, hw + 0.004], [rimR, hw - 0.01]], segs, sideUv, undefined, true);
  // lip + recessed face
  const faceX = hw - 0.03;
  lathe(gb, [[rimR, hw - 0.01], [rimR - 0.02, hw], [rimR - 0.03, faceX]], segs, fixed(ws.lip === "polished" ? WHEEL.lip : WHEEL.rimPaint), ws.lip === "polished" ? undefined : rimCol);
  lathe(gb, [[rimR - 0.03, faceX], [0.05, faceX - 0.01], [0, faceX - 0.008]], segs, fixed(WHEEL.hat));
  // spokes (flat, no bevel)
  const n = ws.style === "steel" ? 0 : ws.style === "mesh" || ws.style === "split" ? 6 : 5;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    faceExtrude(gb, spokeShape(a, 0.04, rimR - 0.028, 0.02, ws.style === "five" ? 0.03 : 0.018, 0, 1), faceX + 0.012, 0.014, 0.012, rimR, WHEEL.rimPaint, rimCol, false);
  }
  if (n === 0) lathe(gb, [[rimR - 0.03, faceX + 0.006], [0.0, faceX + 0.012]], segs, fixed(WHEEL.steel), rimCol);
  fixWinding(gb, 0, 0);
  return gb.build();
}

export function buildWheelGeometry(ws: WheelSpec): THREE.BufferGeometry {
  if (ws.lod === "low") return buildLowWheel(ws);
  const gb = new GeoBuilder();
  const high = ws.lod === "high";
  const w = ws.width;
  const hw = w / 2;
  const rimR = ws.rimR;
  const segs = high ? 48 : 16;
  const rimCol = new THREE.Color(ws.rimColor);
  const deep = ws.style === "mesh" || ws.style === "dish" ? (ws.style === "dish" ? 0.07 : 0.045) : ws.style === "six" ? 0.03 : 0.014;
  const faceX = hw - 0.006 - deep;
  const lipUv = ws.lip === "polished" ? WHEEL.lip : WHEEL.rimPaint;
  const lipCol = ws.lip === "polished" ? undefined : rimCol;
  tire(gb, w, rimR, ws.band, high);
  // barrel + flanges (hard-edged lathe)
  const barrel: Prof = [
    [rimR + 0.01, -hw + 0.012],
    [rimR - 0.012, -hw + 0.03],
    [rimR - 0.014, hw - 0.03],
    [rimR + 0.006, hw - 0.01],
  ];
  lathe(gb, barrel, segs, fixed(WHEEL.hat), undefined);
  // outer lip (visible ring) and the dish wall down to the face
  const lip: Prof = [
    [rimR + 0.006, hw - 0.01],
    [rimR + 0.013, hw - 0.002],
    [rimR + 0.006, hw + 0.004],
    [rimR - 0.018, hw + 0.002],
    [rimR - 0.024, hw - 0.004],
  ];
  lathe(gb, lip, segs, fixed(lipUv), lipCol);
  const dish: Prof = [
    [rimR - 0.024, hw - 0.004],
    [rimR - 0.03, faceX + 0.004],
    [rimR - 0.04, faceX],
  ];
  lathe(gb, dish, segs, fixed(ws.lip === "polished" ? WHEEL.lip : WHEEL.rimPaint), lipCol);
  // inner face of the barrel seen through the spokes (dark)
  lathe(gb, [[rimR - 0.04, faceX], [rimR - 0.045, faceX - 0.03], [rimR - 0.05, -hw + 0.05]], segs, fixed(WHEEL.hat));
  const rFace = rimR - 0.035;
  const hub = 0.062;
  const spokeD = 0.022;
  const concave = ws.style === "dish" || ws.style === "steel" ? 0.004 : ws.style === "mesh" ? 0.01 : 0.03;
  const N = { five: 5, six: 6, split: 10, mesh: 20, turbofan: 12, dish: 8, steel: 0 }[ws.style];
  const spokes = new GeoBuilder();
  if (ws.style === "steel") {
    const sh = new THREE.Shape();
    sh.absarc(0, 0, rFace + 0.005, 0, Math.PI * 2, false);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const hole = new THREE.Path();
      hole.absarc(Math.cos(a) * rFace * 0.68, Math.sin(a) * rFace * 0.68, 0.024, 0, Math.PI * 2, true);
      sh.holes.push(hole);
    }
    const hb = new THREE.Path();
    hb.absarc(0, 0, hub * 0.9, 0, Math.PI * 2, true);
    sh.holes.push(hb);
    faceExtrude(spokes, sh, faceX, 0.008, 0.02, rFace, WHEEL.steel, rimCol, high, true);
  } else if (!high) {
    const n = Math.min(N, 6);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      faceExtrude(spokes, spokeShape(a, hub * 0.8, rFace + 0.004, 0.02, ws.style === "mesh" ? 0.012 : 0.026, 0, 1), faceX, spokeD, concave, rFace, WHEEL.rimPaint, rimCol, false);
    }
  } else {
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2;
      if (ws.style === "five") {
        faceExtrude(spokes, spokeShape(a, hub * 0.85, rFace + 0.004, 0.026, 0.036), faceX, spokeD, concave, rFace, WHEEL.rimPaint, rimCol, high);
      } else if (ws.style === "six") {
        faceExtrude(spokes, spokeShape(a, hub * 0.85, rFace + 0.004, 0.017, 0.024), faceX, spokeD, concave, rFace, WHEEL.rimPaint, rimCol, high);
      } else if (ws.style === "split") {
        const pair = i % 2 ? 1 : -1;
        const base = Math.floor(i / 2) * ((Math.PI * 2) / 5);
        faceExtrude(spokes, spokeShape(base + pair * 0.11, hub * 0.95, rFace + 0.004, 0.009, 0.014, -pair * 0.012), faceX, spokeD, concave, rFace, WHEEL.rimPaint, rimCol, high);
        if (pair > 0) faceExtrude(spokes, spokeShape(base, hub * 0.85, hub * 1.9, 0.022, 0.018), faceX, spokeD, concave, rFace, WHEEL.rimPaint, rimCol, high);
      } else if (ws.style === "mesh") {
        // crossed spokes: each runs from the hub ring to the rim at an angle offset
        const k = i % 2 ? 1 : -1;
        const base = Math.floor(i / 2) * ((Math.PI * 2) / 10);
        const a0 = base;
        const a1 = base + k * 0.32;
        const p0 = new THREE.Vector2(Math.cos(a0) * hub, Math.sin(a0) * hub);
        const p1 = new THREE.Vector2(Math.cos(a1) * (rFace + 0.004), Math.sin(a1) * (rFace + 0.004));
        const dir = p1.clone().sub(p0);
        const len = dir.length();
        const ang = Math.atan2(dir.y, dir.x);
        const sh = spokeShape(0, 0, len, 0.0075, 0.006, 0, 1);
        const pts = sh.getPoints().map((q) => q.clone().rotateAround(new THREE.Vector2(), ang).add(p0));
        faceExtrude(spokes, new THREE.Shape(pts), faceX - (k > 0 ? 0.006 : 0), spokeD * 0.8, concave, rFace, WHEEL.rimPaint, rimCol, high);
      } else if (ws.style === "turbofan") {
        faceExtrude(spokes, spokeShape(a, hub * 0.9, rFace + 0.004, 0.012, 0.028, 0.05), faceX, spokeD * 0.8, concave, rFace, WHEEL.rimPaint, rimCol, high);
      } else {
        faceExtrude(spokes, spokeShape(a, hub * 0.85, rFace + 0.004, 0.013, 0.022), faceX, spokeD, concave * 0.5, rFace, WHEEL.rimPaint, rimCol, high);
      }
    }
    if (ws.style === "mesh") {
      // outer ring that the mesh spokes land on
      const ring = new THREE.Shape();
      ring.absarc(0, 0, rFace + 0.006, 0, Math.PI * 2, false);
      const h = new THREE.Path();
      h.absarc(0, 0, rFace - 0.012, 0, Math.PI * 2, true);
      ring.holes.push(h);
      faceExtrude(spokes, ring, faceX + 0.002, 0.012, 0, rFace, WHEEL.rimPaint, rimCol, high, true);
    }
  }
  gb.merge(spokes);
  // hub, centre cap, lug nuts
  const hubX = faceX - concave + spokeD * 0.5;
  lathe(gb, [[0.0, hubX + 0.018], [hub * 0.55, hubX + 0.016], [hub * 0.7, hubX + 0.008], [hub * 1.05, hubX], [hub * 1.1, hubX - 0.02]], segs, fixed(WHEEL.rimPaint), rimCol, true);
  lathe(gb, [[0, hubX + 0.0195], [hub * 0.4, hubX + 0.018]], segs, fixed(WHEEL.cap));
  if (high) {
    const nut = new THREE.CylinderGeometry(0.0085, 0.0095, 0.016, 6);
    nut.rotateZ(Math.PI / 2);
    const n = 5;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + 0.3;
      gb.add(nut, mat(hubX + 0.012, Math.cos(a) * hub * 0.72, Math.sin(a) * hub * 0.72), { uv: WHEEL.lug });
    }
    nut.dispose();
  }
  // brake disc + hat (spin with the wheel)
  const discR = rimR - 0.06;
  const discX = -hw + 0.085;
  const d = WHEEL.disc;
  const discUv = (r: number, _x: number, a: number): [number, number] => [d.cu + (Math.cos(a) * d.r * r) / discR, d.cv + (Math.sin(a) * d.r * r) / discR];
  lathe(gb, [[discR * 0.42, discX + 0.012], [discR, discX + 0.012]], segs, discUv);
  lathe(gb, [[discR, discX + 0.012], [discR, discX - 0.014]], segs, fixed(WHEEL.iron));
  lathe(gb, [[discR, discX - 0.014], [discR * 0.42, discX - 0.014]], segs, discUv);
  lathe(gb, [[discR * 0.43, discX + 0.012], [discR * 0.43, discX + 0.035], [0.0, discX + 0.036]], segs, fixed(WHEEL.hat));
  fixWinding(gb, 0, 0);
  return gb.build();
}

/** Caliper (does not spin): sits at the rear-top of the disc, outboard side +x. */
export function buildCaliperGeometry(ws: WheelSpec, color: string, front: boolean): THREE.BufferGeometry {
  const gb = new GeoBuilder();
  const hw = ws.width / 2;
  const discR = ws.rimR - 0.06;
  const discX = -hw + 0.085;
  const r0 = discR - 0.045;
  const r1 = discR + 0.012;
  const span = front ? 0.62 : 0.48;
  const mid = Math.PI * 0.62; // in the (y, z) plane: angle from +y toward -z
  const sh = new THREE.Shape();
  const steps = 8;
  const ptAt = (r: number, a: number) => new THREE.Vector2(Math.cos(a) * r, Math.sin(a) * r);
  for (let i = 0; i <= steps; i++) {
    const p = ptAt(r1, mid - span / 2 + (span * i) / steps);
    if (i === 0) sh.moveTo(p.x, p.y);
    else sh.lineTo(p.x, p.y);
  }
  for (let i = steps; i >= 0; i--) {
    const p = ptAt(r0, mid - span / 2 + (span * i) / steps);
    sh.lineTo(p.x, p.y);
  }
  const depth = front ? 0.07 : 0.055;
  const g = new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: ws.lod === "high", bevelThickness: 0.008, bevelSize: 0.007, bevelSegments: 2, curveSegments: 4 });
  const pa = g.getAttribute("position");
  for (let i = 0; i < pa.count; i++) {
    const sx = pa.getX(i);
    const sy = pa.getY(i);
    const sz = pa.getZ(i);
    // shape angle 0 = +y; positive angle toward -z (rear)
    pa.setXYZ(i, discX - depth / 2 + sz + 0.006, sx, -sy);
  }
  g.deleteAttribute("normal");
  g.computeVertexNormals();
  gb.add(g, null, { uv: WHEEL.caliper, color, flip: true });
  g.dispose();
  return gb.build();
}
