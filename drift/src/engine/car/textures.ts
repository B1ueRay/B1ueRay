import * as THREE from "three";
import { rng } from "./geo";

/* ------------------------------------------------------------------ helpers */

type Ctx = CanvasRenderingContext2D;

function canvas(w: number, h: number): [HTMLCanvasElement, Ctx] {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return [c, c.getContext("2d", { willReadFrequently: true })!];
}

function toTex(c: HTMLCanvasElement, srgb: boolean, wrap = false): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = 8;
  t.wrapS = t.wrapT = wrap ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}

/** Turn a greyscale height canvas into a tangent-space normal map. */
function heightToNormal(h: HTMLCanvasElement, strength: number, wrap = false): HTMLCanvasElement {
  const w = h.width;
  const hh = h.height;
  const src = h.getContext("2d")!.getImageData(0, 0, w, hh).data;
  const [c, g] = canvas(w, hh);
  const out = g.createImageData(w, hh);
  const at = (x: number, y: number) => {
    if (wrap) {
      x = (x + w) % w;
      y = (y + hh) % hh;
    } else {
      x = Math.max(0, Math.min(w - 1, x));
      y = Math.max(0, Math.min(hh - 1, y));
    }
    return src[(y * w + x) * 4] / 255;
  };
  for (let y = 0; y < hh; y++) {
    for (let x = 0; x < w; x++) {
      const dx = (at(x + 1, y) - at(x - 1, y)) * strength;
      // canvas y grows downwards, texture v upwards
      const dy = (at(x, y - 1) - at(x, y + 1)) * strength;
      const len = Math.hypot(dx, dy, 1);
      const i = (y * w + x) * 4;
      out.data[i] = ((-dx / len) * 0.5 + 0.5) * 255;
      out.data[i + 1] = ((-dy / len) * 0.5 + 0.5) * 255;
      out.data[i + 2] = ((1 / len) * 0.5 + 0.5) * 255;
      out.data[i + 3] = 255;
    }
  }
  g.putImageData(out, 0, 0);
  return c;
}

function grey(v: number): string {
  const k = Math.round(Math.max(0, Math.min(1, v)) * 255);
  return `rgb(${k},${k},${k})`;
}

function rgb(r: number, g: number, b: number): string {
  return `rgb(${Math.round(r * 255)},${Math.round(g * 255)},${Math.round(b * 255)})`;
}

export interface PbrAtlas {
  albedo: THREE.CanvasTexture;
  orm: THREE.CanvasTexture; // G = roughness, B = metalness
  normal: THREE.CanvasTexture;
  dispose(): void;
}

function pbr(albedo: HTMLCanvasElement, orm: HTMLCanvasElement, height: HTMLCanvasElement, strength: number): PbrAtlas {
  const a = toTex(albedo, true);
  const o = toTex(orm, false);
  const n = toTex(heightToNormal(height, strength), false);
  return { albedo: a, orm: o, normal: n, dispose: () => [a, o, n].forEach((t) => t.dispose()) };
}

/* ------------------------------------------------------------- trim atlas */

const TS = 512;
const cellUv = (i: number, size = TS): [number, number] => [(i * 32 + 16) / size, 1 - 16 / size];
const rectUv = (x: number, y: number, w: number, h: number, size = TS): [number, number, number, number] => [
  (x + 2) / size, 1 - (y + h - 2) / size, (x + w - 2) / size, 1 - (y + 2) / size,
];

/** Palette cells of the shared trim atlas (UV of each cell centre). */
export const TRIM = {
  black: cellUv(0),
  gloss: cellUv(1),
  rubber: cellUv(2),
  chrome: cellUv(3),
  alu: cellUv(4),
  tintGloss: cellUv(5),
  tintMatte: cellUv(6),
  tintSatin: cellUv(7),
  titanium: cellUv(8),
  reflector: cellUv(9),
  matte: cellUv(10),
  gunmetal: cellUv(11),
  amber: cellUv(12),
  redRefl: cellUv(13),
  white: cellUv(14),
  hole: cellUv(15),
  carbon: rectUv(0, 64, 128, 128),
  fabric: rectUv(128, 64, 128, 128),
  honeycomb: rectUv(256, 64, 256, 128),
  slats: rectUv(0, 192, 256, 64),
  plate: rectUv(256, 192, 256, 64),
  plateJdm: rectUv(256, 256, 128, 64),
  gauges: rectUv(384, 256, 128, 64),
} as const;

// albedo(rgb), roughness, metalness
const TRIM_CELLS: [number, number, number, number, number][] = [
  [0.035, 0.035, 0.038, 0.55, 0],
  [0.012, 0.012, 0.014, 0.08, 0],
  [0.025, 0.025, 0.025, 0.92, 0],
  [0.97, 0.97, 0.98, 0.04, 1],
  [0.72, 0.73, 0.75, 0.3, 1],
  [1, 1, 1, 0.26, 0.1],
  [1, 1, 1, 0.9, 0],
  [1, 1, 1, 0.6, 0],
  [0.55, 0.45, 0.62, 0.2, 1],
  [0.86, 0.86, 0.88, 0.12, 1],
  [0.02, 0.02, 0.02, 0.92, 0],
  [0.22, 0.23, 0.25, 0.35, 1],
  [0.95, 0.42, 0.03, 0.2, 0],
  [0.55, 0.02, 0.02, 0.2, 0],
  [0.82, 0.82, 0.8, 0.4, 0],
  [0, 0, 0, 1, 0],
];

export function makeTrimAtlas(): PbrAtlas {
  const [ac, a] = canvas(TS, TS);
  const [oc, o] = canvas(TS, TS);
  const [hc, h] = canvas(TS, TS);
  const R = rng(7);
  a.fillStyle = "#111";
  a.fillRect(0, 0, TS, TS);
  o.fillStyle = rgb(1, 0.5, 0);
  o.fillRect(0, 0, TS, TS);
  h.fillStyle = grey(0.5);
  h.fillRect(0, 0, TS, TS);
  TRIM_CELLS.forEach(([r, g, b, ro, me], i) => {
    a.fillStyle = rgb(r, g, b);
    a.fillRect(i * 32, 0, 32, 32);
    o.fillStyle = rgb(1, ro, me);
    o.fillRect(i * 32, 0, 32, 32);
  });
  // carbon twill
  for (let y = 0; y < 128; y += 8) {
    for (let x = 0; x < 128; x += 8) {
      const odd = ((x + y) / 8) % 4 < 2;
      const grd = a.createLinearGradient(x, y, odd ? x + 8 : x, odd ? y : y + 8);
      grd.addColorStop(0, "#0c0c0e");
      grd.addColorStop(0.5, odd ? "#2a2b30" : "#1a1b1f");
      grd.addColorStop(1, "#0c0c0e");
      a.fillStyle = grd;
      a.fillRect(x, 64 + y, 8, 8);
      h.fillStyle = grey(odd ? 0.6 : 0.4);
      h.fillRect(x, 64 + y, 8, 8);
    }
  }
  o.fillStyle = rgb(1, 0.22, 0);
  o.fillRect(0, 64, 128, 128);
  // fabric (tintable: light base)
  a.fillStyle = "#d8d8d8";
  a.fillRect(128, 64, 128, 128);
  for (let i = 0; i < 2500; i++) {
    const x = 128 + R() * 128;
    const y = 64 + R() * 128;
    a.fillStyle = grey(0.7 + R() * 0.25);
    a.fillRect(x, y, 1.5, 1.5);
    h.fillStyle = grey(0.35 + R() * 0.3);
    h.fillRect(x, y, 2, 2);
  }
  for (let y = 64; y < 192; y += 16) {
    a.fillStyle = "rgba(0,0,0,0.25)";
    a.fillRect(128, y, 128, 2); // quilted seams
    h.fillStyle = grey(0.2);
    h.fillRect(128, y, 128, 2);
  }
  o.fillStyle = rgb(1, 0.95, 0);
  o.fillRect(128, 64, 128, 128);
  // honeycomb grille
  a.fillStyle = "#020202";
  a.fillRect(256, 64, 256, 128);
  h.fillStyle = grey(0.05);
  h.fillRect(256, 64, 256, 128);
  const hexR = 9;
  for (let row = -1; row < 128 / (hexR * 1.5) + 1; row++) {
    for (let col = -1; col < 256 / (hexR * 1.732) + 1; col++) {
      const cx = 256 + col * hexR * 1.732 + (row % 2 ? hexR * 0.866 : 0);
      const cy = 64 + row * hexR * 1.5;
      for (const [ctx, fill, line] of [[a, "#010101", "#26272b"], [h, grey(0.0), grey(0.9)]] as const) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(256, 64, 256, 128);
        ctx.clip();
        ctx.beginPath();
        for (let k = 0; k < 6; k++) {
          const ang = Math.PI / 6 + (k * Math.PI) / 3;
          const px = cx + Math.cos(ang) * hexR;
          const py = cy + Math.sin(ang) * hexR;
          if (k === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fillStyle = fill;
        ctx.fill();
        ctx.lineWidth = 2.6;
        ctx.strokeStyle = line;
        ctx.stroke();
        ctx.restore();
      }
    }
  }
  o.fillStyle = rgb(1, 0.5, 0.2);
  o.fillRect(256, 64, 256, 128);
  // horizontal slat grille (80s)
  for (let y = 192; y < 256; y += 8) {
    a.fillStyle = "#050505";
    a.fillRect(0, y, 256, 8);
    a.fillStyle = "#2b2c30";
    a.fillRect(0, y + 1, 256, 3);
    h.fillStyle = grey(0.1);
    h.fillRect(0, y, 256, 8);
    h.fillStyle = grey(0.9);
    h.fillRect(0, y + 1, 256, 3);
  }
  o.fillStyle = rgb(1, 0.45, 0.1);
  o.fillRect(0, 192, 256, 64);
  // licence plates
  const plate = (x: number, y: number, w: number, hh: number, txt: string, jdm: boolean) => {
    a.fillStyle = "#151515";
    a.fillRect(x, y, w, hh);
    a.fillStyle = jdm ? "#f4f4ec" : "#f1f1f1";
    a.fillRect(x + 3, y + 3, w - 6, hh - 6);
    if (!jdm) {
      a.fillStyle = "#1c3fa8";
      a.fillRect(x + 3, y + 3, 18, hh - 6);
    }
    a.fillStyle = jdm ? "#1d5a2c" : "#111";
    a.font = `bold ${jdm ? 30 : 40}px monospace`;
    a.textAlign = "center";
    a.textBaseline = "middle";
    a.fillText(txt, x + w / 2 + (jdm ? 0 : 8), y + hh / 2 + (jdm ? 10 : 2));
    if (jdm) {
      a.font = "bold 14px monospace";
      a.fillText("湘南 330", x + w / 2, y + 14);
    }
    h.fillStyle = grey(0.6);
    h.fillRect(x + 3, y + 3, w - 6, hh - 6);
    o.fillStyle = rgb(1, 0.35, 0);
    o.fillRect(x, y, w, hh);
  };
  plate(256, 192, 256, 64, "SS 2026", false);
  plate(256, 256, 128, 64, "86-86", true);
  // gauge cluster
  a.fillStyle = "#050505";
  a.fillRect(384, 256, 128, 64);
  for (const [cx, r] of [[416, 26], [474, 26]] as const) {
    a.strokeStyle = "#ddd";
    a.lineWidth = 2;
    a.beginPath();
    a.arc(cx, 290, r, Math.PI * 0.75, Math.PI * 2.25);
    a.stroke();
    a.strokeStyle = "#ff3030";
    a.beginPath();
    a.moveTo(cx, 290);
    a.lineTo(cx + r * 0.8, 290 - r * 0.4);
    a.stroke();
  }
  o.fillStyle = rgb(1, 0.3, 0);
  o.fillRect(384, 256, 128, 64);
  return pbr(ac, oc, hc, 3);
}

/* ------------------------------------------------------------ wheel atlas */

/** Wheel atlas layout: palette row, tread bands, sidewall disc, brake disc. */
export const WHEEL = {
  rimPaint: cellUv(0),
  lip: cellUv(1),
  machined: cellUv(2),
  iron: cellUv(3),
  hat: cellUv(4),
  lug: cellUv(5),
  caliper: cellUv(6),
  rubber: cellUv(7),
  cap: cellUv(8),
  matte: cellUv(9),
  steel: cellUv(10),
  /** tread band k: u spans one pattern period, v spans the tread width */
  tread: (k: number): [number, number, number, number] => [0, 1 - (32 + 64 * (k + 1)) / TS, 0.5, 1 - (32 + 64 * k) / TS],
  /** sidewall disc centre & radius in UV */
  side: { cu: 384 / TS, cv: 1 - 160 / TS, r: 126 / TS },
  disc: { cu: 128 / TS, cv: 1 - 400 / TS, r: 108 / TS },
} as const;

const WHEEL_CELLS: [number, number, number, number, number][] = [
  [1, 1, 1, 0.28, 0.75],
  [0.96, 0.96, 0.97, 0.06, 1],
  [0.78, 0.79, 0.8, 0.22, 1],
  [0.42, 0.41, 0.4, 0.45, 1],
  [0.12, 0.12, 0.13, 0.6, 0.6],
  [0.92, 0.92, 0.93, 0.08, 1],
  [1, 1, 1, 0.28, 0.1],
  [0.03, 0.03, 0.03, 0.9, 0],
  [0.05, 0.05, 0.06, 0.3, 0.5],
  [0.02, 0.02, 0.02, 0.9, 0],
  [1, 1, 1, 0.55, 0.4],
];

export function makeWheelAtlas(): PbrAtlas {
  const [ac, a] = canvas(TS, TS);
  const [oc, o] = canvas(TS, TS);
  const [hc, h] = canvas(TS, TS);
  const R = rng(11);
  a.fillStyle = "#0a0a0a";
  a.fillRect(0, 0, TS, TS);
  o.fillStyle = rgb(1, 0.9, 0);
  o.fillRect(0, 0, TS, TS);
  h.fillStyle = grey(0.5);
  h.fillRect(0, 0, TS, TS);
  WHEEL_CELLS.forEach(([r, g, b, ro, me], i) => {
    a.fillStyle = rgb(r, g, b);
    a.fillRect(i * 32, 0, 32, 32);
    o.fillStyle = rgb(1, ro, me);
    o.fillRect(i * 32, 0, 32, 32);
  });
  // tread bands: x = circumference (one period = 256 px), y = across the width (64 px)
  for (let k = 0; k < 4; k++) {
    const y0 = 32 + 64 * k;
    a.fillStyle = "#1a1a1b";
    a.fillRect(0, y0, 256, 64);
    h.fillStyle = grey(0.8);
    h.fillRect(0, y0, 256, 64);
    for (let i = 0; i < 1800; i++) {
      const x = R() * 256;
      const y = y0 + R() * 64;
      a.fillStyle = `rgba(${R() < 0.5 ? "60,60,62" : "8,8,8"},0.35)`;
      a.fillRect(x, y, 1, 1);
    }
    const groove = (x: number, y: number, w: number, hh: number) => {
      a.fillStyle = "#060606";
      a.fillRect(x, y, w, hh);
      h.fillStyle = grey(0.05);
      h.fillRect(x, y, w, hh);
    };
    if (k === 0) {
      // street: 4 circumferential grooves + block sipes
      for (const gy of [9, 23, 39, 53]) groove(0, y0 + gy, 256, 3);
      for (let x = 0; x < 256; x += 16) {
        groove(x, y0, 2, 9);
        groove(x + 8, y0 + 12, 2, 11);
        groove(x + 4, y0 + 26, 2, 13);
        groove(x + 12, y0 + 42, 2, 11);
        groove(x, y0 + 56, 2, 8);
      }
    } else if (k === 1) {
      // semi-slick: 2 grooves + shoulder notches
      for (const gy of [22, 40]) groove(0, y0 + gy, 256, 3);
      for (let x = 0; x < 256; x += 32) {
        groove(x, y0, 3, 7);
        groove(x + 16, y0 + 57, 3, 7);
      }
    } else if (k === 2) {
      // slick: just wear marks
      for (let i = 0; i < 40; i++) {
        a.fillStyle = "rgba(40,40,40,0.4)";
        a.fillRect(R() * 256, y0 + 4 + R() * 56, 20 + R() * 40, 1);
      }
    } else {
      // rain / snow: directional V pattern with sipes
      a.lineWidth = 3;
      h.lineWidth = 3;
      for (let x = -64; x < 320; x += 16) {
        for (const [ctx, col] of [[a, "#050505"], [h, grey(0.05)]] as const) {
          ctx.strokeStyle = col;
          ctx.beginPath();
          ctx.moveTo(x, y0);
          ctx.lineTo(x + 20, y0 + 32);
          ctx.lineTo(x, y0 + 64);
          ctx.stroke();
        }
      }
      groove(0, y0 + 30, 256, 4);
    }
    o.fillStyle = rgb(1, k === 2 ? 0.75 : 0.92, 0);
    o.fillRect(0, y0, 256, 64);
  }
  // sidewall disc with raised lettering ring
  const cx = 384;
  const cy = 160;
  a.fillStyle = "#121213";
  a.beginPath();
  a.arc(cx, cy, 128, 0, Math.PI * 2);
  a.fill();
  h.fillStyle = grey(0.5);
  h.beginPath();
  h.arc(cx, cy, 128, 0, Math.PI * 2);
  h.fill();
  // concentric sidewall ribs
  for (const [r, v] of [[0.58, 0.75], [0.62, 0.35], [0.95, 0.7], [0.985, 0.3]] as const) {
    h.strokeStyle = grey(v);
    h.lineWidth = 2;
    h.beginPath();
    h.arc(cx, cy, r * 128, 0, Math.PI * 2);
    h.stroke();
  }
  const word = (txt: string, a0: number, size: number, color: string) => {
    for (const [ctx, col] of [[a, color], [h, grey(0.95)]] as const) {
      ctx.save();
      ctx.font = `bold ${size}px sans-serif`;
      ctx.fillStyle = col;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      let ang = a0;
      for (const ch of txt) {
        ctx.save();
        ctx.translate(cx + Math.cos(ang) * 101, cy + Math.sin(ang) * 101);
        ctx.rotate(ang + Math.PI / 2);
        ctx.fillText(ch, 0, 0);
        ctx.restore();
        ang += (size * 0.95) / 101;
      }
      ctx.restore();
    }
  };
  word("SIDEWAYS", -Math.PI * 0.8, 17, "#a2a2a2");
  word("SYNDICATE", Math.PI * 0.2, 17, "#a2a2a2");
  word("225/45R17", -Math.PI * 0.2, 11, "#8a8a8a");
  word("DRIFT", Math.PI * 0.75, 11, "#8a8a8a");
  o.fillStyle = rgb(1, 0.85, 0);
  o.fillRect(256, 32, 256, 256);
  // brake disc (drilled + slotted), centre (128,400)
  const dx = 128;
  const dy = 400;
  const grd = a.createRadialGradient(dx, dy, 40, dx, dy, 110);
  grd.addColorStop(0, "#77767a");
  grd.addColorStop(0.7, "#8c8b8e");
  grd.addColorStop(1, "#5c5a58");
  a.fillStyle = grd;
  a.fillRect(0, 288, 256, 224);
  h.fillStyle = grey(0.6);
  h.fillRect(0, 288, 256, 224);
  for (let i = 0; i < 900; i++) {
    const ang = R() * Math.PI * 2;
    const rr = 50 + R() * 58;
    a.strokeStyle = `rgba(${R() < 0.5 ? "40,40,40" : "170,170,170"},0.3)`;
    a.lineWidth = 0.6;
    a.beginPath();
    a.arc(dx, dy, rr, ang, ang + 0.4);
    a.stroke();
  }
  for (let i = 0; i < 36; i++) {
    const ang = (i / 36) * Math.PI * 2;
    for (const rr of [68, 86]) {
      const rr2 = rr + (i % 2 ? 9 : 0);
      a.fillStyle = "#08080a";
      a.beginPath();
      a.arc(dx + Math.cos(ang) * rr2, dy + Math.sin(ang) * rr2, 3.2, 0, Math.PI * 2);
      a.fill();
      h.fillStyle = grey(0.0);
      h.beginPath();
      h.arc(dx + Math.cos(ang) * rr2, dy + Math.sin(ang) * rr2, 3.2, 0, Math.PI * 2);
      h.fill();
    }
    if (i % 3 === 0) {
      for (const [ctx, col] of [[a, "#2a2a2c"], [h, grey(0.2)]] as const) {
        ctx.strokeStyle = col;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(dx, dy, 78, ang + 0.05, ang + 0.3);
        ctx.stroke();
      }
    }
  }
  o.fillStyle = rgb(1, 0.42, 1);
  o.fillRect(0, 288, 256, 224);
  return pbr(ac, oc, hc, 4);
}

/* ------------------------------------------------------------- lens atlas */

export type LensKit = "box" | "eighties" | "nineties" | "modern";
const LENS_ROW: Record<LensKit, number> = { box: 0, eighties: 1, nineties: 2, modern: 3 };

/** UV cell of a head (col 0) or tail (col 1) lens pattern. */
export function lensRect(kit: LensKit, tail: boolean): [number, number, number, number] {
  const r = LENS_ROW[kit];
  const x = tail ? 256 : 0;
  const y = r * 128;
  return [(x + 4) / TS, 1 - (y + 124) / TS, (x + 252) / TS, 1 - (y + 4) / TS];
}

export interface LensAtlas {
  albedo: THREE.CanvasTexture;
  emissive: THREE.CanvasTexture;
  dispose(): void;
}

export function makeLensAtlas(): LensAtlas {
  const [ac, a] = canvas(TS, TS);
  const [ec, e] = canvas(TS, TS);
  a.fillStyle = "#222";
  a.fillRect(0, 0, TS, TS);
  e.fillStyle = "#000";
  e.fillRect(0, 0, TS, TS);
  const reflector = (x: number, y: number, w: number, h: number) => {
    const g = a.createLinearGradient(x, y, x, y + h);
    g.addColorStop(0, "#d9dde2");
    g.addColorStop(0.5, "#7d8187");
    g.addColorStop(1, "#c8ccd2");
    a.fillStyle = g;
    a.fillRect(x, y, w, h);
  };
  const glow = (ctx: Ctx, x: number, y: number, r: number, col: string) => {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, col);
    g.addColorStop(0.55, col);
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  };
  // --- heads (column 0)
  // box: rectangular reflector with fresnel grid
  reflector(0, 0, 256, 128);
  a.strokeStyle = "rgba(255,255,255,0.35)";
  for (let x = 0; x < 256; x += 12) {
    a.beginPath();
    a.moveTo(x, 0);
    a.lineTo(x, 128);
    a.stroke();
  }
  for (let y = 0; y < 128; y += 12) {
    a.beginPath();
    a.moveTo(0, y);
    a.lineTo(256, y);
    a.stroke();
  }
  glow(e, 90, 64, 52, "#fff8e8");
  glow(e, 190, 64, 34, "#fff1d0");
  a.fillStyle = "#e08a1a";
  a.fillRect(220, 8, 32, 112);
  // eighties: wide rectangle reflector with horizontal ribs
  reflector(0, 128, 256, 128);
  for (let y = 132; y < 256; y += 10) {
    a.fillStyle = "rgba(255,255,255,0.3)";
    a.fillRect(0, y, 256, 2);
  }
  glow(e, 80, 192, 60, "#fff6e0");
  glow(e, 176, 192, 60, "#fff6e0");
  // nineties: twin projector bowls
  a.fillStyle = "#30333a";
  a.fillRect(0, 256, 256, 128);
  for (const cx of [70, 176]) {
    const g = a.createRadialGradient(cx, 320, 4, cx, 320, 50);
    g.addColorStop(0, "#ffffff");
    g.addColorStop(0.25, "#a7adb5");
    g.addColorStop(0.75, "#e2e6ea");
    g.addColorStop(1, "#4a4e55");
    a.fillStyle = g;
    a.beginPath();
    a.arc(cx, 320, 50, 0, Math.PI * 2);
    a.fill();
    glow(e, cx, 320, 46, "#ffffff");
  }
  a.fillStyle = "#d98a20";
  a.fillRect(230, 270, 22, 100);
  // modern: dark housing, projector + LED DRL strip
  a.fillStyle = "#15171b";
  a.fillRect(0, 384, 256, 128);
  for (const cx of [86, 150]) {
    const g = a.createRadialGradient(cx, 452, 2, cx, 452, 24);
    g.addColorStop(0, "#ffffff");
    g.addColorStop(0.4, "#9aa3ad");
    g.addColorStop(1, "#202329");
    a.fillStyle = g;
    a.beginPath();
    a.arc(cx, 452, 24, 0, Math.PI * 2);
    a.fill();
    glow(e, cx, 452, 26, "#f4f8ff");
  }
  a.fillStyle = "#e9eef5";
  a.fillRect(16, 406, 224, 8);
  e.fillStyle = "#ffffff";
  e.fillRect(16, 405, 224, 10);
  e.fillRect(220, 405, 10, 60);
  // --- tails (column 1)
  const red = (x: number, y: number, w: number, h: number) => {
    const g = a.createLinearGradient(x, y, x, y + h);
    g.addColorStop(0, "#5a0606");
    g.addColorStop(0.5, "#8c0d0b");
    g.addColorStop(1, "#4a0404");
    a.fillStyle = g;
    a.fillRect(x, y, w, h);
  };
  // box: segmented red/amber/white blocks with ribs
  red(256, 0, 256, 128);
  a.fillStyle = "#b8650c";
  a.fillRect(256 + 170, 0, 86, 128);
  a.fillStyle = "#d9d9d9";
  a.fillRect(256 + 110, 64, 60, 64);
  for (let x = 256; x < 512; x += 8) {
    a.fillStyle = "rgba(0,0,0,0.25)";
    a.fillRect(x, 0, 2, 128);
  }
  e.fillStyle = "#ff1a10";
  e.fillRect(256, 0, 110, 128);
  e.fillRect(256 + 110, 0, 60, 64);
  e.fillStyle = "#401000";
  e.fillRect(256 + 170, 0, 86, 128);
  // eighties: full strip with horizontal ribs
  red(256, 128, 256, 128);
  for (let y = 130; y < 256; y += 9) {
    a.fillStyle = "rgba(255,80,60,0.25)";
    a.fillRect(256, y, 256, 3);
  }
  a.fillStyle = "#c56b10";
  a.fillRect(256 + 200, 128, 56, 128);
  e.fillStyle = "#ff1a10";
  e.fillRect(256, 140, 200, 104);
  // nineties: round quad rings
  a.fillStyle = "#300404";
  a.fillRect(256, 256, 256, 128);
  for (const cx of [256 + 66, 256 + 190]) {
    const g = a.createRadialGradient(cx, 320, 10, cx, 320, 56);
    g.addColorStop(0, "#d9d2d0");
    g.addColorStop(0.35, "#8f0b0a");
    g.addColorStop(0.8, "#c01412");
    g.addColorStop(1, "#300404");
    a.fillStyle = g;
    a.beginPath();
    a.arc(cx, 320, 56, 0, Math.PI * 2);
    a.fill();
    e.strokeStyle = "#ff2412";
    e.lineWidth = 16;
    e.beginPath();
    e.arc(cx, 320, 40, 0, Math.PI * 2);
    e.stroke();
  }
  // modern: smoked lens with thin LED light blades
  a.fillStyle = "#1c0405";
  a.fillRect(256, 384, 256, 128);
  for (const y of [410, 440, 470]) {
    a.fillStyle = "#7a0a0a";
    a.fillRect(256 + 12, y, 232, 6);
    e.fillStyle = "#ff1c14";
    e.fillRect(256 + 12, y - 1, 232, 8);
  }
  e.fillStyle = "#ff1c14";
  e.fillRect(256 + 12, 404, 8, 80);
  const at = toTex(ac, true);
  const et = toTex(ec, true);
  return { albedo: at, emissive: et, dispose: () => [at, et].forEach((t) => t.dispose()) };
}

/* -------------------------------------------------------------- paint */

/** Tiny tileable normal map for metallic flakes under the clearcoat. */
export function makeFlakeNormal(): THREE.CanvasTexture {
  const N = 256;
  const [c, g] = canvas(N, N);
  const img = g.createImageData(N, N);
  const R = rng(3);
  for (let y = 0; y < N; y += 2) {
    for (let x = 0; x < N; x += 2) {
      const nx = (R() - 0.5) * 0.9;
      const ny = (R() - 0.5) * 0.9;
      const nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
      for (let k = 0; k < 4; k++) {
        const i = ((y + (k >> 1)) * N + x + (k & 1)) * 4;
        img.data[i] = (nx * 0.5 + 0.5) * 255;
        img.data[i + 1] = (ny * 0.5 + 0.5) * 255;
        img.data[i + 2] = (nz * 0.5 + 0.5) * 255;
        img.data[i + 3] = 255;
      }
    }
  }
  g.putImageData(img, 0, 0);
  const t = toTex(c, false, true);
  t.repeat.set(40, 40);
  return t;
}

/** A seam line in body UV space (u along the car, v around the section). */
export interface SeamLine {
  pts: [number, number][];
  /** stroke width in texels (at 1024) */
  w?: number;
  /** close the polyline */
  closed?: boolean;
}

export interface BodyLayout {
  seams: SeamLine[];
  /** u of front/rear axle and arch half-width in u */
  archU: [number, number];
  archDu: number;
  /** v of the sill corner (right side) and belt line */
  vSill: number;
  vBelt: number;
  vRocker: number;
}

const BS = 1024;

function drawSeams(g: Ctx, L: BodyLayout, groove: string, hl: string): void {
  g.lineCap = "round";
  g.lineJoin = "round";
  for (const s of L.seams) {
    for (const [col, dw, off] of [[hl, 1.2, 1.6], [groove, 0, 0]] as const) {
      g.strokeStyle = col;
      g.lineWidth = (s.w ?? 2.2) + dw;
      g.beginPath();
      s.pts.forEach(([u, v], i) => {
        const x = u * BS;
        const y = (1 - v) * BS + off;
        if (i === 0) g.moveTo(x, y);
        else g.lineTo(x, y);
      });
      if (s.closed) g.closePath();
      g.stroke();
    }
  }
}

/** Panel gaps + soft occlusion near the sills (map & aoMap of the paint). */
export function makeSeamTexture(L: BodyLayout): THREE.CanvasTexture {
  const [c, g] = canvas(BS, BS);
  g.fillStyle = "#fff";
  g.fillRect(0, 0, BS, BS);
  // soft occlusion towards the underside (v near 0 / 1 = bottom centre)
  for (const [v0, v1] of [[0, L.vSill], [1, 1 - L.vSill]]) {
    const y0 = (1 - v0) * BS;
    const y1 = (1 - v1) * BS;
    const grd = g.createLinearGradient(0, y0, 0, y1);
    grd.addColorStop(0, "rgba(40,40,40,1)");
    grd.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = grd;
    g.fillRect(0, Math.min(y0, y1), BS, Math.abs(y1 - y0));
  }
  drawSeams(g, L, "rgba(10,10,10,0.92)", "rgba(255,255,255,0.0)");
  return toTex(c, true);
}

export interface Weathered {
  map: THREE.CanvasTexture;
  mask: THREE.CanvasTexture; // R clearcoat, G roughness, B metalness
  bump: THREE.CanvasTexture;
  dispose(): void;
}

/**
 * Paint baked with rust, dirt and fading for worn cars. Rust grows from the
 * arches, sills and door bottoms; dirt from the bottom up.
 */
export function makeWeatheredPaint(L: BodyLayout, color: THREE.Color, cond: number, seed: number, metal: number, rough: number): Weathered {
  const R = rng(seed);
  const wear = Math.min(1, Math.max(0, (95 - cond) / 85));
  const rust = Math.min(1, Math.max(0, (75 - cond) / 65));
  const dirt = Math.min(1, Math.max(0, (100 - cond) / 70));
  const [mc, m] = canvas(BS, BS);
  const [kc, k] = canvas(BS, BS);
  const [bc, b] = canvas(BS, BS);
  // faded / oxidised base
  // THREE.Color holds linear values; getHexString() converts back to sRGB.
  const faded = color.clone().lerp(new THREE.Color(0.55, 0.53, 0.5), wear * 0.35);
  m.fillStyle = `#${faded.getHexString()}`;
  m.fillRect(0, 0, BS, BS);
  k.fillStyle = rgb(1 - wear * 0.6, Math.min(1, rough + wear * 0.35), metal * (1 - wear * 0.5));
  k.fillRect(0, 0, BS, BS);
  b.fillStyle = grey(0.5);
  b.fillRect(0, 0, BS, BS);
  // oxidised blotches on the top surfaces (v around 0.5)
  for (let i = 0; i < 60 * wear; i++) {
    const x = R() * BS;
    const y = (0.3 + R() * 0.4) * BS;
    const r = 20 + R() * 90;
    const grd = m.createRadialGradient(x, y, 0, x, y, r);
    grd.addColorStop(0, `rgba(210,205,195,${0.18 * wear})`);
    grd.addColorStop(1, "rgba(210,205,195,0)");
    m.fillStyle = grd;
    m.fillRect(x - r, y - r, r * 2, r * 2);
    const g2 = k.createRadialGradient(x, y, 0, x, y, r);
    g2.addColorStop(0, `rgba(0,240,0,${0.5 * wear})`);
    g2.addColorStop(1, "rgba(0,240,0,0)");
    k.fillStyle = g2;
    k.fillRect(x - r, y - r, r * 2, r * 2);
  }
  // dirt: from the bottom (both sides of the section) upwards
  for (const [vb, dir] of [[0, 1], [1, -1]] as const) {
    const y0 = (1 - vb) * BS;
    const y1 = (1 - (vb + dir * (L.vBelt * 0.9))) * BS;
    const grd = m.createLinearGradient(0, y0, 0, y1);
    grd.addColorStop(0, `rgba(92,74,52,${0.85 * dirt})`);
    grd.addColorStop(0.5, `rgba(110,92,68,${0.35 * dirt})`);
    grd.addColorStop(1, "rgba(110,92,68,0)");
    m.fillStyle = grd;
    m.fillRect(0, Math.min(y0, y1), BS, Math.abs(y1 - y0));
    const g2 = k.createLinearGradient(0, y0, 0, y1);
    g2.addColorStop(0, `rgba(0,230,0,${0.9 * dirt})`);
    g2.addColorStop(1, "rgba(0,230,0,0)");
    k.fillStyle = g2;
    k.fillRect(0, Math.min(y0, y1), BS, Math.abs(y1 - y0));
  }
  // dirt streaks running down from the sills / arches (short, soft)
  for (let i = 0; i < 70 * dirt; i++) {
    const x = R() * BS;
    const side = R() < 0.5;
    const vTop = L.vSill + (L.vRocker - L.vSill) * (1 + R() * 2.5);
    const y = (1 - (side ? vTop : 1 - vTop)) * BS;
    const len = 10 + R() * 40;
    const g2 = m.createLinearGradient(0, y, 0, side ? y + len : y - len);
    g2.addColorStop(0, `rgba(86,70,50,${0.05 + 0.12 * dirt})`);
    g2.addColorStop(1, "rgba(86,70,50,0)");
    m.fillStyle = g2;
    m.fillRect(x, side ? y : y - len, 1 + R() * 2, len);
  }
  // rust: clusters of irregular specks along the arch lips, sills and lower door edges
  const cluster = (u: number, v: number, size: number) => {
    const x0 = u * BS;
    const y0 = (1 - v) * BS;
    const grd = m.createRadialGradient(x0, y0, 0, x0, y0, size * 1.8);
    grd.addColorStop(0, "rgba(96,52,26,0.45)");
    grd.addColorStop(1, "rgba(96,52,26,0)");
    m.fillStyle = grd;
    m.fillRect(x0 - size * 2, y0 - size * 2, size * 4, size * 4);
    const nSpeck = Math.round(10 + size * 1.5);
    for (let j = 0; j < nSpeck; j++) {
      const a = R() * Math.PI * 2;
      const d = Math.pow(R(), 0.7) * size;
      const ox = x0 + Math.cos(a) * d * 1.4;
      const oy = y0 + Math.sin(a) * d * 0.8;
      const rr = (0.6 + R() * 2.2) * (1 - d / (size * 1.2));
      if (rr <= 0.2) continue;
      const t = R();
      m.fillStyle = t < 0.4 ? "#4a2a16" : t < 0.8 ? "#6a3a1c" : "#2e1c12";
      m.beginPath();
      m.ellipse(ox, oy, rr * 1.4, rr, R() * 3, 0, Math.PI * 2);
      m.fill();
      k.fillStyle = rgb(0, 0.95, 0);
      k.fillRect(ox - rr, oy - rr, rr * 2, rr * 2);
      b.fillStyle = grey(0.2 + R() * 0.3);
      b.fillRect(ox - rr, oy - rr, rr * 2, rr * 2);
    }
  };
  const nRust = Math.round(55 * rust);
  for (let i = 0; i < nRust; i++) {
    const pick = R();
    let u: number;
    let v: number;
    if (pick < 0.5) {
      const au = L.archU[R() < 0.5 ? 0 : 1];
      const ang = (0.1 + R() * 0.8) * Math.PI;
      u = au + Math.cos(ang) * L.archDu * 1.05;
      v = L.vSill + Math.sin(ang) * (L.vRocker - L.vSill) * 0.9;
    } else if (pick < 0.85) {
      u = 0.15 + R() * 0.7;
      v = L.vSill + R() * (L.vRocker - L.vSill) * 0.8;
    } else {
      u = R() < 0.5 ? R() * 0.08 : 0.92 + R() * 0.08;
      v = L.vSill + R() * (L.vBelt - L.vSill) * 0.6;
    }
    if (R() < 0.5) v = 1 - v;
    cluster(u, v, (3 + R() * 9) * (0.6 + rust));
  }
  // chips & scratches
  for (let i = 0; i < 400 * wear; i++) {
    const x = R() * BS;
    const y = R() * BS;
    m.fillStyle = R() < 0.5 ? "rgba(200,200,200,0.6)" : "rgba(60,40,30,0.7)";
    m.fillRect(x, y, 1 + R() * 2, 1 + R() * 2);
  }
  drawSeams(m, L, "rgba(12,10,8,0.9)", "rgba(255,255,255,0)");
  const mt = toTex(mc, true);
  const kt = toTex(kc, false);
  const bt = toTex(bc, false);
  return { map: mt, mask: kt, bump: bt, dispose: () => [mt, kt, bt].forEach((t) => t.dispose()) };
}

/** Soft rounded-rectangle contact shadow under the car. */
export function makeContactShadow(): THREE.CanvasTexture {
  const [c, g] = canvas(128, 256);
  const img = g.createImageData(128, 256);
  for (let y = 0; y < 256; y++) {
    for (let x = 0; x < 128; x++) {
      const dx = Math.max(0, Math.abs(x - 63.5) / 63.5 - 0.55) / 0.45;
      const dy = Math.max(0, Math.abs(y - 127.5) / 127.5 - 0.7) / 0.3;
      const d = Math.min(1, Math.hypot(dx, dy));
      const a = Math.pow(1 - d, 1.8) * 0.85;
      const i = (y * 128 + x) * 4;
      img.data[i] = 0;
      img.data[i + 1] = 0;
      img.data[i + 2] = 0;
      img.data[i + 3] = a * 255;
    }
  }
  g.putImageData(img, 0, 0);
  return toTex(c, false);
}
