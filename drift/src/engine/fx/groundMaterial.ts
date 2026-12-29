import * as THREE from "three";
import { macroNoiseTexture } from "../textures";

/**
 * Патч MeshStandardMaterial для всей земли (дороги, площадки, грунт):
 *  - разбивка тайлинга: макро-шум в мировых координатах (2 выборки) модулирует альбедо;
 *  - мокрый асфальт: темнее альбедо, ниже шероховатость, нормали «залиты» водой;
 *  - лужи по маске шума: почти зеркальные, с рябью от капель;
 *  - отражение: выборка планарного отражения с искажением по нормали,
 *    вертикальным «размазыванием» (как у мокрых дорог в кино) и размытием по мипам от шероховатости.
 * Униформы общие для всех материалов земли — World меняет погоду одной записью.
 */
export const groundUniforms = {
  uMacro: { value: null as THREE.Texture | null },
  uWet: { value: 0 },
  uPuddle: { value: 0 },
  uRain: { value: 0 },
  uRefl: { value: null as THREE.Texture | null },
  uReflMat: { value: new THREE.Matrix4() },
  uReflOn: { value: 0 },
  uTime: { value: 0 },
};

export interface GroundOpts {
  /** Сила макро-вариации альбедо (0..1). */
  macro?: number;
  /** Может ли на этом покрытии стоять вода (трава/грунт — слабее). */
  water?: number;
}

export function patchGround(mat: THREE.MeshStandardMaterial, opts: GroundOpts = {}): THREE.MeshStandardMaterial {
  if (!groundUniforms.uMacro.value) groundUniforms.uMacro.value = macroNoiseTexture();
  const macro = opts.macro ?? 0.35;
  const water = opts.water ?? 1;
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, groundUniforms, { uMacroAmt: { value: macro }, uWaterAmt: { value: water } });
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vGWorld;")
      .replace("#include <worldpos_vertex>", "#include <worldpos_vertex>\nvGWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;");
    sh.fragmentShader = sh.fragmentShader
      .replace(
        "#include <common>",
        /* glsl */ `#include <common>
        uniform sampler2D uMacro; uniform float uWet; uniform float uPuddle; uniform float uRain;
        uniform sampler2D uRefl; uniform mat4 uReflMat; uniform float uReflOn; uniform float uTime;
        uniform float uMacroAmt; uniform float uWaterAmt;
        varying vec3 vGWorld;`,
      )
      .replace(
        "#include <map_fragment>",
        /* glsl */ `#include <map_fragment>
        vec3 gm = texture2D(uMacro, vGWorld.xz * 0.0131).rgb;
        vec3 gm2 = texture2D(uMacro, vGWorld.xz * 0.057 + 0.37).rgb;
        diffuseColor.rgb *= 1.0 + ((gm.r - 0.5) * 0.9 + (gm2.b - 0.5) * 0.6) * uMacroAmt;
        float gPn = gm.g * 0.65 + gm2.g * 0.35;
        float gPuddle = uPuddle > 0.0 ? smoothstep(1.0 - uPuddle * uWaterAmt, 1.0 - uPuddle * uWaterAmt + 0.05, gPn) : 0.0;
        float gWet = uWet * uWaterAmt * clamp(0.7 + (gm2.r - 0.5) * 0.9, 0.0, 1.0);
        diffuseColor.rgb *= mix(1.0, 0.5, gWet);
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.4, gPuddle);`,
      )
      .replace(
        "#include <roughnessmap_fragment>",
        /* glsl */ `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, roughnessFactor * 0.45 + 0.1, gWet);
        roughnessFactor = mix(roughnessFactor, 0.025, gPuddle);`,
      )
      .replace(
        "#include <normal_fragment_maps>",
        /* glsl */ `#include <normal_fragment_maps>
        {
          vec3 gGeo = normalize(vNormal);
          normal = normalize(mix(normal, gGeo, clamp(gWet * 0.85 + gPuddle * 0.95, 0.0, 1.0)));
          if (uRain > 0.0 && gPuddle > 0.0) {
            vec2 rp = vGWorld.xz * 1.7;
            float r1 = texture2D(uMacro, rp + vec2(uTime * 0.11, uTime * 0.03)).b;
            float r2 = texture2D(uMacro, rp * 1.37 - vec2(uTime * 0.05, uTime * 0.13)).b;
            vec2 rip = vec2(r1 - r2, r2 + r1 - 1.0) * 0.35 * uRain * gPuddle;
            normal = normalize(normal + (viewMatrix * vec4(rip.x, 0.0, rip.y, 0.0)).xyz);
          }
        }`,
      )
      .replace(
        "#include <opaque_fragment>",
        /* glsl */ `
        if (uReflOn > 0.5 && (gWet > 0.01 || gPuddle > 0.01)) {
          vec4 rc = uReflMat * vec4(vGWorld, 1.0);
          vec2 ruv = rc.xy / rc.w;
          vec3 nW = (vec4(normal, 0.0) * viewMatrix).xyz;
          ruv += nW.xz * (0.05 + 0.1 * (1.0 - gPuddle));
          float gr = clamp(roughnessFactor, 0.0, 1.0);
          float lod = gr * 6.0;
          float streak = gr * 0.035 + 0.002;
          vec3 rcol = textureLod(uRefl, ruv, lod).rgb * 0.4
            + textureLod(uRefl, ruv + vec2(0.0, streak), lod + 0.5).rgb * 0.2
            + textureLod(uRefl, ruv - vec2(0.0, streak), lod + 0.5).rgb * 0.2
            + textureLod(uRefl, ruv + vec2(0.0, streak * 2.5), lod + 1.0).rgb * 0.1
            + textureLod(uRefl, ruv - vec2(0.0, streak * 2.5), lod + 1.0).rgb * 0.1;
          vec3 gV = normalize(vViewPosition);
          float gNdV = clamp(dot(normal, gV), 0.0, 1.0);
          float gF = 0.03 + 0.97 * pow(1.0 - gNdV, 5.0);
          float gl = 1.0 - gr;
          float edge = smoothstep(0.0, 0.06, ruv.x) * smoothstep(1.0, 0.94, ruv.x) * smoothstep(0.0, 0.04, ruv.y) * smoothstep(1.0, 0.96, ruv.y);
          float amt = clamp(gF * gl * gl * 1.25 * max(gWet, gPuddle) * edge, 0.0, 0.92);
          outgoingLight = mix(outgoingLight, rcol, amt);
        }
        #include <opaque_fragment>`,
      );
  };
  mat.customProgramCacheKey = () => `ground-${macro}-${water}`;
  return mat;
}
