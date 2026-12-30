import * as THREE from "three";

/**
 * Аналитическое небо: однократное рассеяние Рэлея (голубое небо, красный закат) + Ми (ореол у солнца, дымка)
 * + дешёвая добавка многократного рассеяния + поглощение озоном (синий зенит в сумерках).
 * Воздушная масса — формула Kasten–Young; путь солнца до точки рассеяния укорачивается с высотой взгляда,
 * поэтому в зените на закате небо остаётся синим, а у горизонта — оранжево-красным.
 *
 * Одна и та же модель — в GLSL (SkyDome, env-карта) и в JS (цвета тумана/hemisphere/горизонта в atmosphere.ts),
 * поэтому дальние здания растворяются в небе без шва в любое время суток.
 */

const BR = [5.8, 13.5, 33.1];
const BM = [4, 4, 4];
const BO = [0.65, 1.88, 0.085];
export const SKY_K = { kR: 0.022, kM: 0.006, kO: 0.1, g: 0.8, cap: 10, alt: 0.7 };

function airmass(sinE: number): number {
  const e = Math.max(-1.5, (Math.asin(Math.max(-1, Math.min(1, sinE))) * 180) / Math.PI);
  return 1 / (Math.sin((Math.max(0, e) * Math.PI) / 180) + 0.50572 * Math.pow(e + 6.07995, -1.6364));
}

/** Яркость неба (линейный RGB) в направлении d при направлении на солнце s; mie — множитель дымки. */
export function skyRadiance(d: THREE.Vector3, s: THREE.Vector3, mie = 1, out = new THREE.Color()): THREE.Color {
  const { kR, kM, kO, g, cap, alt } = SKY_K;
  const mu = d.dot(s);
  const phR = 0.75 * (1 + mu * mu);
  const g2 = g * g;
  const phM = (1 - g2) / Math.pow(1 + g2 - 2 * g * mu, 1.5) / 4;
  const dy = Math.max(0, d.y);
  const mV = Math.min(cap, airmass(dy));
  const mS = airmass(s.y) * (1 - alt * Math.sqrt(dy));
  const c = [0, 0, 0];
  for (let i = 0; i < 3; i++) {
    const r = BR[i] * kR;
    const m = BM[i] * kM * mie;
    const ext = r + m;
    const tSun = Math.exp(-(ext * 0.55 + BO[i] * kO) * mS);
    const scat = 1 - Math.exp(-ext * mV);
    c[i] = (((r * phR + m * phM) / ext) * scat + (r / ext) * scat * 0.18) * tSun;
  }
  return out.setRGB(c[0], c[1], c[2]);
}

/** GLSL-версия той же модели: vec3 skyPhys(vec3 d, vec3 s, float mie). */
export const SKY_GLSL = /* glsl */ `
  float skyAirmass(float sinE){
    float e = max(-1.5, degrees(asin(clamp(sinE, -1.0, 1.0))));
    return 1.0 / (sin(radians(max(0.0, e))) + 0.50572 * pow(e + 6.07995, -1.6364));
  }
  vec3 skyPhys(vec3 d, vec3 s, float mie){
    const vec3 BR = vec3(5.8, 13.5, 33.1) * ${SKY_K.kR.toFixed(4)};
    const vec3 BO = vec3(0.65, 1.88, 0.085) * ${SKY_K.kO.toFixed(4)};
    vec3 bm = vec3(4.0 * ${SKY_K.kM.toFixed(4)} * mie);
    float mu = dot(d, s);
    float phR = 0.75 * (1.0 + mu * mu);
    const float g = ${SKY_K.g.toFixed(3)};
    float phM = (1.0 - g * g) / pow(1.0 + g * g - 2.0 * g * mu, 1.5) / 4.0;
    float dy = max(0.0, d.y);
    float mV = min(${SKY_K.cap.toFixed(1)}, skyAirmass(dy));
    float mS = skyAirmass(s.y) * (1.0 - ${SKY_K.alt.toFixed(3)} * sqrt(dy));
    vec3 ext = BR + bm;
    vec3 tSun = exp(-(ext * 0.55 + BO) * mS);
    vec3 scat = 1.0 - exp(-ext * mV);
    return ((BR * phR + bm * phM) / ext * scat + BR / ext * scat * 0.18) * tSun;
  }
`;

/** Средние цвета неба для света сцены: зенит, кольцо горизонта (≈2°), верхняя полусфера (для hemisphere/ambient). */
export function skyAverages(sunDir: THREE.Vector3, gain: number, mie = 1): { zenith: THREE.Color; horizon: THREE.Color; dome: THREE.Color } {
  const d = new THREE.Vector3();
  const c = new THREE.Color();
  const zenith = skyRadiance(d.set(0, 1, 0), sunDir, mie).multiplyScalar(gain);
  const horizon = new THREE.Color(0, 0, 0);
  const N = 24;
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2;
    d.set(Math.sin(a), 0.035, Math.cos(a)).normalize();
    horizon.add(skyRadiance(d, sunDir, mie, c));
  }
  horizon.multiplyScalar(gain / N);
  const dome = new THREE.Color(0, 0, 0);
  let n = 0;
  for (const el of [0.1, 0.35, 0.7, 1.2]) {
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      d.set(Math.cos(el) * Math.sin(a), Math.sin(el), Math.cos(el) * Math.cos(a));
      dome.add(skyRadiance(d, sunDir, mie, c).multiplyScalar(Math.cos(el)));
      n += Math.cos(el);
    }
  }
  dome.multiplyScalar(gain / n);
  return { zenith, horizon, dome };
}
