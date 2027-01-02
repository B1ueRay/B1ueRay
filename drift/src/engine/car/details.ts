import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import type { Build } from "../../data/parts";
import type { StyleDef } from "./styles";
type StyleBumper = StyleDef["bumper"];
import type { BodyCtx } from "./body";
import { WHEEL_R } from "./body";
import { GeoBuilder, between, ellipse, mat, roundedPoly, roundedRect } from "./geo";
import { patch, type Probe, type ProbeView } from "./probe";
import { TRIM, lensRect } from "./textures";

export interface DetailOut {
  paint: GeoBuilder;
  glass: GeoBuilder;
  trim: GeoBuilder;
  head: GeoBuilder;
  tail: GeoBuilder;
  exhaustLocal: THREE.Vector3[];
  headPos: THREE.Vector3;
}

const PAINT_UV: [number, number] = [0.5, 0.5];

/* ----------------------------------------------------------- sweep utility */

/**
 * Sweep a closed 2D profile (side, up) along a 3D path. `up` hints the frame.
 * Used for bumper bars, skirts, splitters, roof rails, lips.
 */
export function sweep(gb: GeoBuilder, path: THREE.Vector3[], prof: [number, number][], up: THREE.Vector3, uv: readonly [number, number], color?: THREE.Color, capEnds = true): void {
  const n = path.length;
  if (n < 2) return;
  const m = prof.length;
  const base = gb.vertexCount;
  const pn: [number, number][] = [];
  for (let k = 0; k < m; k++) {
    const a = prof[(k + m - 1) % m];
    const b = prof[(k + 1) % m];
    const tx = b[0] - a[0];
    const ty = b[1] - a[1];
    const l = Math.hypot(tx, ty) || 1;
    pn.push([ty / l, -tx / l]);
  }
  const frames: { side: THREE.Vector3; up: THREE.Vector3 }[] = [];
  for (let i = 0; i < n; i++) {
    const t = path[Math.min(n - 1, i + 1)].clone().sub(path[Math.max(0, i - 1)]).normalize();
    const side = new THREE.Vector3().crossVectors(t, up).normalize();
    const u2 = new THREE.Vector3().crossVectors(side, t).normalize();
    frames.push({ side, up: u2 });
  }
  const p = new THREE.Vector3();
  const nn = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    const f = frames[i];
    for (let k = 0; k < m; k++) {
      p.copy(path[i]).addScaledVector(f.side, prof[k][0]).addScaledVector(f.up, prof[k][1]);
      nn.copy(f.side).multiplyScalar(pn[k][0]).addScaledVector(f.up, pn[k][1]).normalize();
      gb.vertex(p.x, p.y, p.z, nn.x, nn.y, nn.z, uv[0], uv[1], color);
    }
  }
  const start = gb.idx.length;
  for (let i = 0; i < n - 1; i++) {
    for (let k = 0; k < m; k++) {
      const a = base + i * m + k;
      const b = base + i * m + ((k + 1) % m);
      gb.quad(a, a + m, b + m, b);
    }
  }
  if (capEnds) {
    for (const [i, dir] of [[0, -1], [n - 1, 1]] as const) {
      const t = path[Math.min(n - 1, i + (dir > 0 ? 0 : 1))].clone().sub(path[Math.max(0, i - (dir > 0 ? 1 : 0))]).normalize().multiplyScalar(dir);
      const cb = gb.vertexCount;
      for (let k = 0; k < m; k++) {
        const vi = base + i * m + k;
        gb.vertex(gb.pos[vi * 3], gb.pos[vi * 3 + 1], gb.pos[vi * 3 + 2], t.x, t.y, t.z, uv[0], uv[1], color);
      }
      for (let k = 1; k < m - 1; k++) gb.tri(cb, cb + k, cb + k + 1);
    }
  }
  // orient consistently with the computed normals
  fixRange(gb, start);
}

function fixRange(gb: GeoBuilder, from: number): void {
  const P = gb.pos;
  const N = gb.nor;
  for (let i = from; i < gb.idx.length; i += 3) {
    const a = gb.idx[i], b = gb.idx[i + 1], c = gb.idx[i + 2];
    const ux = P[b * 3] - P[a * 3], uy = P[b * 3 + 1] - P[a * 3 + 1], uz = P[b * 3 + 2] - P[a * 3 + 2];
    const vx = P[c * 3] - P[a * 3], vy = P[c * 3 + 1] - P[a * 3 + 1], vz = P[c * 3 + 2] - P[a * 3 + 2];
    const fx = uy * vz - uz * vy, fy = uz * vx - ux * vz, fz = ux * vy - uy * vx;
    const nx = N[a * 3] + N[b * 3] + N[c * 3], ny = N[a * 3 + 1] + N[b * 3 + 1] + N[c * 3 + 1], nz = N[a * 3 + 2] + N[b * 3 + 2] + N[c * 3 + 2];
    if (fx * nx + fy * ny + fz * nz < 0) {
      gb.idx[i + 1] = c;
      gb.idx[i + 2] = b;
    }
  }
}

const rrect = (w: number, h: number, r: number, seg = 2): [number, number][] =>
  roundedRect(0, 0, w, h, r, seg).map((v) => [v.x, v.y] as [number, number]);

/* ------------------------------------------------------------ face frames */

interface Face {
  pv: ProbeView;
  hw: number;
  y0: number;
  y1: number;
  /** normalised (X 0..1 across half width, Y 0..1 up the face) → view coords */
  at(X: number, Y: number): THREE.Vector2;
  poly(pts: [number, number][], r: number): THREE.Vector2[];
}

function face(c: BodyCtx, pv: ProbeView, front: boolean): Face {
  const st = c.style;
  const R = front ? st.noseR : st.tailR;
  const zIn = front ? c.zf - R - 0.05 : -c.zf + R + 0.05;
  const hw = c.planHW(zIn) - R * 0.55;
  const y0 = c.bottom(front ? c.zf - 0.03 : -c.zf + 0.03) + R * 0.3;
  const y1 = Math.min(c.top(zIn), c.belt(zIn) + 0.06) - R * 0.35;
  const at = (X: number, Y: number) => new THREE.Vector2(X * hw, y0 + Y * (y1 - y0));
  return {
    pv, hw, y0, y1, at,
    poly: (pts, r) => roundedPoly(pts.map(([X, Y]) => { const v = at(X, Y); return [v.x, v.y] as [number, number]; }), r),
  };
}

function scaleOutline(o: THREE.Vector2[], k: number, extra = 0): THREE.Vector2[] {
  const c = new THREE.Vector2();
  o.forEach((p) => c.add(p));
  c.divideScalar(o.length);
  return o.map((p) => {
    const d = p.clone().sub(c);
    const l = d.length();
    return c.clone().add(d.multiplyScalar(k + (l > 0 ? extra / l : 0)));
  });
}

/** Lamp = dark housing + raised glossy lens with an emissive pattern. */
function lamp(trim: GeoBuilder, lens: GeoBuilder, pv: ProbeView, outline: THREE.Vector2[], rect: [number, number, number, number], mirror: boolean, bezel: readonly [number, number] = TRIM.gloss, high = true): boolean {
  const ok = patch(pv, scaleOutline(outline, 1, 0.008), trim, { offset: 0.0025, wall: 0.004, uv: bezel, mirror, rings: high ? 2 : 1 });
  if (!ok) return false;
  patch(pv, outline, lens, { offset: 0.006, wall: 0.005, dome: 0.004, uvRect: rect, mirror, rings: high ? 3 : 1 });
  return true;
}

/** Flat rectangle (licence plate) standing just proud of the surface at its centre. */
function flatPlate(pv: ProbeView, cx: number, cy: number, w: number, h: number, gb: GeoBuilder, rect: readonly [number, number, number, number], flipU: boolean): void {
  const p = new THREE.Vector3();
  const n = new THREE.Vector3();
  if (!pv.sample(cx, cy, p, n)) return;
  // keep the plate upright: only the yaw/pitch of the face normal matters, ignore small bulges
  n.y = Math.max(-0.3, Math.min(0.3, n.y));
  n.normalize();
  let lift = 0.012;
  const q = new THREE.Vector3();
  const qn = new THREE.Vector3();
  for (const [dx, dy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    if (pv.sample(cx + (dx * w) / 2, cy + (dy * h) / 2, q, qn)) lift = Math.max(lift, q.clone().sub(p).dot(n) + 0.008);
  }
  const box = new THREE.BoxGeometry(w, h, 0.006);
  const uvs = box.getAttribute("uv");
  for (let i = 0; i < uvs.count; i++) if (flipU) uvs.setX(i, 1 - uvs.getX(i));
  const m = new THREE.Matrix4().lookAt(new THREE.Vector3(), n, new THREE.Vector3(0, 1, 0));
  // lookAt points -z at the target; we want +z along n
  m.lookAt(n, new THREE.Vector3(), new THREE.Vector3(0, 1, 0));
  m.setPosition(p.clone().addScaledVector(n, lift));
  gb.add(box, m, { uvRect: rect });
  box.dispose();
}

/* ------------------------------------------------------------------ main */

export interface DetailOpts {
  lod: "high" | "low";
  probe: Probe;
  build: Build;
  cage: boolean;
  rhd: boolean;
  interiorColor: string;
}

export function buildDetails(c: BodyCtx, o: DetailOpts): DetailOut {
  const high = o.lod === "high";
  const st = c.style;
  const pr = o.probe;
  const paint = new GeoBuilder();
  const glass = new GeoBuilder();
  const trim = new GeoBuilder();
  const head = new GeoBuilder();
  const tail = new GeoBuilder();
  const F = face(c, pr.front, true);
  const B = face(c, pr.rear, false);
  const headKit = ({ rect: "box", wide: "eighties", popup: "eighties", twin: "nineties", oval: "nineties", swept: "modern", slit: "modern" } as const)[st.head];
  const tailKit = ({ block: "box", strip: "eighties", wrap: "eighties", quad: "nineties", blade: "modern" } as const)[st.tail];
  const headRect = lensRect(headKit, false);
  const tailRect = lensRect(tailKit, true);
  const tmpP = new THREE.Vector3();
  const tmpN = new THREE.Vector3();
  // обвес ателье: какой бампер стоит на каждом конце
  const kitF = o.build.bumperF;
  const kitR = o.build.bumperR;
  const endBumper = (k: Build["bumperF"]): StyleBumper => (k === "stock" ? st.bumper : "body");
  const bF = endBumper(kitF);
  const bR = endBumper(kitR);

  /* ---- wheel-arch inner walls (the arch floor itself is liner-black) */
  for (const za of [c.axleF, c.axleR]) {
    const hwA = c.planHW(za) + c.flareAt(za);
    const r = c.archR + 0.004;
    const disc = new THREE.CircleGeometry(r, high ? 20 : 8, 0, Math.PI);
    disc.rotateY(Math.PI / 2);
    for (const side of [1, -1]) trim.add(disc, mat(side * (hwA - 0.5), WHEEL_R, za, 0, 0, 0, side, 1, 1), { uv: TRIM.matte });
    disc.dispose();
  }

  /* ---- headlights */
  const headO: THREE.Vector2[] = (() => {
    switch (st.head) {
      case "rect": return F.poly([[0.5, 0.5], [0.93, 0.5], [0.93, 0.84], [0.5, 0.84]], 0.012);
      case "wide": return F.poly([[0.42, 0.62], [0.94, 0.62], [0.94, 0.86], [0.42, 0.86]], 0.015);
      case "oval": return F.poly([[0.44, 0.56], [0.95, 0.6], [0.93, 0.88], [0.5, 0.82]], 0.05);
      case "twin": return F.poly([[0.42, 0.56], [0.94, 0.56], [0.94, 0.86], [0.42, 0.86]], 0.04);
      case "swept": return F.poly([[0.38, 0.62], [0.97, 0.72], [0.96, 0.9], [0.52, 0.8]], 0.03);
      case "slit": return F.poly([[0.3, 0.72], [0.97, 0.84], [0.96, 0.95], [0.38, 0.82]], 0.02);
      case "popup": return F.poly([[0.55, 0.44], [0.93, 0.44], [0.93, 0.56], [0.55, 0.56]], 0.015);
    }
  })();
  const headOk = lamp(trim, head, pr.front, headO, headRect, true, st.lens === "box" ? TRIM.chrome : TRIM.gloss, high);
  if (!headOk) {
    // fallback: shrink towards the centre of the face
    lamp(trim, head, pr.front, scaleOutline(headO, 0.7), headRect, true, TRIM.gloss, high);
  }
  if (st.head === "rect" || st.head === "twin") {
    // amber corner indicator
    patch(pr.front, F.poly([[0.95, 0.52], [0.99, 0.52], [0.99, 0.8], [0.95, 0.8]], 0.008), trim, { offset: 0.005, wall: 0.004, uv: TRIM.amber, mirror: true, rings: 1 });
  }
  const hc = new THREE.Vector2();
  headO.forEach((p) => hc.add(p));
  hc.divideScalar(headO.length);
  const headPos = new THREE.Vector3(0, hc.y, c.zf + 0.03);

  /* ---- grille / intakes / front plate */
  const grille = (pts: [number, number][], r: number, rect: readonly [number, number, number, number], surround?: readonly [number, number], mirror = false) => {
    const ol = F.poly(pts, r);
    if (surround) patch(pr.front, scaleOutline(ol, 1, 0.012), trim, { offset: 0.002, wall: 0.003, uv: surround, rings: 1, mirror });
    // решётка стоит над рамкой (рамка шире и ниже), иначе рамка её закрывала
    patch(pr.front, ol, trim, { offset: surround ? 0.0035 : -0.004, wall: surround ? 0.0015 : 0.0, uvRect: rect, rings: high ? 2 : 1, mirror });
  };
  switch (st.grille) {
    case "chrome":
      grille([[-0.46, 0.52], [0.46, 0.52], [0.46, 0.82], [-0.46, 0.82]], 0.01, TRIM.slats, TRIM.chrome);
      break;
    case "slats":
      grille([[-0.36, 0.62], [0.36, 0.62], [0.36, 0.8], [-0.36, 0.8]], 0.02, TRIM.slats);
      break;
    case "split":
      // две широкие секции между фарами, разделённые перемычкой в цвет кузова
      grille([[0.05, 0.6], [0.4, 0.6], [0.4, 0.82], [0.05, 0.82]], 0.015, TRIM.slats, TRIM.chrome, true);
      break;
    case "mesh":
      grille([[-0.3, 0.6], [0.3, 0.6], [0.24, 0.7], [-0.24, 0.7]], 0.02, TRIM.honeycomb, TRIM.gloss);
      break;
    case "intake":
      grille([[-0.18, 0.62], [0.18, 0.62], [0.16, 0.72], [-0.16, 0.72]], 0.02, TRIM.honeycomb);
      break;
  }
  if (kitF !== "stock") {
    // воздухозаборники ателье — рисуются ниже, вместе с губой
  } else if (bF === "body") {
    // lower intake
    grille([[-0.58, 0.08], [0.58, 0.08], [0.5, 0.3], [-0.5, 0.3]], 0.04, TRIM.honeycomb, TRIM.gloss);
    if (high && st.grille !== "mesh") {
      for (const X of [0.78]) {
        const fc = F.at(X, 0.19);
        patch(pr.front, ellipse(fc.x, fc.y, 0.04, 0.032, 16), head, { offset: 0.004, wall: 0.004, uvRect: headRect, mirror: true, rings: 1 });
      }
    }
  }
  // front plate
  const jdm = c.spec.origin === "JDM";
  const plateW = jdm ? 0.33 : 0.52;
  const plateH = jdm ? 0.165 : 0.112;
  const fpY = kitF === "kaze" || kitF === "west" || kitF === "oni" ? 0.42 : bF === "body" ? 0.2 : bF === "chrome" ? 0.14 : 0.18;
  {
    const p = F.at(0, fpY);
    flatPlate(pr.front, p.x, p.y, plateW, plateH, trim, jdm ? TRIM.plateJdm : TRIM.plate, false);
  }

  /* ---- bumper bars (chrome / black 80s) + front splitter */
  const outline = (pvFront: boolean, y: number, wrap: number, off: number): THREE.Vector3[] => {
    const pts: THREE.Vector3[] = [];
    const f = pvFront ? F : B;
    const sgn = pvFront ? 1 : -1;
    const zEnd = pvFront ? c.zf : -c.zf;
    // right side (x>0) from back to front
    const side: THREE.Vector3[] = [];
    const n = high ? 6 : 2;
    for (let i = 0; i <= n; i++) {
      const z = zEnd - sgn * wrap * (1 - i / n) - sgn * 0.03;
      if (pr.side.sample(z, y, tmpP, tmpN)) side.push(tmpP.clone().addScaledVector(tmpN, off));
    }
    const fr: THREE.Vector3[] = [];
    const m = high ? 14 : 4;
    const x0 = side.length ? side[side.length - 1].x - off - 0.02 : f.hw;
    for (let i = 0; i <= m; i++) {
      const x = x0 * (1 - (2 * i) / m);
      if (f.pv.sample(x, y, tmpP, tmpN)) fr.push(tmpP.clone().addScaledVector(tmpN, off));
    }
    pts.push(...side, ...fr, ...side.map((p) => new THREE.Vector3(-p.x, p.y, p.z)).reverse());
    return pts;
  };
  for (const front of [true, false]) {
    const bt = front ? bF : bR;
    if (bt === "body") continue;
    const col = bt === "chrome" ? TRIM.chrome : TRIM.black;
    const bh = bt === "chrome" ? 0.07 : 0.11;
    {
      const f = front ? F : B;
      const y = f.y0 + (f.y1 - f.y0) * (bt === "chrome" ? 0.32 : 0.28);
      const path = outline(front, y, 0.3, 0.012);
      sweep(trim, path, rrect(0.05, bh, 0.018, high ? 2 : 1).map(([a, b]) => [a + 0.012, b]), new THREE.Vector3(0, 1, 0), col);
      if (bt === "chrome") {
        const rub = outline(front, y, 0.28, 0.04);
        sweep(trim, rub, rrect(0.012, 0.022, 0.005, 1), new THREE.Vector3(0, 1, 0), TRIM.rubber);
      }
    }
  }
  const UP = new THREE.Vector3(0, 1, 0);
  /** губа/сплиттер: пластина, выступающая на `depth` наружу от бампера (профиль симметричен — знак рамки не важен) */
  const lip = (depth: number, thick: number, wrap: number, gb: GeoBuilder, uv: readonly [number, number], lift = 0.03) => {
    const y = c.bottom(c.zf - 0.04) + lift;
    const path = outline(true, y, wrap, depth / 2);
    const d = depth / 2 + 0.004;
    sweep(gb, path, [[-d, -thick], [d, -thick], [d + 0.004, -thick * 0.3], [d, thick * 0.4], [-d, thick * 0.4]], UP, uv);
  };
  const onFace = (pv: ProbeView, v: THREE.Vector2): boolean => pv.sample(v.x, v.y, tmpP, tmpN);
  if (kitF === "stock") {
    if (bF === "body") {
      // splitter lip
      const y = c.bottom(c.zf - 0.04) + 0.03;
      const path = outline(true, y, c.wide ? 0.25 : 0.12, 0.004);
      sweep(trim, path, [[0.0, -0.012], [0.04, -0.012], [0.045, -0.004], [0.0, 0.004]], UP, TRIM.black);
    }
  } else if (kitF === "kaze") {
    // огромный рот + две «ноздри» по краям, сплиттер из трёх частей, по паре канардов на угол
    grille([[-0.62, 0.05], [0.62, 0.05], [0.56, 0.36], [-0.56, 0.36]], 0.05, TRIM.honeycomb, TRIM.gloss);
    grille([[0.72, 0.1], [0.92, 0.12], [0.9, 0.3], [0.74, 0.3]], 0.03, TRIM.honeycomb, undefined, true);
    lip(0.07, 0.012, c.wide ? 0.3 : 0.18, trim, TRIM.gloss);
    if (high) {
      const fin = new THREE.BoxGeometry(0.16, 0.008, 0.07);
      for (const [X, Y, rz] of [[0.86, 0.22, 0.25], [0.88, 0.38, 0.35]] as const) {
        if (onFace(pr.front, F.at(X, Y))) for (const sd of [1, -1]) trim.add(fin, mat(sd * (tmpP.x + 0.03), tmpP.y, tmpP.z - 0.02, 0, sd * 0.35, sd * rz), { uv: TRIM.gloss });
      }
      fin.dispose();
    }
  } else if (kitF === "nord") {
    // три аккуратных заборника, противотуманки, тонкая губа в цвет кузова
    grille([[-0.3, 0.1], [0.3, 0.1], [0.26, 0.3], [-0.26, 0.3]], 0.04, TRIM.honeycomb, TRIM.gloss);
    grille([[0.5, 0.1], [0.86, 0.12], [0.84, 0.3], [0.52, 0.3]], 0.04, TRIM.slats, TRIM.gloss, true);
    if (high) {
      const fc = F.at(0.69, 0.2);
      patch(pr.front, ellipse(fc.x, fc.y, 0.035, 0.028, 16), head, { offset: 0.004, wall: 0.004, uvRect: headRect, mirror: true, rings: 1 });
    }
    lip(0.035, 0.009, 0.12, paint, PAINT_UV);
  } else if (kitF === "oni") {
    // босодзоку: хромированная пасть и подбородок-«деппа» на ладонь вперёд, в цвет кузова
    grille([[-0.5, 0.18], [0.5, 0.18], [0.44, 0.38], [-0.44, 0.38]], 0.03, TRIM.slats, TRIM.chrome);
    lip(0.2, 0.02, c.wide ? 0.34 : 0.26, paint, PAINT_UV, 0.04);
    lip(0.006, 0.006, c.wide ? 0.34 : 0.26, trim, TRIM.chrome, 0.065);
  } else if (kitF === "ural") {
    // кенгурятник из трубы и красная буксировочная проушина
    const col = new THREE.Color("#2b2c2f");
    const y = F.at(0, 0.3).y;
    const z = c.zf + 0.07;
    const hw = F.hw * 0.92;
    tube(trim, [new THREE.Vector3(-hw, y, z - 0.08), new THREE.Vector3(-hw * 0.9, y, z), new THREE.Vector3(hw * 0.9, y, z), new THREE.Vector3(hw, y, z - 0.08)], 0.024, col);
    for (const x of [-hw * 0.45, hw * 0.45]) tube(trim, [new THREE.Vector3(x, y, z), new THREE.Vector3(x, c.bottom(c.zf - 0.05) + 0.04, z - 0.06)], 0.02, col);
    const hook = new THREE.TorusGeometry(0.035, 0.009, 6, high ? 14 : 6);
    trim.add(hook, mat(F.hw * 0.62, c.bottom(c.zf - 0.05) + 0.07, c.zf + 0.04, 0, Math.PI / 2, 0), { uv: TRIM.tintGloss, color: new THREE.Color("#c8161d") });
    hook.dispose();
  } else if (kitF === "west") {
    // широкий рот, боковые утки и большой сплиттер на растяжках
    grille([[-0.66, 0.06], [0.66, 0.06], [0.6, 0.32], [-0.6, 0.32]], 0.04, TRIM.honeycomb, TRIM.gloss);
    grille([[0.76, 0.08], [0.95, 0.08], [0.95, 0.2], [0.78, 0.22]], 0.02, TRIM.honeycomb, undefined, true);
    lip(0.11, 0.01, c.wide ? 0.32 : 0.22, trim, TRIM.gloss, 0.022);
    if (high) {
      const yb = c.bottom(c.zf - 0.04) + 0.022;
      for (const x of [-F.hw * 0.55, F.hw * 0.55]) {
        const zs = c.zf + 0.1;
        tube(trim, [new THREE.Vector3(x, yb, zs), new THREE.Vector3(x, yb + 0.16, c.zf - 0.01)], 0.005, new THREE.Color("#b7bcc2"));
      }
    }
  }

  /* ---- tail lights */
  const tailO: THREE.Vector2[][] = (() => {
    switch (st.tail) {
      case "block": return [B.poly([[0.46, 0.5], [0.95, 0.5], [0.95, 0.86], [0.46, 0.86]], 0.015)];
      case "strip": return [B.poly([[0.36, 0.6], [0.96, 0.6], [0.96, 0.84], [0.36, 0.84]], 0.012)];
      case "quad": {
        const r = (B.y1 - B.y0) * 0.14;
        const a = B.at(0.52, 0.7);
        const b = B.at(0.8, 0.7);
        return [ellipse(a.x, a.y, r, r, high ? 20 : 8), ellipse(b.x, b.y, r, r, high ? 20 : 8)];
      }
      case "wrap": return [B.poly([[0.44, 0.58], [0.97, 0.6], [0.97, 0.86], [0.46, 0.84]], 0.03)];
      case "blade": return [B.poly([[0.5, 0.74], [0.97, 0.78], [0.96, 0.9], [0.52, 0.86]], 0.02)];
    }
  })();
  if (st.tail === "strip") {
    // full-width black panel between the lamps
    patch(pr.rear, B.poly([[-0.97, 0.58], [0.97, 0.58], [0.97, 0.86], [-0.97, 0.86]], 0.015), trim, { offset: 0.002, wall: 0.003, uv: TRIM.gloss, rings: 1 });
  }
  for (const ol of tailO) {
    if (!lamp(trim, tail, pr.rear, ol, tailRect, true, TRIM.gloss, high)) lamp(trim, tail, pr.rear, scaleOutline(ol, 0.7), tailRect, true, TRIM.gloss, high);
  }
  if (st.tail === "blade") {
    // light bar across the tail
    patch(pr.rear, B.poly([[-0.52, 0.81], [0.52, 0.81], [0.52, 0.85], [-0.52, 0.85]], 0.01), tail, { offset: 0.005, wall: 0.004, uvRect: tailRect, rings: 1 });
  }
  if (high) {
    // high-mount stop lamp
    const p = B.at(0, 0.92);
    const ok = patch(pr.rear, roundedRect(p.x, p.y, 0.22, 0.018, 0.006, 1), tail, { offset: 0.004, wall: 0.004, uvRect: tailRect, rings: 1 });
    void ok;
  }
  // rear plate
  {
    const p = B.at(0, 0.42);
    flatPlate(pr.rear, p.x, p.y, plateW, plateH, trim, jdm ? TRIM.plateJdm : TRIM.plate, false);
  }
  // diffuser
  if (kitR === "stock" && bR === "body") {
    patch(pr.rear, B.poly([[-0.7, 0.02], [0.7, 0.02], [0.62, 0.22], [-0.62, 0.22]], 0.03), trim, { offset: 0.003, wall: 0.004, uv: TRIM.matte, rings: 1 });
  } else if (kitR === "kaze" || kitR === "west" || kitR === "nord") {
    // диффузор с рёбрами: 4 у Kaze, 6 у Westcoast, 2 у Nordkante
    const fins = kitR === "west" ? 6 : kitR === "kaze" ? 4 : 2;
    const wD = kitR === "nord" ? 0.6 : 0.82;
    patch(pr.rear, B.poly([[-wD, 0.0], [wD, 0.0], [wD - 0.08, 0.26], [-(wD - 0.08), 0.26]], 0.03), trim, { offset: 0.003, wall: 0.004, uv: TRIM.gloss, rings: 1 });
    if (high || fins <= 4) {
      const finH = kitR === "west" ? 0.13 : 0.1;
      const fin = new THREE.BoxGeometry(0.008, finH, 0.26);
      const yb = c.bottom(-c.zf + 0.05) + finH / 2 - 0.01;
      for (let i = 0; i < fins; i++) {
        const X = -wD * 0.8 + (wD * 1.6 * (i + 0.5)) / fins - (wD * 1.6) / fins / 2 + (wD * 1.6) / fins / 2;
        const x = X * B.hw;
        trim.add(fin, mat(x, yb, -c.zf + 0.06), { uv: TRIM.gloss });
      }
      fin.dispose();
    }
  } else if (kitR === "ural") {
    const col = new THREE.Color("#2b2c2f");
    const y = B.at(0, 0.3).y;
    const z = -c.zf - 0.06;
    const hw = B.hw * 0.9;
    tube(trim, [new THREE.Vector3(-hw, y, z + 0.08), new THREE.Vector3(-hw * 0.9, y, z), new THREE.Vector3(hw * 0.9, y, z), new THREE.Vector3(hw, y, z + 0.08)], 0.022, col);
    const hook = new THREE.TorusGeometry(0.035, 0.009, 6, high ? 14 : 6);
    trim.add(hook, mat(-B.hw * 0.6, c.bottom(-c.zf + 0.05) + 0.07, -c.zf - 0.04, 0, Math.PI / 2, 0), { uv: TRIM.tintGloss, color: new THREE.Color("#c8161d") });
    hook.dispose();
  } else if (kitR === "oni") {
    // задний бампер с выштамповкой под трубы и хромовой полосой
    patch(pr.rear, B.poly([[-0.8, 0.04], [0.8, 0.04], [0.8, 0.16], [-0.8, 0.16]], 0.02), trim, { offset: 0.004, wall: 0.004, uv: TRIM.chrome, rings: 1 });
  }
  // wagon tailgate glass
  if (st.tailgateGlass) {
    patch(pr.rear, B.poly([[-0.82, 0.98], [0.82, 0.98], [0.76, 1.5], [-0.76, 1.5]], 0.04).map((v) => v), glass, { offset: 0.003, wall: 0.004, rings: 2 });
  }

  /* ---- exhaust tips */
  const exhaustLocal: THREE.Vector3[] = [];
  const ex = o.build.exhaust;
  const tipR = ex === "straight" || ex === "popcorn" ? 0.05 : ex === "sport" ? 0.042 : 0.032;
  const dual = c.spec.cylinders >= 6 || ex !== "stock";
  const takeyari = kitR === "oni";
  const tipUv = ex === "straight" || ex === "popcorn" ? TRIM.titanium : TRIM.chrome;
  const tipY = c.bottom(-c.zf + 0.08) + 0.02 + tipR;
  const tipXs = kitR === "west" ? (dual ? [-0.075, 0.075] : [0]) : takeyari ? [] : dual ? [-c.W * 0.3, c.W * 0.3] : [c.W * 0.3];
  if (takeyari) {
    // трубы такэяри: из-под бампера назад и в небо, срез под углом
    const chromeC = new THREE.Color("#e4e6ea");
    for (const sd of [-1, 1]) {
      const x0 = sd * c.W * 0.34;
      const y0 = c.bottom(-c.zf + 0.08) + 0.06;
      const pts = [
        new THREE.Vector3(x0, y0, -c.zf + 0.12),
        new THREE.Vector3(x0, y0 + 0.02, -c.zf - 0.12),
        new THREE.Vector3(x0 * 1.04, y0 + 0.55, -c.zf - 0.36),
        new THREE.Vector3(x0 * 1.08, y0 + 1.15, -c.zf - 0.5),
      ];
      tube(trim, pts, 0.042, chromeC);
      exhaustLocal.push(pts[3].clone().add(new THREE.Vector3(0, 0.05, -0.03)));
    }
  }
  for (const x of tipXs) {
    let zr = -c.zf;
    if (pr.rear.sample(x, tipY, tmpP, tmpN)) zr = tmpP.z;
    else if (pr.rear.sample(x, tipY + 0.05, tmpP, tmpN)) zr = tmpP.z;
    const zt = Math.min(zr, -c.zf + 0.05) - 0.035;
    const tube = new THREE.CylinderGeometry(tipR, tipR * 0.95, 0.24, high ? 20 : 8, 1, true);
    tube.rotateX(Math.PI / 2);
    trim.add(tube, mat(x, tipY, zt + 0.12), { uv: tipUv });
    trim.add(tube, mat(x, tipY, zt + 0.12, 0, 0, 0, 0.88, 0.88, 1), { uv: TRIM.hole, flip: true });
    tube.dispose();
    const rim = new THREE.TorusGeometry(tipR * 0.94, tipR * 0.07, 4, high ? 20 : 8);
    trim.add(rim, mat(x, tipY, zt), { uv: tipUv });
    rim.dispose();
    const cap = new THREE.CircleGeometry(tipR * 0.86, high ? 16 : 6);
    trim.add(cap, mat(x, tipY, zt + 0.06, 0, Math.PI, 0), { uv: TRIM.hole });
    cap.dispose();
    exhaustLocal.push(new THREE.Vector3(x, tipY, zt - 0.1));
  }

  /* ---- mirrors */
  {
    const zm = c.zAt(st.ws0) - 0.13;
    const ym = c.belt(zm) + 0.06;
    if (pr.side.sample(zm, ym - 0.05, tmpP, tmpN)) {
      const xs = tmpP.x - 0.01;
      const housing = new RoundedBoxGeometry(0.16, 0.1, 0.085, high ? 3 : 1, 0.035);
      const st0 = paint.vertexCount;
      const si0 = paint.idx.length;
      paint.add(housing, mat(xs + 0.12, ym + 0.02, zm - 0.005, 0.05, -0.1, -0.06), { uv: PAINT_UV });
      paint.mirrorX(st0, si0);
      housing.dispose();
      const disc = new THREE.CircleGeometry(1, high ? 16 : 6);
      const t0 = trim.vertexCount;
      const ti0 = trim.idx.length;
      trim.add(disc, mat(xs + 0.124, ym + 0.02, zm - 0.049, 0, Math.PI - 0.1, 0, 0.065, 0.038, 1), { uv: TRIM.chrome });
      const stalk = new RoundedBoxGeometry(0.07, 0.07, 0.11, 1, 0.012);
      trim.add(stalk, mat(xs + 0.025, ym - 0.035, zm + 0.01, 0, 0, -0.3), { uv: TRIM.black });
      stalk.dispose();
      trim.mirrorX(t0, ti0);
      disc.dispose();
    }
  }

  /* ---- door handles */
  if (high && !st.open) {
    const zh = c.zAt((st.windows[0]?.[1] ?? st.rr0) - 0.06);
    const yh = c.belt(zh) - 0.07;
    const z2 = st.windows.length >= 2 && (c.spec.body.style === "sedan" || c.spec.body.style === "wagon" || c.spec.body.style === "box") ? c.zAt(st.windows[1][1] - 0.06) : null;
    for (const z of z2 !== null ? [zh, z2] : [zh]) {
      patch(pr.side, roundedRect(z, yh, 0.13, 0.026, 0.012, 2), trim, { offset: 0.003, wall: 0.004, uv: st.lens === "box" ? TRIM.chrome : TRIM.gloss, mirror: true, rings: 1 });
    }
  }

  /* ---- side skirts */
  {
    const z0 = c.axleF - c.archR - 0.03;
    const z1 = c.axleR + c.archR + 0.03;
    const path: THREE.Vector3[] = [];
    const n = high ? 10 : 2;
    for (let i = 0; i <= n; i++) {
      const z = z0 + ((z1 - z0) * i) / n;
      const y = c.bottom(z) + 0.035;
      if (pr.side.sample(z, y, tmpP, tmpN)) path.push(new THREE.Vector3(tmpP.x - 0.004, c.bottom(z) - 0.012, z));
    }
    const sk = o.build.skirts;
    const prof: [number, number][] =
      sk === "kaze" ? [[-0.02, -0.01], [0.06, -0.01], [0.065, 0.0], [0.01, 0.025], [-0.02, 0.03]] // плоский клинок
      : sk === "nord" ? [[-0.02, 0], [0.022, 0], [0.03, 0.025], [0.02, 0.05], [-0.02, 0.06]] // скруглённый, в цвет
      : sk === "oni" ? [[-0.02, -0.02], [0.07, -0.02], [0.075, 0.1], [-0.02, 0.11]] // кирпич
      : sk === "west" ? [[-0.02, -0.012], [0.075, -0.012], [0.08, 0.0], [0.015, 0.03], [-0.02, 0.035]]
      : c.wide ? [[-0.02, 0], [0.035, 0], [0.04, 0.02], [0.0, 0.06], [-0.02, 0.06]] : [[-0.02, 0], [0.012, 0], [0.016, 0.03], [-0.02, 0.04]];
    const gbS = sk === "nord" || sk === "oni" ? paint : trim;
    const uvS = sk === "nord" || sk === "oni" ? PAINT_UV : TRIM.black;
    if (sk !== "ural") {
      const t0 = gbS.vertexCount;
      const ti0 = gbS.idx.length;
      sweep(gbS, path, prof, new THREE.Vector3(0, 1, 0), uvS);
      if (sk === "west" && high && path.length) {
        // плавник на заднем конце порога
        const e = path[path.length - 1];
        const finG = new THREE.BoxGeometry(0.006, 0.08, 0.12);
        gbS.add(finG, mat(e.x + 0.07, e.y + 0.035, e.z + 0.04), { uv: uvS });
        finG.dispose();
      }
      gbS.mirrorX(t0, ti0);
    }
  }

  /* ---- widebody rivets */
  if (c.wide && high) {
    const riv = new THREE.SphereGeometry(0.008, 6, 4);
    for (const za of [c.axleF, c.axleR]) {
      for (let i = 0; i <= 8; i++) {
        const a = Math.PI * (0.08 + (0.84 * i) / 8);
        const z = za + Math.cos(a) * (c.archR + 0.045);
        const y = WHEEL_R + Math.sin(a) * (c.archR + 0.045);
        if (pr.side.sample(z, y, tmpP, tmpN)) {
          for (const s of [1, -1]) trim.add(riv, mat(s * tmpP.x, tmpP.y, tmpP.z), { uv: TRIM.chrome });
        }
      }
    }
    riv.dispose();
  }

  /* ---- rear wing / duck tail */
  const deckZ = -c.zf + st.tailR + 0.3;
  if (o.build.wing === "gt") {
    const chord = 0.3;
    const span = Math.min(c.W * 0.96, c.W - 0.02);
    const yDeck = pr.top.depthAt(0, deckZ);
    const y = (Number.isFinite(yDeck) ? yDeck : c.belt(deckZ)) + 0.32;
    const foil = new THREE.Shape();
    const N = high ? 12 : 5;
    const up: THREE.Vector2[] = [];
    const lo: THREE.Vector2[] = [];
    for (let i = 0; i <= N; i++) {
      const t = i / N;
      const x = t * chord;
      const th = 0.6 * 0.12 * chord * (0.2969 * Math.sqrt(t) - 0.126 * t - 0.3516 * t * t + 0.2843 * t ** 3 - 0.1015 * t ** 4) * 5;
      const camber = 0.06 * chord * Math.sin(Math.PI * t);
      up.push(new THREE.Vector2(x, camber + th));
      lo.push(new THREE.Vector2(x, camber - th * 0.6));
    }
    foil.setFromPoints([...up, ...lo.reverse()]);
    const g = new THREE.ExtrudeGeometry(foil, { depth: span, bevelEnabled: false, curveSegments: 2 });
    g.translate(0, 0, -span / 2);
    // chord along -z (leading edge forward), extrusion along x
    trim.add(g, mat(0, y, deckZ + chord * 0.45, -0.08, -Math.PI / 2, 0), { uv: TRIM.gloss });
    g.dispose();
    const plate = new RoundedBoxGeometry(0.008, 0.2, chord + 0.08, 1, 0.003);
    for (const s of [1, -1]) {
      trim.add(plate, mat(s * (span / 2 + 0.004), y, deckZ + 0.02), { uvRect: TRIM.carbon });
      const yd = pr.top.depthAt(s * c.W * 0.27, deckZ + 0.05);
      const a = new THREE.Vector3(s * c.W * 0.27, Number.isFinite(yd) ? yd - 0.01 : y - 0.3, deckZ + 0.08);
      const b = new THREE.Vector3(s * c.W * 0.27, y + 0.01, deckZ + 0.02);
      const strut = new RoundedBoxGeometry(0.012, 1, 0.1, 1, 0.004);
      trim.add(strut, between(a, b), { uv: TRIM.black });
      strut.dispose();
    }
    plate.dispose();
  } else if (o.build.wing === "duck") {
    const z = -c.zf + st.tailR + 0.04;
    const path: THREE.Vector3[] = [];
    const n = high ? 14 : 4;
    for (let i = 0; i <= n; i++) {
      const x = (c.planHW(z) - 0.1) * (1 - (2 * i) / n);
      const yy = pr.top.depthAt(x, z);
      if (Number.isFinite(yy)) path.push(new THREE.Vector3(x, yy - 0.004, z));
    }
    sweep(paint, path, [[-0.07, 0], [0.04, 0], [0.05, 0.045], [0.035, 0.05], [-0.07, 0.008]], new THREE.Vector3(0, 0, -1), PAINT_UV);
  }

  /* ---- windshield wipers */
  if (high && !st.open) {
    const zw = c.zAt(st.ws0 + 0.03);
    for (const [x0, x1] of [[-0.55, 0.02], [0.05, 0.6]]) {
      const ya = pr.top.depthAt(x0 * c.W * 0.5, zw);
      const yb = pr.top.depthAt(x1 * c.W * 0.5, zw - 0.06);
      if (!Number.isFinite(ya) || !Number.isFinite(yb)) continue;
      const a = new THREE.Vector3(x0 * c.W * 0.5, ya + 0.008, zw);
      const b = new THREE.Vector3(x1 * c.W * 0.5, yb + 0.008, zw - 0.06);
      const blade = new THREE.BoxGeometry(0.012, 1, 0.01);
      trim.add(blade, between(a, b), { uv: TRIM.black });
      blade.dispose();
    }
  }

  /* ---- wagon roof rails */
  if (st.tailgateGlass && high) {
    for (const s of [1, -1]) {
      const path: THREE.Vector3[] = [];
      for (let i = 0; i <= 10; i++) {
        const z = c.zAt(st.ws1 + 0.08) + (c.zAt(2.9) - c.zAt(st.ws1 + 0.08)) * (i / 10);
        const sec = c.section(z);
        const x = s * (sec[8][0] + 0.005);
        const yy = pr.top.depthAt(x, z);
        if (Number.isFinite(yy)) path.push(new THREE.Vector3(x, yy + 0.035, z));
      }
      sweep(trim, path, rrect(0.025, 0.02, 0.008, 1), new THREE.Vector3(0, 1, 0), TRIM.alu);
    }
  }

  /* ---- interior + cage */
  if (high) interior(c, o, trim, glass);
  else lowInterior(c, trim);
  return { paint, glass, trim, head, tail, exhaustLocal, headPos };
}

/* --------------------------------------------------------------- interior */

function lowInterior(c: BodyCtx, trim: GeoBuilder): void {
  // dark tub below the belt line + two seat backs, so low-LOD glass never shows an empty shell
  const st = c.style;
  const z0 = c.zAt(st.ws0) - 0.25;
  const z1 = c.zAt(Math.min(st.rr0, 2.5)) + 0.05;
  const zc = (z0 + z1) / 2;
  const hw = c.planHW(zc) - 0.12;
  const yb = c.belt(zc) - 0.04;
  const box = new THREE.BoxGeometry(hw * 2, 0.3, Math.abs(z0 - z1));
  trim.add(box, mat(0, yb - 0.15, zc), { uv: TRIM.matte });
  box.dispose();
  const zs = c.zAt((st.ws1 + st.rr0) / 2) - 0.05;
  const h = Math.max(0.2, Math.min(0.5, c.top(zs) - yb - 0.12));
  const seat = new THREE.BoxGeometry(0.42, h, 0.1);
  for (const s of [1, -1]) trim.add(seat, mat(s * hw * 0.5, yb + h / 2 - 0.02, zs, -0.15), { uv: TRIM.matte });
  seat.dispose();
}

function interior(c: BodyCtx, o: DetailOpts, trim: GeoBuilder, glass: GeoBuilder): void {
  const st = c.style;
  const ic = new THREE.Color(o.interiorColor);
  const dark = new THREE.Color("#2a2b2e");
  const add = (g: THREE.BufferGeometry, m: THREE.Matrix4, uv: readonly number[], color?: THREE.Color) => {
    if (uv.length === 4) trim.add(g, m, { uvRect: uv as unknown as readonly [number, number, number, number], color });
    else trim.add(g, m, { uv: uv as unknown as readonly [number, number], color });
    g.dispose();
  };
  const zCowl = c.zAt(st.ws0);
  const zRoofF = c.zAt(st.ws1);
  const zRoofR = c.zAt(st.rr0);
  const zMid = (zRoofF + zRoofR) / 2;
  const zSeat = st.open ? c.zAt(st.ws0 + 0.38) - 0.35 : Math.min(zRoofF - 0.35, zMid + 0.18);
  const floor = c.bottom(zSeat) + 0.1;
  const innerHW = c.planHW(zSeat) - 0.1;
  const yBelt = c.belt(zSeat);
  const driverX = (o.rhd ? -1 : 1) * innerHW * 0.48;
  // floor / carpet / tunnel
  const floorEnd = Math.max(c.zAt(Math.min(st.rr0, 2.6)) - 0.2, c.axleR + 0.1);
  add(new THREE.BoxGeometry(innerHW * 2, 0.02, Math.abs(zCowl - floorEnd)), mat(0, floor, (zCowl + floorEnd) / 2), TRIM.tintMatte, dark);
  add(new RoundedBoxGeometry(0.2, 0.16, Math.abs(zCowl - zSeat) + 0.3, 2, 0.04), mat(0, floor + 0.08, (zCowl + zSeat) / 2 - 0.1), TRIM.tintSatin, dark);
  // dashboard: soft top pad + lower panel
  const dashZ = zCowl - 0.24;
  const dashY = yBelt - 0.03;
  add(new RoundedBoxGeometry(innerHW * 2 + 0.06, 0.2, 0.42, 3, 0.07), mat(0, dashY, dashZ), TRIM.tintSatin, dark);
  add(new RoundedBoxGeometry(innerHW * 2, 0.26, 0.2, 2, 0.04), mat(0, dashY - 0.2, dashZ - 0.05), TRIM.tintSatin, dark);
  // instrument binnacle facing the driver
  add(new RoundedBoxGeometry(0.34, 0.1, 0.16, 2, 0.04), mat(driverX, dashY + 0.1, dashZ - 0.12), TRIM.tintSatin, dark);
  add(new THREE.PlaneGeometry(0.3, 0.08), mat(driverX, dashY + 0.09, dashZ - 0.201, 0, Math.PI, 0), TRIM.gauges);
  // steering wheel + column
  const swZ = dashZ - 0.36;
  const swY = dashY + 0.02;
  const tilt = -0.42;
  add(new THREE.TorusGeometry(0.18, 0.017, 8, 28), mat(driverX, swY, swZ, tilt, 0, 0), TRIM.black);
  for (const a of [0, (Math.PI * 2) / 3, (Math.PI * 4) / 3]) {
    const m = new THREE.Matrix4().makeRotationX(tilt).multiply(new THREE.Matrix4().makeRotationZ(a + Math.PI / 2)).multiply(mat(0.09, 0, 0));
    m.premultiply(mat(driverX, swY, swZ));
    add(new THREE.BoxGeometry(0.17, 0.03, 0.014), m, TRIM.black);
  }
  add(new THREE.CylinderGeometry(0.045, 0.045, 0.02, 14), new THREE.Matrix4().makeRotationX(tilt + Math.PI / 2).premultiply(mat(driverX, swY, swZ)), TRIM.gloss);
  const colA = new THREE.Vector3(driverX, swY - 0.02, swZ + 0.02);
  const colB = new THREE.Vector3(driverX, dashY - 0.08, dashZ - 0.05);
  add(new THREE.CylinderGeometry(0.03, 0.04, 1, 10), between(colA, colB), TRIM.black);
  // seats
  const bucket = o.cage;
  const seatCol = bucket ? new THREE.Color("#1c1c1e") : ic;
  const shell = bucket ? new THREE.Color("#b01818") : ic;
  // scale seats to the cabin height (low supercars)
  const head = c.top(zSeat - 0.25) - floor - 0.07;
  const k = Math.max(0.55, Math.min(1, head / 0.95));
  for (const sx of [driverX, -driverX]) {
    const cy = floor + 0.2 * k;
    const seat = (g: THREE.BufferGeometry, x: number, y: number, z: number, rx: number, uv: readonly number[], col: THREE.Color) => {
      g.scale(1, k, 1);
      add(g, mat(x, cy + y * k, zSeat + z, rx), uv, col);
    };
    seat(new RoundedBoxGeometry(0.46, 0.12, 0.5, 2, 0.05), sx, 0, 0, 0, TRIM.fabric, seatCol);
    seat(new RoundedBoxGeometry(0.46, 0.62, 0.12, 2, 0.05), sx, 0.33, -0.24, -0.22, TRIM.fabric, seatCol);
    for (const s of [1, -1]) {
      seat(new RoundedBoxGeometry(0.07, bucket ? 0.6 : 0.5, 0.18, 2, 0.03), sx + s * 0.22, 0.3, -0.22, -0.22, bucket ? TRIM.tintGloss : TRIM.fabric, shell);
      seat(new RoundedBoxGeometry(0.07, 0.12, 0.46, 2, 0.03), sx + s * 0.22, 0.05, 0.01, 0, bucket ? TRIM.tintGloss : TRIM.fabric, shell);
    }
    seat(new RoundedBoxGeometry(bucket ? 0.36 : 0.26, 0.16, 0.1, 2, 0.04), sx, 0.72, -0.36, -0.22, TRIM.fabric, seatCol);
  }
  // rear seat / parcel shelf
  const rearZ = zSeat - 0.82;
  const style = c.spec.body.style;
  if (!st.open && style !== "hyper" && o.build.weight < 1 && rearZ > c.axleR + c.archR * 0.2) {
    add(new RoundedBoxGeometry(innerHW * 1.8, 0.14, 0.46, 2, 0.05), mat(0, floor + 0.2, rearZ), TRIM.fabric, ic);
    add(new RoundedBoxGeometry(innerHW * 1.8, 0.52, 0.12, 2, 0.05), mat(0, floor + 0.5, rearZ - 0.26, -0.28), TRIM.fabric, ic);
  }
  // door cards
  const dz0 = zCowl - 0.15;
  const dz1 = Math.max(zSeat - 0.55, c.axleR + c.archR);
  for (const s of [1, -1]) {
    add(new RoundedBoxGeometry(0.04, Math.max(0.2, yBelt - floor - 0.04), Math.abs(dz0 - dz1), 1, 0.015), mat(s * (innerHW + 0.04), (yBelt + floor) / 2, (dz0 + dz1) / 2), TRIM.tintSatin, dark);
  }
  // roll cage
  if (o.cage) cage(c, trim, zSeat, floor, innerHW);
  // roadster: separate windshield, roll hoops, folded top
  if (st.open) roadsterParts(c, trim, glass, zSeat, floor);
}

function tube(trim: GeoBuilder, pts: THREE.Vector3[], r: number, color: THREE.Color): void {
  if (pts.length < 2) return;
  const curve = new THREE.CatmullRomCurve3(pts, false, "catmullrom", 0.1);
  const g = new THREE.TubeGeometry(curve, Math.max(4, pts.length * 4), r, 7, false);
  trim.add(g, null, { uv: TRIM.tintGloss, color });
  g.dispose();
}

function cage(c: BodyCtx, trim: GeoBuilder, zSeat: number, floor: number, innerHW: number): void {
  const st = c.style;
  const col = new THREE.Color("#1d1e21");
  const r = 0.019;
  const zh = zSeat - 0.42;
  const sec = c.section(zh);
  const roofY = c.top(zh) - 0.09;
  const roofHW = Math.max(0.25, sec[7][0] - 0.09);
  const baseHW = innerHW - 0.02;
  const beltY = c.belt(zh);
  const hoop = [
    new THREE.Vector3(-baseHW, floor, zh),
    new THREE.Vector3(-baseHW, beltY, zh),
    new THREE.Vector3(-roofHW, roofY - 0.05, zh),
    new THREE.Vector3(-roofHW * 0.6, roofY, zh),
    new THREE.Vector3(roofHW * 0.6, roofY, zh),
    new THREE.Vector3(roofHW, roofY - 0.05, zh),
    new THREE.Vector3(baseHW, beltY, zh),
    new THREE.Vector3(baseHW, floor, zh),
  ];
  tube(trim, hoop, r, col);
  tube(trim, [new THREE.Vector3(-baseHW, floor + 0.05, zh), new THREE.Vector3(roofHW * 0.7, roofY - 0.02, zh)], r * 0.85, col);
  if (st.open) return;
  const zA0 = c.zAt(st.ws0) - 0.12;
  const zA1 = c.zAt(st.ws1) - 0.06;
  const secA = c.section(zA1);
  const aTopHW = Math.max(0.25, secA[7][0] - 0.08);
  const aTopY = c.top(zA1) - 0.08;
  for (const s of [1, -1]) {
    const aBase = new THREE.Vector3(s * (c.planHW(zA0) - 0.12), c.belt(zA0) - 0.05, zA0);
    const aTop = new THREE.Vector3(s * aTopHW, aTopY, zA1);
    tube(trim, [new THREE.Vector3(s * (c.planHW(zA0) - 0.12), floor, zA0 + 0.05), aBase, aTop, new THREE.Vector3(s * roofHW, roofY - 0.04, zh)], r, col);
    // door bars (X)
    tube(trim, [new THREE.Vector3(s * baseHW, floor + 0.08, zh), new THREE.Vector3(s * (c.planHW(zA0) - 0.12), c.belt(zA0) - 0.1, zA0)], r * 0.85, col);
    tube(trim, [new THREE.Vector3(s * baseHW, beltY - 0.05, zh), new THREE.Vector3(s * (c.planHW(zA0) - 0.12), floor + 0.1, zA0 + 0.03)], r * 0.85, col);
    // rear stays
    const zr = Math.max(zh - 0.7, c.axleR + 0.05);
    tube(trim, [new THREE.Vector3(s * roofHW, roofY - 0.04, zh), new THREE.Vector3(s * (c.planHW(zr) - 0.2), c.bottom(zr) + 0.45, zr)], r * 0.85, col);
  }
}

function roadsterParts(c: BodyCtx, trim: GeoBuilder, glass: GeoBuilder, zSeat: number, floor: number): void {
  const st = c.style;
  const z0 = c.zAt(st.ws0) - 0.02;
  const y0 = c.top(z0) + 0.01;
  const hw0 = c.planHW(z0) - 0.1;
  const h = c.H * 0.93 - y0;
  const rows = 4;
  const cols = 12;
  const base = glass.vertexCount;
  const frame: THREE.Vector3[][] = [[], [], [], []];
  const P = (t: number, s: number) => {
    const y = y0 + h * s;
    const z = z0 - h * s * 0.95 - 0.12 * t * t;
    const x = t * hw0 * (1 - 0.12 * s);
    return new THREE.Vector3(x, y, z);
  };
  for (let r = 0; r <= rows; r++) {
    for (let k = 0; k <= cols; k++) {
      const t = (k / cols) * 2 - 1;
      const s = r / rows;
      const p = P(t, s);
      const n = new THREE.Vector3(-t * 0.25, 0.65, 0.75).normalize();
      glass.vertex(p.x, p.y, p.z, n.x, n.y, n.z, 0.5, 0.5);
    }
  }
  for (let r = 0; r < rows; r++) {
    for (let k = 0; k < cols; k++) {
      const a = base + r * (cols + 1) + k;
      glass.quad(a, a + 1, a + cols + 2, a + cols + 1);
    }
  }
  for (let k = 0; k <= cols; k++) frame[0].push(P((k / cols) * 2 - 1, 1));
  for (let r = 0; r <= rows; r++) {
    frame[1].push(P(-1, r / rows));
    frame[2].push(P(1, r / rows));
  }
  const black = new THREE.Color("#151515");
  tube(trim, frame[0], 0.014, black);
  tube(trim, frame[1], 0.016, black);
  tube(trim, frame[2], 0.016, black);
  // roll hoops behind the headrests
  for (const s of [1, -1]) {
    const x = s * (c.planHW(zSeat) - 0.1) * 0.48;
    const zz = zSeat - 0.42;
    const yb = c.belt(zz);
    tube(trim, [new THREE.Vector3(x - 0.17, yb - 0.02, zz), new THREE.Vector3(x - 0.15, yb + 0.3, zz), new THREE.Vector3(x + 0.15, yb + 0.3, zz), new THREE.Vector3(x + 0.17, yb - 0.02, zz)], 0.018, new THREE.Color("#2a2a2a"));
  }
  // folded soft top under its boot
  const zt = zSeat - 0.7;
  const bootT = new RoundedBoxGeometry(c.planHW(zt) * 1.7, 0.1, 0.32, 2, 0.04);
  trim.add(bootT, mat(0, c.belt(zt) + 0.0, zt), { uv: TRIM.black });
  bootT.dispose();
  void floor;
}
