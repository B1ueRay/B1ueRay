import * as THREE from "three";
import type { LensAtlas, PbrAtlas } from "./textures";

/**
 * One-material "region" shader for traffic cars (BUG-14).
 *
 * A traffic car is a single merged mesh: body paint, trim, glass, lamps and the four wheels. Each vertex carries
 * `aRegion` — which of the car's original materials it came from — and the fragment shader picks that material's
 * texture atlas and roughness/metalness. The atlases are the same shared canvases the full-quality car uses, so this
 * costs no extra texture memory; paint colour and lamp brightness are per-car uniforms on materials that all share one
 * compiled program. Result: 1 draw call per car (+ the contact-shadow blob) instead of 9–14.
 *
 * Dropped compared with the low LOD of the player car: clearcoat, normal maps and see-through glass (it is opaque,
 * same tint) — invisible at traffic distances and the main fragment-cost items on phones.
 */
export const Region = { Paint: 0, Trim: 1, Wheel: 2, Glass: 3, Head: 4, Tail: 5 } as const;
export type Region = (typeof Region)[keyof typeof Region];

export interface TrafficMatOpts {
  paint: THREE.Color;
  paintRough: number;
  paintMetal: number;
  seams: THREE.Texture;
  trim: PbrAtlas;
  wheel: PbrAtlas;
  lens: LensAtlas;
  /** emissive intensity sources (read every frame) */
  lamps: { head: { emissiveIntensity: number }; tail: { emissiveIntensity: number } };
}

const GLASS = new THREE.Color("#0b0f13");

const VERT_DECL = /* glsl */ `
attribute float aRegion;
varying vec2 vTUv;
varying float vRegion;
`;

const FRAG_DECL = /* glsl */ `
varying vec2 vTUv;
varying float vRegion;
uniform vec3 uPaint;
uniform vec2 uPaintRM;
uniform vec3 uGlass;
uniform float uHead;
uniform float uTail;
uniform sampler2D tSeam;
uniform sampler2D tTrim;
uniform sampler2D tTrimOrm;
uniform sampler2D tWheel;
uniform sampler2D tWheelOrm;
uniform sampler2D tLens;
uniform sampler2D tLensE;
`;

// the region is constant per triangle, so the branches are uniform inside each 2×2 pixel quad (mip selection is safe)
const FRAG_SURFACE = /* glsl */ `
float tRough = 1.0;
float tMetal = 0.0;
vec3 tEmis = vec3(0.0);
{
  int reg = int(vRegion + 0.5);
  if (reg == 0) {
    diffuseColor.rgb *= uPaint * texture2D(tSeam, vTUv).rgb;
    tRough = uPaintRM.x;
    tMetal = uPaintRM.y;
  } else if (reg == 1) {
    diffuseColor *= texture2D(tTrim, vTUv);
    vec3 o = texture2D(tTrimOrm, vTUv).rgb;
    tRough = o.g;
    tMetal = o.b;
  } else if (reg == 2) {
    diffuseColor *= texture2D(tWheel, vTUv);
    vec3 o = texture2D(tWheelOrm, vTUv).rgb;
    tRough = o.g;
    tMetal = o.b;
  } else if (reg == 3) {
    diffuseColor.rgb = uGlass;
    tRough = 0.05;
    tMetal = 0.2;
  } else {
    diffuseColor.rgb = texture2D(tLens, vTUv).rgb;
    bool head = reg == 4;
    tRough = head ? 0.06 : 0.1;
    tMetal = head ? 0.2 : 0.0;
    tEmis = texture2D(tLensE, vTUv).rgb * (head ? uHead : uTail);
  }
}
`;

/** Program cache key shared by every traffic material → one compiled shader for all traffic. */
const PROGRAM_KEY = "traffic-region-v1";

export function makeTrafficMaterial(o: TrafficMatOpts): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 1, metalness: 1, side: THREE.DoubleSide, envMapIntensity: 1.1 });
  const lamps = o.lamps;
  const uniforms: Record<string, THREE.IUniform> = {
    uPaint: { value: o.paint },
    uPaintRM: { value: new THREE.Vector2(o.paintRough, o.paintMetal) },
    uGlass: { value: GLASS },
    uHead: { get value() { return lamps.head.emissiveIntensity; } },
    uTail: { get value() { return lamps.tail.emissiveIntensity; } },
    tSeam: { value: o.seams },
    tTrim: { value: o.trim.albedo },
    tTrimOrm: { value: o.trim.orm },
    tWheel: { value: o.wheel.albedo },
    tWheelOrm: { value: o.wheel.orm },
    tLens: { value: o.lens.albedo },
    tLensE: { value: o.lens.emissive },
  };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = VERT_DECL + sh.vertexShader.replace("#include <uv_vertex>", "#include <uv_vertex>\nvTUv = uv;\nvRegion = aRegion;");
    sh.fragmentShader = FRAG_DECL + sh.fragmentShader
      .replace("#include <map_fragment>", FRAG_SURFACE)
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = tRough;")
      .replace("#include <metalnessmap_fragment>", "float metalnessFactor = tMetal;")
      .replace("#include <emissivemap_fragment>", "totalEmissiveRadiance += tEmis;");
  };
  m.customProgramCacheKey = () => PROGRAM_KEY;
  return m;
}
