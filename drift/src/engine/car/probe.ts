import * as THREE from "three";
import type { GeoBuilder, UvRect } from "./geo";

/**
 * Projection view of the body shell. The shell is rasterised into a small
 * depth grid along one axis, so details (lights, handles, grilles) can be
 * draped onto the curved surface without raycasting.
 *
 * front: plane (x, y), depth +z    rear: (x, y), depth -z
 * side:  plane (z, y), depth +x    top:  (x, z), depth +y
 */
export type View = "front" | "rear" | "side" | "top";

interface Axes {
  a: (p: THREE.Vector3) => number;
  b: (p: THREE.Vector3) => number;
  d: (p: THREE.Vector3) => number;
  /** compose a world point from (a, b, depth) */
  out: (a: number, b: number, d: number, o: THREE.Vector3) => THREE.Vector3;
  /** rotate a normal into view-space sign convention (only depth axis flips) */
}

const AXES: Record<View, Axes> = {
  front: { a: (p) => p.x, b: (p) => p.y, d: (p) => p.z, out: (a, b, d, o) => o.set(a, b, d) },
  rear: { a: (p) => p.x, b: (p) => p.y, d: (p) => -p.z, out: (a, b, d, o) => o.set(a, b, -d) },
  side: { a: (p) => p.z, b: (p) => p.y, d: (p) => p.x, out: (a, b, d, o) => o.set(d, b, a) },
  top: { a: (p) => p.x, b: (p) => p.z, d: (p) => p.y, out: (a, b, d, o) => o.set(a, d, b) },
};

export class ProbeView {
  readonly depth: Float32Array;
  readonly nrm: Float32Array;
  constructor(
    readonly view: View,
    readonly a0: number,
    readonly b0: number,
    readonly cell: number,
    readonly na: number,
    readonly nb: number,
  ) {
    this.depth = new Float32Array(na * nb).fill(-Infinity);
    this.nrm = new Float32Array(na * nb * 3);
  }

  private idx(ia: number, ib: number): number {
    return ib * this.na + ia;
  }

  raster(p: Float32Array | number[], n: Float32Array | number[], tris: Uint32Array | number[]): void {
    const ax = AXES[this.view];
    const v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    const nn = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    for (let t = 0; t < tris.length; t += 3) {
      for (let k = 0; k < 3; k++) {
        const i = tris[t + k];
        v[k].set(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]);
        nn[k].set(n[i * 3], n[i * 3 + 1], n[i * 3 + 2]);
      }
      const A = v.map((q) => (ax.a(q) - this.a0) / this.cell);
      const B = v.map((q) => (ax.b(q) - this.b0) / this.cell);
      const D = v.map((q) => ax.d(q));
      const det = (B[1] - B[2]) * (A[0] - A[2]) + (A[2] - A[1]) * (B[0] - B[2]);
      if (Math.abs(det) < 1e-9) continue;
      const ia0 = Math.max(0, Math.floor(Math.min(...A)));
      const ia1 = Math.min(this.na - 1, Math.ceil(Math.max(...A)));
      const ib0 = Math.max(0, Math.floor(Math.min(...B)));
      const ib1 = Math.min(this.nb - 1, Math.ceil(Math.max(...B)));
      for (let ib = ib0; ib <= ib1; ib++) {
        for (let ia = ia0; ia <= ia1; ia++) {
          const w0 = ((B[1] - B[2]) * (ia - A[2]) + (A[2] - A[1]) * (ib - B[2])) / det;
          const w1 = ((B[2] - B[0]) * (ia - A[2]) + (A[0] - A[2]) * (ib - B[2])) / det;
          const w2 = 1 - w0 - w1;
          if (w0 < -1e-4 || w1 < -1e-4 || w2 < -1e-4) continue;
          const d = w0 * D[0] + w1 * D[1] + w2 * D[2];
          const id = this.idx(ia, ib);
          if (d <= this.depth[id]) continue;
          this.depth[id] = d;
          this.nrm[id * 3] = w0 * nn[0].x + w1 * nn[1].x + w2 * nn[2].x;
          this.nrm[id * 3 + 1] = w0 * nn[0].y + w1 * nn[1].y + w2 * nn[2].y;
          this.nrm[id * 3 + 2] = w0 * nn[0].z + w1 * nn[1].z + w2 * nn[2].z;
        }
      }
    }
  }

  /** Bilinear depth and normal at view coords; returns false outside the silhouette. */
  sample(a: number, b: number, outP: THREE.Vector3, outN: THREE.Vector3): boolean {
    const fa = (a - this.a0) / this.cell;
    const fb = (b - this.b0) / this.cell;
    const ia = Math.floor(fa);
    const ib = Math.floor(fb);
    const ta = fa - ia;
    const tb = fb - ib;
    let wsum = 0;
    let d = 0;
    outN.set(0, 0, 0);
    for (let k = 0; k < 4; k++) {
      const ja = ia + (k & 1);
      const jb = ib + (k >> 1);
      if (ja < 0 || jb < 0 || ja >= this.na || jb >= this.nb) continue;
      const id = this.idx(ja, jb);
      const dd = this.depth[id];
      if (!Number.isFinite(dd)) continue;
      const w = (k & 1 ? ta : 1 - ta) * (k >> 1 ? tb : 1 - tb) + 1e-6;
      wsum += w;
      d += dd * w;
      outN.x += this.nrm[id * 3] * w;
      outN.y += this.nrm[id * 3 + 1] * w;
      outN.z += this.nrm[id * 3 + 2] * w;
    }
    if (wsum < 1e-5) return false;
    d /= wsum;
    outN.normalize();
    AXES[this.view].out(a, b, d, outP);
    return true;
  }

  /** Depth only (NaN outside). */
  depthAt(a: number, b: number): number {
    const p = new THREE.Vector3();
    const n = new THREE.Vector3();
    if (!this.sample(a, b, p, n)) return NaN;
    return AXES[this.view].d(p);
  }
}

export interface Probe {
  front: ProbeView;
  rear: ProbeView;
  side: ProbeView;
  top: ProbeView;
}

export function buildProbe(p: Float32Array | number[], n: Float32Array | number[], tris: number[], L: number, W: number, H: number, cell = 0.012): Probe {
  const hw = W / 2 + 0.2;
  const hl = L / 2 + 0.1;
  const mk = (view: View, a0: number, a1: number, b0: number, b1: number) => {
    const pv = new ProbeView(view, a0, b0, cell, Math.ceil((a1 - a0) / cell) + 1, Math.ceil((b1 - b0) / cell) + 1);
    pv.raster(p, n, tris);
    return pv;
  };
  // the side view only needs the right half
  const right: number[] = [];
  for (let t = 0; t < tris.length; t += 3) {
    const cx = p[tris[t] * 3] + p[tris[t + 1] * 3] + p[tris[t + 2] * 3];
    if (cx > 0) right.push(tris[t], tris[t + 1], tris[t + 2]);
  }
  const side = new ProbeView("side", -hl, 0, cell, Math.ceil((2 * hl) / cell) + 1, Math.ceil((H + 0.2) / cell) + 1);
  side.raster(p, n, right);
  return {
    front: mk("front", -hw, hw, 0, H + 0.2),
    rear: mk("rear", -hw, hw, 0, H + 0.2),
    side,
    top: mk("top", -hw, hw, -hl, hl),
  };
}

const _p = new THREE.Vector3();
const _n = new THREE.Vector3();

export interface PatchOpts {
  /** distance above the surface */
  offset: number;
  /** depth of the bezel wall going back into the surface (0 = none) */
  wall?: number;
  /** atlas rectangle the outline bbox maps into, or a fixed palette UV */
  uvRect?: UvRect;
  uv?: readonly [number, number];
  color?: THREE.Color;
  rings?: number;
  /** push the patch centre further out (lens dome) */
  dome?: number;
  /** mirror across x = 0 as well */
  mirror?: boolean;
  /** flip the texture horizontally (rear view is seen mirrored) */
  flipU?: boolean;
}

/**
 * Drape a convex outline (in the view's 2D coordinates) onto the body.
 * Returns false if part of the outline falls outside the silhouette.
 */
export function patch(pv: ProbeView, outline: THREE.Vector2[], gb: GeoBuilder, o: PatchOpts): boolean {
  const rings = o.rings ?? 3;
  const n = outline.length;
  const c = new THREE.Vector2();
  outline.forEach((q) => c.add(q));
  c.divideScalar(n);
  let a0 = Infinity;
  let a1 = -Infinity;
  let b0 = Infinity;
  let b1 = -Infinity;
  for (const q of outline) {
    a0 = Math.min(a0, q.x);
    a1 = Math.max(a1, q.x);
    b0 = Math.min(b0, q.y);
    b1 = Math.max(b1, q.y);
  }
  const startV = gb.vertexCount;
  const startI = gb.idx.length;
  const ringIdx: number[][] = [];
  const pt = new THREE.Vector2();
  // view orientation flips the parametrisation handedness for some views
  for (let r = 0; r <= rings; r++) {
    const k = r / rings;
    const row: number[] = [];
    const cnt = r === 0 ? 1 : n;
    for (let i = 0; i < cnt; i++) {
      if (r === 0) pt.copy(c);
      else pt.copy(c).lerp(outline[i], k);
      if (!pv.sample(pt.x, pt.y, _p, _n)) {
        gb.pos.length = startV * 3;
        gb.nor.length = startV * 3;
        gb.uvs.length = startV * 2;
        gb.col.length = startV * 3;
        gb.idx.length = startI;
        return false;
      }
      const off = o.offset + (o.dome ?? 0) * (1 - k * k);
      _p.addScaledVector(_n, off);
      const uu0 = (pt.x - a0) / Math.max(1e-6, a1 - a0);
      const uu = (o.flipU ?? pv.view === "rear") ? 1 - uu0 : uu0;
      const vv = (pt.y - b0) / Math.max(1e-6, b1 - b0);
      let u = 0.5;
      let v = 0.5;
      if (o.uv) [u, v] = o.uv;
      else if (o.uvRect) {
        u = o.uvRect[0] + (o.uvRect[2] - o.uvRect[0]) * uu;
        v = o.uvRect[1] + (o.uvRect[3] - o.uvRect[1]) * vv;
      }
      row.push(gb.vertex(_p.x, _p.y, _p.z, _n.x, _n.y, _n.z, u, v, o.color));
    }
    ringIdx.push(row);
  }
  for (let r = 0; r < rings; r++) {
    const A = ringIdx[r];
    const B = ringIdx[r + 1];
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      if (r === 0) gb.tri(A[0], B[i], B[j]);
      else gb.quad(A[i], B[i], B[j], A[j]);
    }
  }
  if (o.wall && o.wall > 0) {
    const outer = ringIdx[rings];
    const base: number[] = [];
    for (let i = 0; i < n; i++) {
      const vi = outer[i];
      const nx = gb.nor[vi * 3];
      const ny = gb.nor[vi * 3 + 1];
      const nz = gb.nor[vi * 3 + 2];
      // wall normal: outward in the outline plane
      const px = gb.pos[vi * 3] - nx * o.wall;
      const py = gb.pos[vi * 3 + 1] - ny * o.wall;
      const pz = gb.pos[vi * 3 + 2] - nz * o.wall;
      const u = gb.uvs[vi * 2];
      const v = gb.uvs[vi * 2 + 1];
      base.push(gb.vertex(px, py, pz, nx, ny, nz, u, v, o.color));
    }
    // compute rough outward normals for wall vertices: from centre to rim
    const centre = ringIdx[0][0];
    const cx = gb.pos[centre * 3];
    const cy = gb.pos[centre * 3 + 1];
    const cz = gb.pos[centre * 3 + 2];
    const top: number[] = [];
    for (let i = 0; i < n; i++) {
      const vi = outer[i];
      const dx = gb.pos[vi * 3] - cx;
      const dy = gb.pos[vi * 3 + 1] - cy;
      const dz = gb.pos[vi * 3 + 2] - cz;
      const l = Math.hypot(dx, dy, dz) || 1;
      top.push(gb.vertex(gb.pos[vi * 3], gb.pos[vi * 3 + 1], gb.pos[vi * 3 + 2], dx / l, dy / l, dz / l, gb.uvs[vi * 2], gb.uvs[vi * 2 + 1], o.color));
      const bi = base[i];
      gb.nor[bi * 3] = dx / l;
      gb.nor[bi * 3 + 1] = dy / l;
      gb.nor[bi * 3 + 2] = dz / l;
    }
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      gb.quad(top[i], base[i], base[j], top[j]);
    }
  }
  // make the triangles face along the surface normal
  fixWinding(gb, startV, startI);
  if (o.mirror) gb.mirrorX(startV, startI);
  return true;
}

/** Flip triangles in [fromIndex..] whose geometric normal opposes their vertex normals. */
export function fixWinding(gb: GeoBuilder, _fromV: number, fromIndex: number): void {
  const P = gb.pos;
  const N = gb.nor;
  for (let i = fromIndex; i < gb.idx.length; i += 3) {
    const a = gb.idx[i];
    const b = gb.idx[i + 1];
    const c = gb.idx[i + 2];
    const ux = P[b * 3] - P[a * 3];
    const uy = P[b * 3 + 1] - P[a * 3 + 1];
    const uz = P[b * 3 + 2] - P[a * 3 + 2];
    const vx = P[c * 3] - P[a * 3];
    const vy = P[c * 3 + 1] - P[a * 3 + 1];
    const vz = P[c * 3 + 2] - P[a * 3 + 2];
    const fx = uy * vz - uz * vy;
    const fy = uz * vx - ux * vz;
    const fz = ux * vy - uy * vx;
    const nx = N[a * 3] + N[b * 3] + N[c * 3];
    const ny = N[a * 3 + 1] + N[b * 3 + 1] + N[c * 3 + 1];
    const nz = N[a * 3 + 2] + N[b * 3 + 2] + N[c * 3 + 2];
    if (fx * nx + fy * ny + fz * nz < 0) {
      gb.idx[i + 1] = c;
      gb.idx[i + 2] = b;
    }
  }
}
