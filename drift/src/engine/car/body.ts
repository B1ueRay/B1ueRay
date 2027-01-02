import type { CarSpec } from "../../data/cars";
import type { Build } from "../../data/parts";
import { GeoBuilder, monotone, smoothstep } from "./geo";
import { buildProbe, type Probe } from "./probe";
import type { StyleDef } from "./styles";
import { TRIM, type BodyLayout, type SeamLine } from "./textures";

export const WHEEL_R = 0.31;

/** Everything about one body's proportions; shared by shell, details and wheels. */
export interface BodyCtx {
  spec: CarSpec;
  style: StyleDef;
  L: number;
  W: number;
  H: number;
  zf: number;
  axleF: number;
  axleR: number;
  archR: number;
  wide: boolean;
  flare: number;
  zAt(s: number): number;
  sAt(z: number): number;
  top(z: number): number;
  belt(z: number): number;
  bottom(z: number): number;
  /** plan half-width at the shoulder (no flare, no end rounding) */
  planHW(z: number): number;
  flareAt(z: number): number;
  /** greenhouse height at z */
  gh(z: number): number;
  /** control points of the right half of the section at z */
  section(z: number): [number, number][];
}

export function makeBodyCtx(spec: CarSpec, build: Build, style: StyleDef): BodyCtx {
  const L = spec.body.length;
  const H = spec.body.height;
  const wide = !!build.widebody;
  const W = spec.body.width + (wide ? 0.16 : 0) * 0.6;
  const zf = L / 2;
  // свесы: у переднемоторных машин передний короче заднего (≈43:57 у седанов), у задне-/среднемоторных — наоборот
  const frontOH = Math.max(0.3, (L - spec.wheelbase) * style.frontOH);
  const axleF = zf - frontOH;
  const axleR = axleF - spec.wheelbase;
  const archR = WHEEL_R + 0.048;
  const flare = wide ? 0.085 : style.flare;
  const stations: [number, number][] = [[0, zf], [1, axleF], [2, axleR], [3, -zf]];
  const zAt = (s: number) => {
    const i = Math.min(2, Math.max(0, Math.floor(s)));
    const t = s - i;
    return stations[i][1] + (stations[i + 1][1] - stations[i][1]) * t;
  };
  const sAt = (z: number) => {
    if (z >= axleF) return (zf - z) / (zf - axleF);
    if (z >= axleR) return 1 + (axleF - z) / (axleF - axleR);
    return 2 + (axleR - z) / (axleR + zf);
  };
  const topF = monotone(style.top);
  const beltF = monotone(style.belt);
  const botF = monotone(style.bottom);
  const arches = [axleF, axleR];
  const smax = (a: number, b: number, k: number) => (a + b + Math.sqrt((a - b) * (a - b) + k * k)) / 2;
  const endE = (z: number): [number, number] => {
    const dF = zf - z;
    const dR = z + zf;
    const R = dF < dR ? style.noseR : style.tailR;
    const d = Math.min(dF, dR);
    if (d >= R) return [0, R];
    const t = 1 - d / R;
    return [1 - Math.sqrt(Math.max(0, 1 - t * t)), R];
  };
  const belt = (z: number) => {
    let y = beltF(sAt(z)) * H;
    for (const za of arches) {
      const d = Math.abs(z - za) / archR;
      if (d < 1.8) y = smax(y, WHEEL_R + archR + 0.06 - 0.09 * d * d, 0.03);
    }
    return y;
  };
  // glass lines are straight (a monotone spline sags at the cowl)
  const glassLine = (s: number, a: number, b: number, y: number) => {
    if (s <= a || s >= b) return y;
    const ya = topF(a);
    const yb = topF(b);
    const lin = ya + ((yb - ya) * (s - a)) / (b - a);
    const w = smoothstep(a, a + 0.06, s) * (1 - smoothstep(b - 0.06, b, s));
    return y + (lin - y) * w;
  };
  const top = (z: number) => {
    const s = sAt(z);
    let y = topF(s);
    if (!style.open) {
      y = glassLine(s, style.ws0, style.ws1, y);
      if (!style.tailgateGlass) y = glassLine(s, style.rr0, style.rr1, y);
    }
    return Math.max(y * H, belt(z) - 0.06);
  };
  const bottom = (z: number) => {
    let y = botF(sAt(z));
    for (const za of arches) {
      const d = Math.abs(z - za);
      if (d < archR) y = Math.max(y, WHEEL_R + Math.sqrt(archR * archR - d * d));
    }
    return y;
  };
  const planHW = (z: number) => {
    const dF = zf - z;
    const dR = z + zf;
    let f = 1;
    if (dF < style.planFLen) f -= (1 - style.planF) * (1 - dF / style.planFLen) ** 2;
    if (dR < style.planRLen) f -= (1 - style.planR) * (1 - dR / style.planRLen) ** 2;
    return (W / 2) * f;
  };
  const flareAt = (z: number) => {
    let f = 0;
    for (const za of arches) {
      const d = Math.abs(z - za) / archR;
      const k = wide ? 1 - smoothstep(1.0, 1.45, d) : 1 - smoothstep(0.7, 1.7, d);
      f = Math.max(f, k);
    }
    return flare * f;
  };
  const gh = (z: number) => Math.max(0, top(z) - belt(z));
  const section = (z: number): [number, number][] => {
    const [e, R] = endE(z);
    const rd = style.round;
    let yb = bottom(z);
    let ybN = botF(sAt(z));
    let yB = belt(z);
    let yT = top(z);
    const g = Math.max(0, yT - yB);
    const fl = flareAt(z);
    let hwB = planHW(z);
    // soft rounded ends in plan and side view
    hwB -= e * R * 0.9;
    yT -= e * R * 0.75;
    yb += e * R * 0.6;
    ybN += e * R * 0.6;
    yB -= e * R * 0.35;
    yB = Math.max(yB, yb + 0.06);
    yT = Math.max(yT, yB - 0.05);
    // side heights follow the nominal sill; the arch cut-out clips them
    const span = yB - ybN;
    const y2 = Math.max(ybN + Math.min(0.03 * rd + 0.008, 0.14 * span), yb + 0.004);
    const y3 = Math.max(ybN + 0.3 * span, yb + 0.012);
    const y5 = yB - Math.min(0.032 * rd + 0.01, 0.2 * span);
    const y4 = Math.min(Math.max(ybN + 0.68 * span, yb + 0.03), y5 - 0.006);
    const tuck = style.tuck;
    const hwL = hwB + fl;
    const crown = style.hoodCrown + (style.crown - style.hoodCrown) * smoothstep(0.05, 0.3, g);
    const wTop = Math.max(0.15, hwB - 0.03 * rd - 0.012 - style.tumble * g);
    const yEdge = yT - crown;
    return [
      [0, yb],
      [hwL * 0.8, yb],
      [hwL - tuck - 0.012 * rd, y2],
      [hwL - tuck * 0.4, Math.min(y3, y4 - 0.004)],
      [hwB + fl * 0.6, y4],
      [hwB + fl * 0.22 - 0.003, y5],
      [hwB - 0.022 * rd - 0.012, yB + 0.008],
      [wTop, yEdge - Math.min(0.03, g * 0.15 + 0.004)],
      [wTop - 0.035 * rd - 0.012, yEdge + 0.006],
      [wTop * 0.55, yT - crown * 0.3],
      [0, yT],
    ];
  };
  return { spec, style, L, W, H, zf, axleF, axleR, archR, wide, flare, zAt, sAt, top, belt, bottom, planHW, flareAt, gh, section };
}

/* ------------------------------------------------------------------ loft */

/** Centripetal Catmull–Rom point between p1 and p2. */
function cr(p0: number[], p1: number[], p2: number[], p3: number[], t: number): [number, number] {
  const k = (a: number[], b: number[]) => Math.pow(Math.hypot(b[0] - a[0], b[1] - a[1]), 0.5) + 1e-5;
  const t0 = 0;
  const t1 = t0 + k(p0, p1);
  const t2 = t1 + k(p1, p2);
  const t3 = t2 + k(p2, p3);
  const tt = t1 + (t2 - t1) * t;
  const out: [number, number] = [0, 0];
  for (let i = 0; i < 2; i++) {
    const a1 = ((t1 - tt) / (t1 - t0)) * p0[i] + ((tt - t0) / (t1 - t0)) * p1[i];
    const a2 = ((t2 - tt) / (t2 - t1)) * p1[i] + ((tt - t1) / (t2 - t1)) * p2[i];
    const a3 = ((t3 - tt) / (t3 - t2)) * p2[i] + ((tt - t2) / (t3 - t2)) * p3[i];
    const b1 = ((t2 - tt) / (t2 - t0)) * a1 + ((tt - t0) / (t2 - t0)) * a2;
    const b2 = ((t3 - tt) / (t3 - t1)) * a2 + ((tt - t1) / (t3 - t1)) * a3;
    out[i] = ((t2 - tt) / (t2 - t1)) * b1 + ((tt - t1) / (t2 - t1)) * b2;
  }
  return out;
}

/** Segment index (0..9) of each control point pair for the right half. */
const SEG = { bottom: 0, sill: 1, lower: 2, door: 3, upper: 4, shoulder: 5, dlo: 6, rail: 7, roofOut: 8, roofIn: 9 } as const;

type Cat = "paint" | "glass" | "black" | "hole" | "liner" | "plastic";

export interface Shell {
  paint: GeoBuilder;
  glass: GeoBuilder;
  trim: GeoBuilder;
  probe: Probe | null;
  layout: BodyLayout;
}

export function buildShell(c: BodyCtx, lod: "high" | "low", withProbe: boolean): Shell {
  const st = c.style;
  const high = lod === "high";
  const segN = high ? [2, 2, 3, 3, 3, 3, 3, 3, 3, 4] : [1, 1, 1, 1, 1, 2, 1, 2, 1, 2];
  // ---- longitudinal samples (z descending from nose to tail)
  const zs: number[] = [];
  const step = high ? 0.05 : 0.13;
  for (let z = c.zf; z > -c.zf; z -= step) zs.push(z);
  zs.push(-c.zf);
  const endN = high ? 8 : 3;
  for (let i = 0; i <= endN; i++) {
    const t = Math.sin((i / endN) * (Math.PI / 2));
    zs.push(c.zf - st.noseR * t, -c.zf + st.tailR * t);
  }
  const archN = high ? 18 : 6;
  for (const za of [c.axleF, c.axleR]) {
    for (let i = 0; i <= archN; i++) zs.push(za + c.archR * 0.999 * Math.cos((i / archN) * Math.PI));
    zs.push(za + c.archR * 1.004, za - c.archR * 1.004);
    if (high) zs.push(za + c.archR * 1.3, za - c.archR * 1.3);
  }
  const stations = [st.ws0, st.ws1, st.rr0, st.rr1, ...st.windows.flat()];
  for (const s of stations) {
    const z = c.zAt(s);
    zs.push(z);
    if (high) zs.push(z + 0.006, z - 0.006);
  }
  zs.sort((a, b) => b - a);
  const Z: number[] = [];
  for (const z of zs) if (z <= c.zf + 1e-6 && z >= -c.zf - 1e-6 && (Z.length === 0 || Z[Z.length - 1] - z > 0.002)) Z.push(z);

  // ---- ring layout
  const ringSeg: number[] = [];
  const ringT: number[] = [];
  for (let seg = 0; seg < 20; seg++) {
    const half = seg < 10 ? seg : 19 - seg;
    const n = segN[half];
    for (let k = 0; k < n; k++) {
      ringSeg.push(seg);
      ringT.push(k / n);
    }
  }
  const R = ringSeg.length;
  const ringV = ringSeg.map((s, i) => (s + ringT[i]) / 20);

  // ---- rows: front cap rings, loft rings, rear cap rings
  const rows: { pts: [number, number][]; z: number[]; u: number; cap: boolean }[] = [];
  const ringAt = (z: number) => {
    const half = c.section(z);
    const cps: number[][] = [];
    for (let i = 0; i <= 10; i++) cps.push(half[i]);
    for (let i = 9; i >= 1; i--) cps.push([-half[i][0], half[i][1]]);
    const out: [number, number][] = [];
    for (let j = 0; j < R; j++) {
      const s = ringSeg[j];
      const p0 = cps[(s + 19) % 20];
      const p1 = cps[s];
      const p2 = cps[(s + 1) % 20];
      const p3 = cps[(s + 2) % 20];
      out.push(ringT[j] === 0 ? [p1[0], p1[1]] : cr(p0, p1, p2, p3, ringT[j]));
    }
    return out;
  };
  const capRows = (ring: [number, number][], zr: number[], dir: number, front: boolean) => {
    let cx = 0;
    let cy = 0;
    for (const [x, y] of ring) {
      cx += x;
      cy += y;
    }
    cx /= ring.length;
    cy /= ring.length;
    const scales = high ? [0.8, 0.55, 0.28, 0] : [0.5, 0];
    const out: typeof rows = [];
    for (const s of scales) {
      const pts = ring.map(([x, y]) => [cx + (x - cx) * s, cy + (y - cy) * s] as [number, number]);
      const bulge = 0.006 * (1 - s * s);
      let zc = 0;
      zr.forEach((v) => (zc += v));
      zc /= zr.length;
      out.push({ pts, z: zr.map((v) => zc + (v - zc) * s + dir * bulge), u: front ? 0 : 1, cap: true });
    }
    return out;
  };
  // rake: shear the nose / tail so upper points recede (sloped fascia, protruding chin)
  const yRefF = (c.bottom(c.zf) + c.top(c.zf)) / 2;
  const yRefR = (c.bottom(-c.zf) + c.top(-c.zf)) / 2;
  const rakeZ = (z: number, y: number) => {
    const wF = 1 - smoothstep(0, st.rakeLen, c.zf - z);
    const wR = 1 - smoothstep(0, st.rakeLen * 0.8, z + c.zf);
    const k = (y: number, ref: number) => Math.max(-0.12, Math.min(1.2, (y - ref) / (c.H * 0.22)));
    return -st.rakeF * wF * k(y, yRefF) + st.rakeR * wR * k(y, yRefR);
  };
  const loft = Z.map((z) => {
    const pts = ringAt(z);
    return { pts, z: pts.map(([, y]) => z + rakeZ(z, y)), u: (c.zf - z) / c.L, cap: false };
  });
  rows.push(...capRows(loft[0].pts, loft[0].z, 1, true).reverse());
  rows.push(...loft);
  rows.push(...capRows(loft[loft.length - 1].pts, loft[loft.length - 1].z, -1, false));
  const NR = rows.length;
  const P = new Float32Array(NR * R * 3);
  rows.forEach((row, i) => {
    for (let j = 0; j < R; j++) {
      const k = (i * R + j) * 3;
      P[k] = row.pts[j][0];
      P[k + 1] = row.pts[j][1];
      P[k + 2] = row.z[j];
    }
  });
  const vid = (i: number, j: number) => i * R + (j % R);
  // ---- smooth normals over the whole grid (area weighted)
  const N = new Float32Array(NR * R * 3);
  const acc = (a: number, b: number, cc: number) => {
    const ax = P[b * 3] - P[a * 3], ay = P[b * 3 + 1] - P[a * 3 + 1], az = P[b * 3 + 2] - P[a * 3 + 2];
    const bx = P[cc * 3] - P[a * 3], by = P[cc * 3 + 1] - P[a * 3 + 1], bz = P[cc * 3 + 2] - P[a * 3 + 2];
    const nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
    for (const v of [a, b, cc]) {
      N[v * 3] += nx;
      N[v * 3 + 1] += ny;
      N[v * 3 + 2] += nz;
    }
  };
  for (let i = 0; i < NR - 1; i++) {
    for (let j = 0; j < R; j++) {
      const a = vid(i, j), b = vid(i + 1, j), d = vid(i + 1, j + 1), e = vid(i, j + 1);
      acc(a, b, d);
      acc(a, d, e);
    }
  }
  // orientation: a right-side vertex in the middle of the car must face +x
  const mid = vid(Math.floor(NR / 2), Math.round(R * 0.16));
  const flipAll = N[mid * 3] < 0;
  for (let v = 0; v < NR * R; v++) {
    const l = Math.hypot(N[v * 3], N[v * 3 + 1], N[v * 3 + 2]) || 1;
    const sgn = flipAll ? -1 : 1;
    N[v * 3] *= sgn / l;
    N[v * 3 + 1] *= sgn / l;
    N[v * 3 + 2] *= sgn / l;
  }
  // flat end faces: cap rows point straight along z
  for (let i = 0; i < NR; i++) {
    if (!rows[i].cap) continue;
    const dz = i < NR / 2 ? 1 : -1;
    for (let j = 0; j < R; j++) {
      const v = vid(i, j);
      N[v * 3] = 0;
      N[v * 3 + 1] = 0;
      N[v * 3 + 2] = dz;
    }
  }

  // ---- classify quads
  const winSpan = st.windows;
  const glassStart = winSpan.length ? winSpan[0][0] : 0;
  const glassEnd = winSpan.length ? winSpan[winSpan.length - 1][1] : 0;
  const cats: Cat[] = new Array((NR - 1) * R);
  for (let i = 0; i < NR - 1; i++) {
    const r0 = rows[i];
    const r1 = rows[i + 1];
    const capQuad = r0.cap || r1.cap;
    const zc = (r0.z[0] + r1.z[0]) / 2;
    const s = c.sAt(zc);
    const g = c.gh(zc);
    for (let j = 0; j < R; j++) {
      const seg = ringSeg[j];
      const half = seg < 10 ? seg : 19 - seg;
      let cat: Cat = "paint";
      const inArch = Math.abs(zc - c.axleF) < c.archR * 1.02 || Math.abs(zc - c.axleR) < c.archR * 1.02;
      const bumperZone = zc > c.axleF + c.archR * 1.05 || zc < c.axleR - c.archR * 1.05;
      if (!capQuad && inArch && half === SEG.bottom) cat = "liner";
      else if (st.lower && !capQuad && !inArch && (half === SEG.sill || (half === SEG.lower && bumperZone)) && (bumperZone || st.lower === "full")) cat = "plastic";
      else if (!capQuad) {
        if (st.open) {
          if (half >= SEG.rail && s > st.ws0 + 0.12 && s < st.rr0) cat = "hole";
        } else {
          if (half === SEG.dlo && g > 0.05 && s > glassStart && s < glassEnd) {
            cat = winSpan.some(([a, b]) => s > a && s < b) ? "glass" : st.bPillar === "black" ? "black" : "paint";
          }
          if ((half === SEG.roofOut || half === SEG.roofIn) && ((s > st.ws0 && s < st.ws1) || (!st.tailgateGlass && s > st.rr0 && s < st.rr1))) cat = "glass";
          if (half >= SEG.roofOut && s > st.ws0 - 0.035 && s < st.ws0 + 0.035) cat = "black";
        }
      }
      cats[i * R + j] = cat;
    }
  }

  // ---- emit
  const paint = new GeoBuilder();
  const glass = new GeoBuilder();
  const trim = new GeoBuilder();
  const maps = { paint: new Map<number, number>(), glass: new Map<number, number>(), black: new Map<number, number>(), liner: new Map<number, number>(), plastic: new Map<number, number>() };
  const INSET = 0.007;
  const emitV = (gb: GeoBuilder, m: Map<number, number>, v: number, inset: number, uvFix?: readonly [number, number]) => {
    let id = m.get(v);
    if (id !== undefined) return id;
    const i = Math.floor(v / R);
    const j = v % R;
    const nx = N[v * 3], ny = N[v * 3 + 1], nz = N[v * 3 + 2];
    const u = uvFix ? uvFix[0] : Math.min(1, Math.max(0, rows[i].u));
    const vv = uvFix ? uvFix[1] : ringV[j];
    id = gb.vertex(P[v * 3] - nx * inset, P[v * 3 + 1] - ny * inset, P[v * 3 + 2] - nz * inset, nx, ny, nz, u, vv);
    m.set(v, id);
    return id;
  };
  const probeTris: number[] = [];
  const quadV = (i: number, j: number) => [vid(i, j), vid(i + 1, j), vid(i + 1, j + 1), vid(i, j + 1)];
  for (let i = 0; i < NR - 1; i++) {
    for (let j = 0; j < R; j++) {
      const cat = cats[i * R + j];
      if (cat === "hole") continue;
      const [a, b, d, e] = quadV(i, j);
      if (flipAll) probeTris.push(a, d, b, a, e, d);
      else probeTris.push(a, b, d, a, d, e);
      const gb = cat === "glass" ? glass : cat === "black" || cat === "liner" || cat === "plastic" ? trim : paint;
      const m = cat === "glass" ? maps.glass : cat === "black" ? maps.black : cat === "liner" ? maps.liner : cat === "plastic" ? maps.plastic : maps.paint;
      const ins = cat === "glass" ? INSET : cat === "black" ? INSET * 0.5 : 0;
      // торцевые «крышки» носа/хвоста: нейтральная точка карты швов/AO (иначе тёмный клин от AO днища)
      const capUv: readonly [number, number] | undefined = rows[i].cap || rows[i + 1].cap ? [rows[i].cap ? rows[i].u : rows[i + 1].u, 0.2] : undefined;
      const fix = cat === "black" ? TRIM.gloss : cat === "liner" ? TRIM.matte : cat === "plastic" ? TRIM.black : capUv;
      const ia = emitV(gb, m, a, ins, fix), ib = emitV(gb, m, b, ins, fix), id = emitV(gb, m, d, ins, fix), ie = emitV(gb, m, e, ins, fix);
      if (flipAll) gb.quad(ia, ie, id, ib);
      else gb.quad(ia, ib, id, ie);
      // rubber seal where glass meets paint
      if (cat === "glass" || cat === "black") {
        const nb: [number, number, number, number, number][] = [
          [i - 1, j, a, e, 0],
          [i + 1, j, b, d, 1],
          [i, j - 1, a, b, 2],
          [i, j + 1, e, d, 3],
        ];
        for (const [ni, nj, v0, v1] of nb) {
          if (ni < 0 || ni >= NR - 1) continue;
          const ncat = cats[ni * R + ((nj + R) % R)];
          if (ncat === cat || ncat === "hole" || ncat === "liner" || (cat === "black" && ncat === "glass")) continue;
          const lo = cat === "glass" ? INSET : INSET * 0.5;
          const s0 = trim.vertex(P[v0 * 3], P[v0 * 3 + 1], P[v0 * 3 + 2], N[v0 * 3], N[v0 * 3 + 1], N[v0 * 3 + 2], TRIM.rubber[0], TRIM.rubber[1]);
          const s1 = trim.vertex(P[v1 * 3], P[v1 * 3 + 1], P[v1 * 3 + 2], N[v1 * 3], N[v1 * 3 + 1], N[v1 * 3 + 2], TRIM.rubber[0], TRIM.rubber[1]);
          const s2 = trim.vertex(P[v1 * 3] - N[v1 * 3] * lo, P[v1 * 3 + 1] - N[v1 * 3 + 1] * lo, P[v1 * 3 + 2] - N[v1 * 3 + 2] * lo, N[v1 * 3], N[v1 * 3 + 1], N[v1 * 3 + 2], TRIM.rubber[0], TRIM.rubber[1]);
          const s3 = trim.vertex(P[v0 * 3] - N[v0 * 3] * lo, P[v0 * 3 + 1] - N[v0 * 3 + 1] * lo, P[v0 * 3 + 2] - N[v0 * 3 + 2] * lo, N[v0 * 3], N[v0 * 3 + 1], N[v0 * 3 + 2], TRIM.rubber[0], TRIM.rubber[1]);
          trim.quad(s0, s1, s2, s3);
          trim.tri(s0, s2, s1);
          trim.tri(s0, s3, s2);
        }
      }
    }
  }

  // ---- probe for draping details
  const probe = withProbe ? buildProbe(P, N, probeTris, c.L, c.W + c.flare * 2, c.H) : null;
  return { paint, glass, trim, probe, layout: bodyLayout(c) };
}

/* ---------------------------------------------------------------- layout */

export function bodyLayout(c: BodyCtx): BodyLayout {
  const st = c.style;
  const u = (z: number) => (c.zf - z) / c.L;
  const vS = (k: number) => k / 20;
  const seams: SeamLine[] = [];
  const both = (pts: [number, number][], w?: number, closed?: boolean) => {
    seams.push({ pts, w, closed });
    seams.push({ pts: pts.map(([a, b]) => [a, 1 - b]), w, closed });
  };
  const vTopSide = vS(6) + 0.012;
  // bumper splits
  const fb = c.axleF + c.archR + 0.07;
  const rb = c.axleR - c.archR - 0.07;
  both([[u(fb), vS(1.4)], [u(fb + 0.02), vS(5.4)]]);
  both([[u(rb), vS(1.4)], [u(rb - 0.02), vS(5.4)]]);
  // doors
  const door0 = Math.min(c.zAt((st.windows[0]?.[0] ?? st.ws0 + 0.04)) + 0.02, c.axleF - c.archR - 0.05);
  const fourDoor = st.windows.length >= 2 && (c.spec.body.style === "sedan" || c.spec.body.style === "wagon" || c.spec.body.style === "box");
  const doorEnd = fourDoor ? Math.max(c.zAt(st.windows[1][1]) + 0.03, c.axleR + c.archR + 0.04) : c.zAt((st.windows[0]?.[1] ?? st.rr0 - 0.1)) - 0.02;
  const vDoorBot = vS(2.35);
  both([[u(door0), vDoorBot], [u(door0), vS(6)]]);
  both([[u(door0), vDoorBot], [u(doorEnd), vDoorBot]]);
  both([[u(doorEnd), vDoorBot], [u(doorEnd), vS(6)]]);
  if (fourDoor) {
    const bz = c.zAt(st.windows[0][1]) - 0.01;
    both([[u(bz), vDoorBot], [u(bz), vS(6)]]);
  }
  // door handles are geometry; hood
  const hoodFront = c.zf - st.noseR * 0.6 - 0.05;
  const cowl = c.zAt(st.ws0) + 0.02;
  {
    seams.push({ pts: [[u(hoodFront), vTopSide], [u(hoodFront), 1 - vTopSide]] });
    both([[u(hoodFront), vTopSide], [u(cowl), vTopSide]]);
    seams.push({ pts: [[u(cowl), vTopSide], [u(cowl), 1 - vTopSide]] });
  }
  // trunk / hatch
  const tailEdge = -c.zf + st.tailR * 0.6 + 0.05;
  if (c.spec.body.style === "fastback") {
    both([[u(c.zAt(st.rr0) + 0.02), vS(7.6)], [u(tailEdge), vS(7.6)]]);
  } else if (!st.tailgateGlass) {
    const deck = c.zAt(st.rr1) - 0.02;
    seams.push({ pts: [[u(deck), vTopSide], [u(deck), 1 - vTopSide]] });
    both([[u(deck), vTopSide], [u(tailEdge), vTopSide]]);
  }
  // fuel door (right side)
  const fz = c.axleR + c.archR + 0.22;
  const span = Math.max(0.15, c.belt(fz) - c.bottom(fz));
  const dv = (0.085 / span) * (0.4 / 20) * 10;
  const du = 0.085 / c.L;
  const vc = vS(4.1);
  seams.push({ pts: [[u(fz) - du / 2, vc - dv / 2], [u(fz) + du / 2, vc - dv / 2], [u(fz) + du / 2, vc + dv / 2], [u(fz) - du / 2, vc + dv / 2]], closed: true, w: 1.1 });
  // pop-up headlight lids
  if (st.head === "popup") {
    both([[u(c.zf - 0.1), vS(6.3)], [u(c.zf - 0.42), vS(6.3)], [u(c.zf - 0.42), vS(8.2)], [u(c.zf - 0.1), vS(8.2)]], 1.6, true);
  }
  return { seams, archU: [u(c.axleF), u(c.axleR)], archDu: c.archR / c.L, vSill: vS(1.5), vBelt: vS(6), vRocker: vS(3) };
}
