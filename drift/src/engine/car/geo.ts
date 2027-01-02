import * as THREE from "three";

/** UV rectangle inside an atlas: [u0, v0, u1, v1]. */
export type UvRect = readonly [number, number, number, number];

export interface AddOpts {
  /** Vertex colour (linear). Default white. */
  color?: THREE.ColorRepresentation;
  /** Remap the source UVs (0..1) into this atlas rectangle. */
  uvRect?: UvRect;
  /** Give every vertex this UV (atlas palette cell). */
  uv?: readonly [number, number];
  /** Reverse triangle winding (and flip normals). */
  flip?: boolean;
}

const _p = new THREE.Vector3();
const _n = new THREE.Vector3();
const _nm = new THREE.Matrix3();
const _c = new THREE.Color();

/**
 * Accumulates triangles for one material, then emits a single BufferGeometry.
 * Everything that shares a material is merged here so a car stays at a handful
 * of draw calls.
 */
export class GeoBuilder {
  pos: number[] = [];
  nor: number[] = [];
  uvs: number[] = [];
  col: number[] = [];
  idx: number[] = [];

  get vertexCount(): number {
    return this.pos.length / 3;
  }

  get triCount(): number {
    return this.idx.length / 3;
  }

  vertex(px: number, py: number, pz: number, nx: number, ny: number, nz: number, u: number, v: number, c: THREE.Color = WHITE): number {
    this.pos.push(px, py, pz);
    this.nor.push(nx, ny, nz);
    this.uvs.push(u, v);
    this.col.push(c.r, c.g, c.b);
    return this.pos.length / 3 - 1;
  }

  tri(a: number, b: number, c: number): void {
    this.idx.push(a, b, c);
  }

  quad(a: number, b: number, c: number, d: number): void {
    this.idx.push(a, b, c, a, c, d);
  }

  /** Append any three.js geometry, transformed by `m`. */
  add(geo: THREE.BufferGeometry, m: THREE.Matrix4 | null, o: AddOpts = {}): void {
    const pa = geo.getAttribute("position");
    let na = geo.getAttribute("normal");
    if (!na) {
      geo.computeVertexNormals();
      na = geo.getAttribute("normal");
    }
    const ua = geo.getAttribute("uv");
    const ca = geo.getAttribute("color");
    const mm = m ?? new THREE.Matrix4();
    _nm.getNormalMatrix(mm);
    const mirrored = mm.determinant() < 0;
    const flip = !!o.flip !== mirrored;
    const base = this.vertexCount;
    const col = _c.set(o.color ?? 0xffffff);
    for (let i = 0; i < pa.count; i++) {
      _p.fromBufferAttribute(pa, i).applyMatrix4(mm);
      _n.fromBufferAttribute(na, i).applyMatrix3(_nm).normalize();
      if (o.flip) _n.negate();
      let u = 0.5;
      let v = 0.5;
      if (o.uv) [u, v] = o.uv;
      else if (ua) {
        u = ua.getX(i);
        v = ua.getY(i);
        if (o.uvRect) {
          u = o.uvRect[0] + (o.uvRect[2] - o.uvRect[0]) * u;
          v = o.uvRect[1] + (o.uvRect[3] - o.uvRect[1]) * v;
        }
      }
      this.pos.push(_p.x, _p.y, _p.z);
      this.nor.push(_n.x, _n.y, _n.z);
      this.uvs.push(u, v);
      if (ca && !o.color) this.col.push(ca.getX(i), ca.getY(i), ca.getZ(i));
      else this.col.push(col.r, col.g, col.b);
    }
    const index = geo.getIndex();
    const n = index ? index.count : pa.count;
    for (let i = 0; i < n; i += 3) {
      const a = index ? index.getX(i) : i;
      const b = index ? index.getX(i + 1) : i + 1;
      const c = index ? index.getX(i + 2) : i + 2;
      if (flip) this.idx.push(base + a, base + c, base + b);
      else this.idx.push(base + a, base + b, base + c);
    }
  }

  /** Append another builder's content (optionally transformed). */
  merge(other: GeoBuilder, m: THREE.Matrix4 | null = null, flip = false): void {
    const g = other.build();
    this.add(g, m, { flip });
    g.dispose();
  }

  /** Mirror everything added since `fromVertex`/`fromIndex` across x=0 and append the copy. */
  mirrorX(fromVertex: number, fromIndex: number): void {
    const vEnd = this.vertexCount;
    const iEnd = this.idx.length;
    const base = this.vertexCount;
    for (let i = fromVertex; i < vEnd; i++) {
      this.pos.push(-this.pos[i * 3], this.pos[i * 3 + 1], this.pos[i * 3 + 2]);
      this.nor.push(-this.nor[i * 3], this.nor[i * 3 + 1], this.nor[i * 3 + 2]);
      this.uvs.push(this.uvs[i * 2], this.uvs[i * 2 + 1]);
      this.col.push(this.col[i * 3], this.col[i * 3 + 1], this.col[i * 3 + 2]);
    }
    const off = base - fromVertex;
    for (let i = fromIndex; i < iEnd; i += 3) {
      this.idx.push(this.idx[i] + off, this.idx[i + 2] + off, this.idx[i + 1] + off);
    }
  }

  build(withColor = true): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(this.uvs, 2));
    if (withColor) g.setAttribute("color", new THREE.Float32BufferAttribute(this.col, 3));
    g.setIndex(this.vertexCount > 65535 ? new THREE.Uint32BufferAttribute(this.idx, 1) : new THREE.Uint16BufferAttribute(this.idx, 1));
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  }
}

export const WHITE = new THREE.Color(1, 1, 1);

/** Compose a matrix from position / euler / scale in one call. */
export function mat(x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1): THREE.Matrix4 {
  return new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
    new THREE.Vector3(sx, sy, sz),
  );
}

/** Matrix that places a unit object so its local +Y runs from a to b (for tubes/struts). */
export function between(a: THREE.Vector3, b: THREE.Vector3, sx = 1, sz = 1): THREE.Matrix4 {
  const d = b.clone().sub(a);
  const len = d.length();
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
  return new THREE.Matrix4().compose(a.clone().lerp(b, 0.5), q, new THREE.Vector3(sx, len, sz));
}

/**
 * Monotone cubic (Fritsch–Carlson) interpolation through knots [x, y].
 * Never overshoots, so profile lines stay clean around sharp transitions.
 */
export function monotone(knots: readonly (readonly [number, number])[]): (x: number) => number {
  const n = knots.length;
  const xs = knots.map((k) => k[0]);
  const ys = knots.map((k) => k[1]);
  const d: number[] = [];
  const m: number[] = new Array(n).fill(0);
  for (let i = 0; i < n - 1; i++) d.push((ys[i + 1] - ys[i]) / Math.max(1e-6, xs[i + 1] - xs[i]));
  m[0] = d[0];
  m[n - 1] = d[n - 2];
  for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2;
  for (let i = 0; i < n - 1; i++) {
    if (d[i] === 0) {
      m[i] = 0;
      m[i + 1] = 0;
      continue;
    }
    const a = m[i] / d[i];
    const b = m[i + 1] / d[i];
    const h = a * a + b * b;
    if (h > 9) {
      const t = 3 / Math.sqrt(h);
      m[i] = t * a * d[i];
      m[i + 1] = t * b * d[i];
    }
  }
  return (x: number) => {
    if (x <= xs[0]) return ys[0];
    if (x >= xs[n - 1]) return ys[n - 1];
    let i = 0;
    while (i < n - 2 && x > xs[i + 1]) i++;
    const h = xs[i + 1] - xs[i];
    const t = (x - xs[i]) / h;
    const t2 = t * t;
    const t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * ys[i] + (t3 - 2 * t2 + t) * h * m[i] + (-2 * t3 + 3 * t2) * ys[i + 1] + (t3 - t2) * h * m[i + 1];
  };
}

export function smoothstep(a: number, b: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/** Deterministic PRNG (mulberry32). */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Sample a closed convex outline: rounded rectangle centred at (cx, cy). */
export function roundedRect(cx: number, cy: number, w: number, h: number, r: number, seg = 4, skew = 0): THREE.Vector2[] {
  const out: THREE.Vector2[] = [];
  const rr = Math.min(r, w / 2 - 1e-4, h / 2 - 1e-4);
  const corners: [number, number, number][] = [
    [cx + w / 2 - rr, cy + h / 2 - rr, 0],
    [cx - w / 2 + rr, cy + h / 2 - rr, Math.PI / 2],
    [cx - w / 2 + rr, cy - h / 2 + rr, Math.PI],
    [cx + w / 2 - rr, cy - h / 2 + rr, (3 * Math.PI) / 2],
  ];
  for (const [x, y, a0] of corners) {
    for (let i = 0; i <= seg; i++) {
      const a = a0 + (i / seg) * (Math.PI / 2);
      const px = x + Math.cos(a) * rr;
      const py = y + Math.sin(a) * rr;
      out.push(new THREE.Vector2(px + (py - cy) * skew, py));
    }
  }
  return out;
}

export function ellipse(cx: number, cy: number, rx: number, ry: number, seg = 24): THREE.Vector2[] {
  const out: THREE.Vector2[] = [];
  for (let i = 0; i < seg; i++) {
    const a = (i / seg) * Math.PI * 2;
    out.push(new THREE.Vector2(cx + Math.cos(a) * rx, cy + Math.sin(a) * ry));
  }
  return out;
}

/** Convex polygon with each corner rounded by `r` (in polygon units). */
export function roundedPoly(pts: [number, number][], r: number, seg = 3): THREE.Vector2[] {
  const out: THREE.Vector2[] = [];
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const p = new THREE.Vector2(...pts[i]);
    const a = new THREE.Vector2(...pts[(i + n - 1) % n]);
    const b = new THREE.Vector2(...pts[(i + 1) % n]);
    const da = a.clone().sub(p);
    const db = b.clone().sub(p);
    const rr = Math.min(r, da.length() * 0.45, db.length() * 0.45);
    const p0 = p.clone().add(da.normalize().multiplyScalar(rr));
    const p1 = p.clone().add(db.normalize().multiplyScalar(rr));
    for (let k = 0; k <= seg; k++) {
      const t = k / seg;
      // quadratic bezier p0 -> p -> p1
      const x = (1 - t) * (1 - t) * p0.x + 2 * (1 - t) * t * p.x + t * t * p1.x;
      const y = (1 - t) * (1 - t) * p0.y + 2 * (1 - t) * t * p.y + t * t * p1.y;
      out.push(new THREE.Vector2(x, y));
    }
  }
  // ensure counter-clockwise
  let area = 0;
  for (let i = 0; i < out.length; i++) {
    const a = out[i];
    const b = out[(i + 1) % out.length];
    area += a.x * b.y - b.x * a.y;
  }
  if (area < 0) out.reverse();
  return out;
}
