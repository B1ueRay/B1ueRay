import * as THREE from "three";

/**
 * Процедурные PBR-текстуры на canvas: альбедо + карта нормалей + карта шероховатости.
 * Высота считается в Float32Array (тайлящийся fbm + «щебень» + трещины), из неё — нормали и roughness.
 * Генерация кэшируется по ключу: повторная сборка мира не тратит 100+ мс на шум.
 * Новые CanvasTexture поверх одного canvas делят Source → в видеопамять грузятся один раз.
 */

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return [c, c.getContext("2d")!];
}

function noise(g: CanvasRenderingContext2D, w: number, h: number, base: [number, number, number], amp: number, count: number, size = 2): void {
  g.fillStyle = `rgb(${base.join(",")})`;
  g.fillRect(0, 0, w, h);
  for (let i = 0; i < count; i++) {
    const v = (Math.random() - 0.5) * amp;
    g.fillStyle = `rgba(${base.map((b) => Math.max(0, Math.min(255, b + v))).join(",")},0.9)`;
    const s = Math.random() * size + 0.5;
    g.fillRect(Math.random() * w, Math.random() * h, s, s);
  }
}

let maxAniso = 8;
/** Renderer сообщает анизотропию пресета (mobile 2 … ultra 16). */
export function setTextureAnisotropy(a: number): void {
  maxAniso = a;
}

function tex(c: HTMLCanvasElement, repeat = 1, srgb = true): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.anisotropy = maxAniso;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  return t;
}

// ---------------- шум ----------------
function rng(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
}

/** Тайлящийся value-noise fbm в [0,1]: период решётки кратен размеру. */
function fbm(w: number, h: number, cells: number, octaves: number, seed: number, gain = 0.5): Float32Array {
  const out = new Float32Array(w * h);
  const r = rng(seed);
  let amp = 1;
  let norm = 0;
  for (let o = 0; o < octaves; o++) {
    const cx = cells << o;
    const cy = Math.max(1, Math.round((cells << o) * (h / w)));
    const lat = new Float32Array(cx * cy);
    for (let i = 0; i < lat.length; i++) lat[i] = r();
    for (let y = 0; y < h; y++) {
      const fy = (y / h) * cy;
      const y0 = Math.floor(fy);
      const ty = fy - y0;
      const sy = ty * ty * (3 - 2 * ty);
      const r0 = (y0 % cy) * cx;
      const r1 = ((y0 + 1) % cy) * cx;
      for (let x = 0; x < w; x++) {
        const fx = (x / w) * cx;
        const x0 = Math.floor(fx);
        const tx = fx - x0;
        const sx = tx * tx * (3 - 2 * tx);
        const x1 = (x0 + 1) % cx;
        const a = lat[r0 + x0] + (lat[r0 + x1] - lat[r0 + x0]) * sx;
        const b = lat[r1 + x0] + (lat[r1 + x1] - lat[r1 + x0]) * sx;
        out[y * w + x] += (a + (b - a) * sy) * amp;
      }
    }
    norm += amp;
    amp *= gain;
  }
  for (let i = 0; i < out.length; i++) out[i] /= norm;
  return out;
}

interface Layers {
  w: number;
  h: number;
  /** Альбедо 0..255 (float для точности). */
  r: Float32Array;
  g: Float32Array;
  b: Float32Array;
  height: Float32Array;
  rough: Float32Array;
}

function layers(w: number, h: number): Layers {
  const n = w * h;
  return { w, h, r: new Float32Array(n), g: new Float32Array(n), b: new Float32Array(n), height: new Float32Array(n), rough: new Float32Array(n) };
}

/** Россыпь «камешков» заполнителя: светлее, выпуклые, чуть менее шероховатые. */
function aggregate(L: Layers, count: number, seed: number, rMin: number, rMax: number, light: number, rough: number): void {
  const r = rng(seed);
  const { w, h } = L;
  for (let k = 0; k < count; k++) {
    const cx = r() * w;
    const cy = r() * h;
    const rad = rMin + r() * (rMax - rMin);
    const lv = (r() - 0.35) * light;
    const hh = 0.15 + r() * 0.3;
    const R = Math.ceil(rad);
    for (let dy = -R; dy <= R; dy++)
      for (let dx = -R; dx <= R; dx++) {
        const d2 = (dx * dx + dy * dy) / (rad * rad);
        if (d2 > 1) continue;
        const x = (Math.floor(cx) + dx + w) % w;
        const y = (Math.floor(cy) + dy + h) % h;
        const i = y * w + x;
        const f = 1 - d2;
        L.r[i] += lv * f;
        L.g[i] += lv * f;
        L.b[i] += lv * f * 0.95;
        L.height[i] = Math.max(L.height[i], hh * Math.sqrt(f));
        L.rough[i] += (rough - L.rough[i]) * f * 0.6;
      }
  }
}

/** Трещины: случайные ломаные, тёмные, утопленные, шероховатые. */
function cracks(L: Layers, count: number, seed: number, len = 60): void {
  const r = rng(seed);
  const { w, h } = L;
  for (let k = 0; k < count; k++) {
    let x = r() * w;
    let y = r() * h;
    let a = r() * Math.PI * 2;
    const steps = 20 + Math.floor(r() * len);
    for (let s = 0; s < steps; s++) {
      a += (r() - 0.5) * 0.9;
      x += Math.cos(a) * 1.5;
      y += Math.sin(a) * 1.5;
      const ix = ((Math.floor(x) % w) + w) % w;
      const iy = ((Math.floor(y) % h) + h) % h;
      const i = iy * w + ix;
      L.r[i] *= 0.45;
      L.g[i] *= 0.45;
      L.b[i] *= 0.45;
      L.height[i] -= 0.8;
      L.rough[i] = 1;
    }
  }
}

/** Прямоугольник разметки с износом (по шуму wear). */
function paint(L: Layers, x0: number, y0: number, pw: number, ph: number, col: [number, number, number], wear: Float32Array, wearAmt: number): void {
  const { w, h } = L;
  for (let y = Math.max(0, Math.floor(y0)); y < Math.min(h, Math.ceil(y0 + ph)); y++)
    for (let x = Math.max(0, Math.floor(x0)); x < Math.min(w, Math.ceil(x0 + pw)); x++) {
      const i = y * w + x;
      const k = Math.max(0, Math.min(1, (wear[i] - wearAmt) * 6 + 0.5));
      L.r[i] += (col[0] - L.r[i]) * k;
      L.g[i] += (col[1] - L.g[i]) * k;
      L.b[i] += (col[2] - L.b[i]) * k;
      L.rough[i] += (0.55 - L.rough[i]) * k;
      L.height[i] += 0.35 * k;
    }
}

export interface SurfaceSet {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

interface Baked {
  albedo: HTMLCanvasElement;
  normal: HTMLCanvasElement;
  rough: HTMLCanvasElement;
}

function bake(L: Layers, normalStrength: number): Baked {
  const { w, h } = L;
  const [ca, ga] = canvas(w, h);
  const [cn, gn] = canvas(w, h);
  const [cr, gr] = canvas(w, h);
  const ia = ga.createImageData(w, h);
  const inn = gn.createImageData(w, h);
  const ir = gr.createImageData(w, h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const o = i * 4;
      ia.data[o] = L.r[i];
      ia.data[o + 1] = L.g[i];
      ia.data[o + 2] = L.b[i];
      ia.data[o + 3] = 255;
      const hl = L.height[y * w + ((x - 1 + w) % w)];
      const hr = L.height[y * w + ((x + 1) % w)];
      const hu = L.height[((y - 1 + h) % h) * w + x];
      const hd = L.height[((y + 1) % h) * w + x];
      // canvas-y вниз, v вверх (flipY): dh/dv = −dh/dy
      let nx = -(hr - hl) * normalStrength;
      let ny = (hd - hu) * normalStrength;
      const inv = 1 / Math.hypot(nx, ny, 1);
      nx *= inv;
      ny *= inv;
      inn.data[o] = (nx * 0.5 + 0.5) * 255;
      inn.data[o + 1] = (ny * 0.5 + 0.5) * 255;
      inn.data[o + 2] = (inv * 0.5 + 0.5) * 255;
      inn.data[o + 3] = 255;
      const rv = Math.max(0, Math.min(1, L.rough[i])) * 255;
      ir.data[o] = rv;
      ir.data[o + 1] = rv; // three читает roughness из G
      ir.data[o + 2] = rv;
      ir.data[o + 3] = 255;
    }
  ga.putImageData(ia, 0, 0);
  gn.putImageData(inn, 0, 0);
  gr.putImageData(ir, 0, 0);
  return { albedo: ca, normal: cn, rough: cr };
}

const cache = new Map<string, Baked>();
function cached(key: string, make: () => Baked): SurfaceSet {
  let b = cache.get(key);
  if (!b) cache.set(key, (b = make()));
  return { map: tex(b.albedo), normalMap: tex(b.normal, 1, false), roughnessMap: tex(b.rough, 1, false) };
}

/** Базовый асфальт: тёмное вяжущее + светлый щебень + заплатки + трещины. */
function asphaltLayers(w: number, h: number, seed: number, base: [number, number, number]): Layers {
  const L = layers(w, h);
  const macro = fbm(w, h, 4, 4, seed, 0.55);
  const fine = fbm(w, h, 32, 3, seed + 1, 0.5);
  for (let i = 0; i < w * h; i++) {
    const v = (macro[i] - 0.5) * 22 + (fine[i] - 0.5) * 16;
    L.r[i] = base[0] + v;
    L.g[i] = base[1] + v;
    L.b[i] = base[2] + v * 1.05;
    L.height[i] = fine[i] * 0.06;
    L.rough[i] = 0.9 - (macro[i] - 0.5) * 0.12;
  }
  // заплатки свежего (более тёмного и гладкого) асфальта
  const r = rng(seed + 7);
  for (let k = 0; k < 3; k++) {
    const px = r() * w;
    const py = r() * h;
    const pw = 40 + r() * 90;
    const ph = 30 + r() * 70;
    for (let y = Math.floor(py); y < py + ph; y++)
      for (let x = Math.floor(px); x < px + pw; x++) {
        const i = (y % h) * w + (x % w);
        L.r[i] *= 0.78;
        L.g[i] *= 0.78;
        L.b[i] *= 0.8;
        L.rough[i] = 0.78;
      }
  }
  aggregate(L, Math.round((w * h) / 5), seed + 2, 0.45, 1.1, 26, 0.74);
  cracks(L, Math.round((w * h) / 22000), seed + 3);
  return L;
}

export function asphaltSet(): SurfaceSet {
  return cached("asphalt", () => bake(asphaltLayers(512, 512, 11, [62, 62, 64]), 1.1));
}

export function roadSet(): SurfaceSet {
  return cached("road", () => {
    const w = 256;
    const h = 512;
    const L = asphaltLayers(w, h, 21, [54, 54, 57]);
    const wear = fbm(w, h, 8, 3, 99, 0.5);
    // колея: по полосам наката асфальт светлее и глаже
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const u = x / w;
        const track = Math.exp(-(((u - 0.3) / 0.07) ** 2)) + Math.exp(-(((u - 0.7) / 0.07) ** 2));
        const i = y * w + x;
        L.r[i] += track * 6;
        L.g[i] += track * 6;
        L.b[i] += track * 6;
        L.rough[i] -= track * 0.12;
      }
    const white: [number, number, number] = [228, 228, 218];
    for (let y = 0; y < h; y += 128) paint(L, 124, y, 8, 64, white, wear, 0.32);
    paint(L, 6, 0, 5, h, white, wear, 0.38);
    paint(L, 245, 0, 5, h, white, wear, 0.38);
    return bake(L, 1.1);
  });
}

export function parkingSet(): SurfaceSet {
  return cached("parking", () => {
    const L = asphaltLayers(512, 512, 31, [64, 64, 66]);
    const wear = fbm(512, 512, 8, 3, 77, 0.5);
    const white: [number, number, number] = [232, 232, 222];
    for (let x = 0; x < 512; x += 64) {
      paint(L, x, 0, 4, 180, white, wear, 0.36);
      paint(L, x, 332, 4, 180, white, wear, 0.36);
    }
    return bake(L, 1.1);
  });
}

export function concreteSet(): SurfaceSet {
  return cached("concrete", () => {
    const w = 512;
    const L = layers(w, w);
    const macro = fbm(w, w, 4, 4, 41, 0.55);
    const fine = fbm(w, w, 64, 2, 42, 0.5);
    const stain = fbm(w, w, 6, 3, 43, 0.5);
    for (let i = 0; i < w * w; i++) {
      const v = (macro[i] - 0.5) * 26 + (fine[i] - 0.5) * 14 - Math.max(0, stain[i] - 0.6) * 90;
      L.r[i] = 128 + v;
      L.g[i] = 128 + v;
      L.b[i] = 126 + v;
      L.height[i] = fine[i] * 0.25;
      L.rough[i] = 0.86 - Math.max(0, stain[i] - 0.6) * 0.6;
    }
    aggregate(L, 9000, 44, 0.5, 1.0, 14, 0.8);
    // деформационные швы плит
    for (let k = 0; k <= w; k += 128)
      for (let t = 0; t < w; t++) {
        for (const [x, y] of [[k % w, t], [t, k % w]]) {
          const i = y * w + x;
          L.r[i] *= 0.55;
          L.g[i] *= 0.55;
          L.b[i] *= 0.55;
          L.height[i] -= 0.7;
          L.rough[i] = 1;
        }
      }
    cracks(L, 10, 45, 40);
    return bake(L, 1.2);
  });
}

export function grassSet(): SurfaceSet {
  return cached("grass", () => {
    const w = 512;
    const L = layers(w, w);
    const macro = fbm(w, w, 4, 4, 51, 0.55);
    const blades = fbm(w, w, 128, 2, 52, 0.5);
    const dry = fbm(w, w, 8, 3, 53, 0.5);
    for (let i = 0; i < w * w; i++) {
      const d = Math.max(0, dry[i] - 0.55) * 2.2;
      const v = (blades[i] - 0.5) * 40 + (macro[i] - 0.5) * 24;
      L.r[i] = 66 + v + d * 50;
      L.g[i] = 84 + v + d * 22;
      L.b[i] = 44 + v * 0.6;
      L.height[i] = blades[i];
      L.rough[i] = 0.95;
    }
    return bake(L, 3);
  });
}

export function dirtSet(): SurfaceSet {
  return cached("dirt", () => {
    const w = 512;
    const L = layers(w, w);
    const macro = fbm(w, w, 4, 5, 61, 0.55);
    const fine = fbm(w, w, 48, 2, 62, 0.5);
    for (let i = 0; i < w * w; i++) {
      const v = (macro[i] - 0.5) * 36 + (fine[i] - 0.5) * 18;
      L.r[i] = 94 + v;
      L.g[i] = 83 + v;
      L.b[i] = 66 + v * 0.9;
      L.height[i] = macro[i] * 0.6 + fine[i] * 0.4;
      L.rough[i] = 0.97;
    }
    aggregate(L, 14000, 63, 0.6, 1.6, 26, 0.85);
    return bake(L, 1.6);
  });
}

// ---- совместимые с прежним API функции (возвращают только альбедо) ----
export function asphaltTexture(): THREE.CanvasTexture {
  return asphaltSet().map;
}
export function roadTexture(): THREE.CanvasTexture {
  return roadSet().map;
}
export function parkingTexture(): THREE.CanvasTexture {
  return parkingSet().map;
}
export function concreteTexture(): THREE.CanvasTexture {
  return concreteSet().map;
}
export function grassTexture(): THREE.CanvasTexture {
  return grassSet().map;
}
export function dirtTexture(): THREE.CanvasTexture {
  return dirtSet().map;
}

/**
 * Макро-шум для разбивки тайлинга и маски луж (каналы — разные масштабы/сиды).
 * Сэмплируется в мировых координатах раз на ~64 м, линейный, без sRGB.
 */
export function macroNoiseTexture(): THREE.CanvasTexture {
  let b = cache.get("macro");
  if (!b) {
    const w = 256;
    const a = fbm(w, w, 4, 5, 71, 0.55);
    const p = fbm(w, w, 6, 4, 72, 0.5);
    const c = fbm(w, w, 16, 3, 73, 0.5);
    const [cv, g] = canvas(w, w);
    const img = g.createImageData(w, w);
    for (let i = 0; i < w * w; i++) {
      img.data[i * 4] = a[i] * 255;
      img.data[i * 4 + 1] = p[i] * 255;
      img.data[i * 4 + 2] = c[i] * 255;
      img.data[i * 4 + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    b = { albedo: cv, normal: cv, rough: cv };
    cache.set("macro", b);
  }
  const t = tex(b.albedo, 1, false);
  t.anisotropy = 1;
  return t;
}

/** Мягкое пятно света от фонаря на асфальте (линейная яркость в R). */
export function lightPoolTexture(): THREE.CanvasTexture {
  const [c, g] = canvas(128, 128);
  const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grd.addColorStop(0, "rgba(255,255,255,1)");
  grd.addColorStop(0.25, "rgba(200,200,200,1)");
  grd.addColorStop(0.6, "rgba(70,70,70,1)");
  grd.addColorStop(1, "rgba(0,0,0,1)");
  g.fillStyle = grd;
  g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.NoColorSpace;
  return t;
}

export function facadeTexture(kind: string): { map: THREE.CanvasTexture; emissive: THREE.CanvasTexture; roughness: THREE.CanvasTexture } {
  const S = 256;
  const [c, g] = canvas(S, S);
  const [e, ge] = canvas(S, S);
  const [rc, gr] = canvas(S, S);
  const base: [number, number, number] = kind === "house" ? [150, 132, 112] : kind === "garages" ? [110, 112, 108] : kind === "retail" ? [190, 192, 196] : [124, 128, 132];
  noise(g, S, S, base, 26, 12000, 3);
  // потёки и грязь снизу вверх
  const dirt = g.createLinearGradient(0, S, 0, S * 0.55);
  dirt.addColorStop(0, "rgba(30,28,24,0.35)");
  dirt.addColorStop(1, "rgba(30,28,24,0)");
  g.fillStyle = dirt;
  g.fillRect(0, 0, S, S);
  ge.fillStyle = "#000";
  ge.fillRect(0, 0, S, S);
  gr.fillStyle = "rgb(225,225,225)";
  gr.fillRect(0, 0, S, S);
  if (kind === "garages") {
    for (let x = 8; x < S; x += 64) {
      g.fillStyle = `rgb(${70 + Math.random() * 40},${60 + Math.random() * 30},${50})`;
      g.fillRect(x, 70, 48, 180);
      g.strokeStyle = "rgba(0,0,0,0.4)";
      for (let y = 80; y < 250; y += 12) { g.beginPath(); g.moveTo(x, y); g.lineTo(x + 48, y); g.stroke(); }
      gr.fillStyle = "rgb(140,140,140)";
      gr.fillRect(x, 70, 48, 180);
    }
  } else {
    const warm = ["#ffcf7a", "#ffd9a0", "#ffb45e", "#fff0d0"];
    const cool = ["#bfe0ff", "#d8ecff", "#9fd0ff"];
    for (let y = 16; y < S; y += 64) {
      for (let x = 12; x < S; x += 48) {
        // рама и подоконник
        g.fillStyle = "rgba(40,40,40,0.6)";
        g.fillRect(x - 2, y - 2, 30, 38);
        g.fillStyle = "rgba(220,220,215,0.5)";
        g.fillRect(x - 3, y + 34, 32, 3);
        // стекло: тёмное, с отражением неба сверху
        const gl = g.createLinearGradient(0, y, 0, y + 34);
        gl.addColorStop(0, "rgba(70,86,104,0.95)");
        gl.addColorStop(1, "rgba(22,28,36,0.95)");
        g.fillStyle = gl;
        g.fillRect(x, y, 26, 34);
        gr.fillStyle = "rgb(30,30,30)";
        gr.fillRect(x, y, 26, 34);
        if (Math.random() < 0.38) {
          const col = Math.random() < 0.7 ? warm[Math.floor(Math.random() * warm.length)] : cool[Math.floor(Math.random() * cool.length)];
          const k = 0.45 + Math.random() * 0.55;
          ge.globalAlpha = k;
          ge.fillStyle = col;
          ge.fillRect(x, y, 26, 34);
          // штора / жалюзи
          if (Math.random() < 0.4) {
            ge.globalAlpha = 1;
            ge.fillStyle = "rgba(0,0,0,0.55)";
            ge.fillRect(x, y, 26, 8 + Math.random() * 18);
          }
          ge.globalAlpha = 1;
        }
      }
    }
  }
  return { map: tex(c), emissive: tex(e), roughness: tex(rc, 1, false) };
}

export function stripeTexture(a: string, b: string): THREE.CanvasTexture {
  const [c, g] = canvas(64, 64);
  g.fillStyle = a;
  g.fillRect(0, 0, 64, 64);
  g.fillStyle = b;
  for (let i = -64; i < 64; i += 16) {
    g.beginPath();
    g.moveTo(i, 64); g.lineTo(i + 8, 64); g.lineTo(i + 72, 0); g.lineTo(i + 64, 0);
    g.fill();
  }
  return tex(c);
}

export function labelTexture(text: string, color = "#ffffff", bg = "rgba(0,0,0,0.55)"): THREE.CanvasTexture {
  const [c, g] = canvas(512, 128);
  g.fillStyle = bg;
  g.beginPath();
  g.roundRect(4, 4, 504, 120, 20);
  g.fill();
  g.font = "bold 52px system-ui, sans-serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillStyle = color;
  g.fillText(text, 256, 66, 480);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
