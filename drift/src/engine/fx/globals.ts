import * as THREE from "three";
import { QUALITY_PRESETS, type QualityPreset, type Settings } from "../../core/settings";

/**
 * Общее состояние рендера, которое нужно и Renderer, и World, и эффектам.
 * Связка через модуль (а не через конструкторы), чтобы не менять публичные API
 * World/Particles, которые создают main.ts и session.ts.
 */

/** Слой «мягких» прозрачных эффектов (дым, осадки, огонь): рисуется после AO и читает глубину сцены. */
export const LAYER_FX = 5;
/** Слой земли/дорог: не попадает в планарное отражение (и не создаёт feedback loop). */
export const LAYER_GROUND = 4;

let activeQuality: Settings["quality"] = "high";
export function setActiveQuality(q: Settings["quality"]): void {
  activeQuality = q;
}
export function activePreset(): QualityPreset {
  return QUALITY_PRESETS[activeQuality] ?? QUALITY_PRESETS.high;
}
export function activeQualityName(): Settings["quality"] {
  return activeQuality;
}

/** Униформы, разделяемые материалами эффектов. Значения обновляют World и Renderer. */
export const fxUniforms = {
  /** Глубина непрозрачной сцены (для мягких частиц). */
  sceneDepth: { value: null as THREE.Texture | null },
  /** 1, если sceneDepth валидна в этом кадре. */
  depthOn: { value: 0 },
  /** Размер HDR-буфера в пикселях. */
  viewport: { value: new THREE.Vector2(1, 1) },
  cameraNear: { value: 0.1 },
  cameraFar: { value: 5000 },
  /** Освещение для частиц. */
  sunDir: { value: new THREE.Vector3(0, 1, 0) },
  sunColor: { value: new THREE.Color(1, 1, 1) },
  ambient: { value: new THREE.Color(0.4, 0.4, 0.45) },
  /** До 4 ближайших фонарей (xyz, w = сила). */
  lamps: { value: [new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4()] },
  lampColor: { value: new THREE.Color("#ffb46b") },
  fogColor: { value: new THREE.Color("#c4d6e8") },
  fogDensity: { value: 0.002 },
  time: { value: 0 },
};

/** Контекст для подготовительных проходов (планарное отражение и т.п.), которые сцена делает до основного кадра. */
export interface PreRenderInfo {
  /** Размер основного HDR-буфера. */
  w: number;
  h: number;
  preset: QualityPreset;
  time: number;
}
export type PreRenderHook = (gl: THREE.WebGLRenderer, camera: THREE.PerspectiveCamera, info: PreRenderInfo) => void;
