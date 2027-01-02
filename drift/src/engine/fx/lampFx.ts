import * as THREE from "three";
import { lightPoolTexture } from "../textures";
import { fxUniforms, LAYER_FX, LAYER_GROUND } from "./globals";

/**
 * Дешёвый ночной свет фонарей для ВСЕХ фонарей карты (а не только 8 ближайших PointLight):
 *  - световые пятна на асфальте: один InstancedMesh, аддитивный, затухает в тумане;
 *  - ореол лампы: THREE.Points (1 draw call), попадает в планарное отражение → блики в лужах, bloom;
 *  - объёмные конусы света в дождь/туман: InstancedMesh с френелевой мягкой кромкой.
 * Итого 3 draw call на любое число фонарей.
 */
export class LampFx {
  readonly group = new THREE.Group();
  private pools: THREE.InstancedMesh;
  private glow: THREE.Points;
  private shafts: THREE.InstancedMesh;
  private u = {
    color: { value: new THREE.Color("#ffb46b") },
    intensity: { value: 0 },
    shaftIntensity: { value: 0 },
    glowIntensity: { value: 0 },
    map: { value: lightPoolTexture() },
    fogDensity: fxUniforms.fogDensity,
    viewport: fxUniforms.viewport,
  };

  constructor(positions: THREE.Vector3[], headHeight = 8) {
    const n = Math.max(1, positions.length);
    const m = new THREE.Matrix4();

    // --- пятна на земле
    const poolGeo = new THREE.PlaneGeometry(1, 1);
    poolGeo.rotateX(-Math.PI / 2);
    const poolMat = new THREE.ShaderMaterial({
      uniforms: this.u,
      vertexShader: /* glsl */ `
        uniform float fogDensity; varying vec2 vUv; varying float vFog;
        void main(){ vUv = uv; vec4 mv = viewMatrix * modelMatrix * instanceMatrix * vec4(position, 1.0);
          float d = length(mv.xyz); vFog = exp(-pow(fogDensity * d, 2.0)); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D map; uniform vec3 color; uniform float intensity; varying vec2 vUv; varying float vFog;
        void main(){ float t = texture2D(map, vUv).r; gl_FragColor = vec4(color * (t * t) * intensity * vFog, 1.0); }`,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    });
    this.pools = new THREE.InstancedMesh(poolGeo, poolMat, n);
    positions.forEach((p, i) => {
      const s = 15 + ((i * 7919) % 5);
      m.makeScale(s, 1, s).setPosition(p.x, 0.04, p.z);
      this.pools.setMatrixAt(i, m);
    });
    this.pools.count = positions.length;
    this.pools.layers.set(LAYER_GROUND);
    this.pools.renderOrder = 1;
    this.pools.computeBoundingSphere();

    // --- ореолы ламп
    const gp = new Float32Array(n * 3);
    positions.forEach((p, i) => gp.set([p.x, headHeight - 0.15, p.z], i * 3));
    const gg = new THREE.BufferGeometry();
    gg.setAttribute("position", new THREE.BufferAttribute(gp, 3));
    gg.setDrawRange(0, positions.length);
    this.glow = new THREE.Points(
      gg,
      new THREE.ShaderMaterial({
        uniforms: this.u,
        vertexShader: /* glsl */ `
          uniform vec2 viewport; uniform float fogDensity; varying float vFog;
          void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); float d = -mv.z;
            vFog = exp(-pow(fogDensity * length(mv.xyz) * 0.7, 2.0));
            gl_PointSize = clamp(2.6 * projectionMatrix[1][1] * viewport.y * 0.5 / max(d, 0.1), 1.5, 220.0);
            gl_Position = projectionMatrix * mv; }`,
        fragmentShader: /* glsl */ `
          uniform vec3 color; uniform float glowIntensity; varying float vFog;
          void main(){ vec2 c = gl_PointCoord - 0.5; float r = length(c) * 2.0; if (r > 1.0) discard;
            float core = exp(-r * r * 40.0) * 6.0 + exp(-r * r * 6.0) * 0.6 + (1.0 - r) * 0.05;
            gl_FragColor = vec4(mix(color, vec3(1.0, 0.95, 0.85), 0.6) * core * glowIntensity * vFog, 1.0); }`,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.glow.frustumCulled = false;

    // --- конусы света
    const coneH = headHeight - 0.2;
    const coneGeo = new THREE.CylinderGeometry(0.25, 4.2, coneH, 20, 1, true);
    coneGeo.translate(0, coneH / 2, 0);
    this.shafts = new THREE.InstancedMesh(
      coneGeo,
      new THREE.ShaderMaterial({
        uniforms: this.u,
        vertexShader: /* glsl */ `
          uniform float fogDensity; varying float vEdge; varying float vH; varying float vFog;
          void main(){ vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0); vec4 mv = viewMatrix * wp;
            vec3 n = normalize(mat3(viewMatrix) * mat3(modelMatrix * instanceMatrix) * normal);
            vEdge = abs(dot(n, normalize(-mv.xyz))); vH = position.y / ${coneH.toFixed(2)};
            vFog = exp(-pow(fogDensity * length(mv.xyz) * 0.8, 2.0));
            gl_Position = projectionMatrix * mv; }`,
        fragmentShader: /* glsl */ `
          uniform vec3 color; uniform float shaftIntensity; varying float vEdge; varying float vH; varying float vFog;
          void main(){ float a = pow(vEdge, 2.5) * (0.25 + 0.75 * vH * vH) * smoothstep(0.0, 0.15, vH);
            gl_FragColor = vec4(color * a * shaftIntensity * vFog, 1.0); }`,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
      }),
      n,
    );
    positions.forEach((p, i) => {
      m.makeTranslation(p.x, 0, p.z);
      this.shafts.setMatrixAt(i, m);
    });
    this.shafts.count = positions.length;
    this.shafts.layers.set(LAYER_FX);
    this.shafts.computeBoundingSphere();

    this.group.add(this.pools, this.glow, this.shafts);
    this.set(0, 0, false);
  }

  /** k — сила фонарей (0 днём), shafts — сила объёмных конусов (дождь/туман). */
  set(k: number, shafts: number, shaftsEnabled: boolean): void {
    this.u.intensity.value = 1.6 * k;
    this.u.glowIntensity.value = 2.2 * k;
    this.u.shaftIntensity.value = shaftsEnabled ? 0.11 * shafts * k : 0;
    this.pools.visible = k > 0.01;
    this.glow.visible = k > 0.01;
    this.shafts.visible = shaftsEnabled && shafts * k > 0.01;
  }

  setColor(c: THREE.ColorRepresentation): void {
    this.u.color.value.set(c);
  }

  dispose(): void {
    this.u.map.value.dispose();
  }
}
