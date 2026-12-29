import * as THREE from "three";
import type { Weather } from "../../data/world";

/**
 * Освещение и атмосфера под погоду. Одна таблица — для неба, тумана, солнца,
 * hemisphere-света, env-карты и экспозиции, чтобы всё совпадало между собой
 * (туман = цвет горизонта неба, env-карта = то же небо).
 */
export interface Atmosphere {
  /** Высота солнца (или луны ночью) над горизонтом, градусы; азимут, градусы. */
  elevation: number;
  azimuth: number;
  sunDir: THREE.Vector3;
  sunColor: THREE.Color;
  sunIntensity: number;
  /** Сила тени (1 — чёрная, 0.3 — едва заметная в пасмурную погоду). */
  shadowIntensity: number;
  skyTop: THREE.Color;
  skyHorizon: THREE.Color;
  skyGround: THREE.Color;
  /** Яркость диска солнца и ореола на небе. */
  sunPower: number;
  haze: number;
  clouds: number;
  stars: number;
  hemiSky: THREE.Color;
  hemiGround: THREE.Color;
  hemiIntensity: number;
  envIntensity: number;
  fogColor: THREE.Color;
  exposure: number;
  /** 0..1 — насколько мокрая дорога. */
  wetness: number;
  /** Доля площади под лужами (0..1). */
  puddles: number;
  night: boolean;
  /** Сила фонарей (световые пятна, PointLight). */
  lamps: number;
}

/**
 * Цвет прямого солнца по высоте: пропускание атмосферы по воздушной массе
 * (формула Kasten–Young) с рэлеевским спектральным наклоном. 40° → тёплый белый, 10° → золотой.
 */
export function sunColorAt(elevationDeg: number): THREE.Color {
  const e = Math.max(0.5, elevationDeg);
  const m = 1 / (Math.sin(THREE.MathUtils.degToRad(e)) + 0.50572 * Math.pow(e + 6.07995, -1.6364));
  const beta = [0.028, 0.068, 0.16];
  const c = beta.map((b) => Math.exp(-b * m));
  const mx = Math.max(...c);
  return new THREE.Color(c[0] / mx, c[1] / mx, c[2] / mx);
}

function dirFrom(elev: number, az: number): THREE.Vector3 {
  return new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - elev), THREE.MathUtils.degToRad(az));
}

const C = (s: THREE.ColorRepresentation) => new THREE.Color(s);

export function atmosphereFor(w: Weather): Atmosphere {
  const wet = w.surface === "wet";
  let a: Omit<Atmosphere, "sunDir" | "sunColor" | "fogColor"> & { sunTint?: THREE.Color };
  switch (w.id) {
    case "overcast":
      a = { elevation: 34, azimuth: 140, sunIntensity: 1.25, shadowIntensity: 0.45, skyTop: C("#7f8995"), skyHorizon: C("#b9c0c8"), skyGround: C("#4d5156"), sunPower: 0.08, haze: 0.18, clouds: 0.92, stars: 0, hemiSky: C("#c3cbd6"), hemiGround: C("#5a5650"), hemiIntensity: 1.25, envIntensity: 1.0, exposure: 1.05, wetness: 0, puddles: 0, night: false, lamps: 0 };
      break;
    case "rain":
      a = { elevation: 30, azimuth: 140, sunIntensity: 0.75, shadowIntensity: 0.3, skyTop: C("#59636e"), skyHorizon: C("#8d969f"), skyGround: C("#3b3e42"), sunPower: 0.03, haze: 0.1, clouds: 1, stars: 0, hemiSky: C("#a9b3bf"), hemiGround: C("#3f3d3a"), hemiIntensity: 1.15, envIntensity: 1.1, exposure: 1.12, wetness: 1, puddles: 0.32, night: false, lamps: 0.25 };
      break;
    case "snow":
      a = { elevation: 26, azimuth: 150, sunIntensity: 1.0, shadowIntensity: 0.5, skyTop: C("#9aa6b4"), skyHorizon: C("#d6dde5"), skyGround: C("#c4ccd4"), sunPower: 0.12, haze: 0.25, clouds: 0.85, stars: 0, hemiSky: C("#dde6f2"), hemiGround: C("#b8c0c8"), hemiIntensity: 1.0, envIntensity: 0.9, exposure: 0.92, wetness: 0, puddles: 0, night: false, lamps: 0 };
      break;
    case "fog":
      a = { elevation: 22, azimuth: 140, sunIntensity: 0.7, shadowIntensity: 0.35, skyTop: C("#a7aeb6"), skyHorizon: C("#bcc2c8"), skyGround: C("#8a8e92"), sunPower: 0.05, haze: 0.4, clouds: 0.6, stars: 0, hemiSky: C("#c6ccd2"), hemiGround: C("#6a6864"), hemiIntensity: 1.1, envIntensity: 0.9, exposure: 1.05, wetness: 0.25, puddles: 0, night: false, lamps: 0.35 };
      break;
    case "night":
      a = { elevation: 38, azimuth: 220, sunIntensity: 0.22, shadowIntensity: 0.55, skyTop: C("#03050c"), skyHorizon: C("#121726"), skyGround: C("#040405"), sunPower: 0.6, haze: 0.05, clouds: 0.25, stars: 1, hemiSky: C("#33405e"), hemiGround: C("#1c1712"), hemiIntensity: 0.4, envIntensity: 0.5, exposure: 1.6, wetness: 0, puddles: 0, night: true, lamps: 1, sunTint: C("#9db4ff") };
      break;
    case "nightRain":
      a = { elevation: 38, azimuth: 220, sunIntensity: 0.1, shadowIntensity: 0.4, skyTop: C("#04050a"), skyHorizon: C("#171822"), skyGround: C("#050506"), sunPower: 0, haze: 0, clouds: 1, stars: 0, hemiSky: C("#343b50"), hemiGround: C("#1a1612"), hemiIntensity: 0.38, envIntensity: 0.48, exposure: 1.65, wetness: 1, puddles: 0.38, night: true, lamps: 1, sunTint: C("#9db4ff") };
      break;
    default: // clear
      a = { elevation: 36, azimuth: 140, sunIntensity: w.sun, shadowIntensity: 0.92, skyTop: C("#2f6fc6"), skyHorizon: C("#c4d9ee"), skyGround: C("#4a4f55"), sunPower: 3, haze: 0.35, clouds: 0.28, stars: 0, hemiSky: C("#b9d3f2"), hemiGround: C("#5d5247"), hemiIntensity: 0.62, envIntensity: 0.85, exposure: 1.0, wetness: 0, puddles: 0, night: false, lamps: 0 };
  }
  const sunColor = a.sunTint ?? sunColorAt(a.elevation);
  // Туман = горизонт неба (ночью чуть светлее — городская засветка в дымке).
  const fogColor = a.skyHorizon.clone();
  if (wet && !a.night) fogColor.lerp(C("#9099a2"), 0.2);
  return { ...a, wetness: wet ? 1 : a.wetness, sunDir: dirFrom(a.elevation, a.azimuth), sunColor, fogColor };
}
