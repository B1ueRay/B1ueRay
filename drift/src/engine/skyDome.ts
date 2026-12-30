import * as THREE from "three";
import { SKY_GLSL } from "./fx/skyModel";

/**
 * Небо-градиент с ограниченной яркостью солнца.
 * Шейдер Sky из three/examples даёт солнце с яркостью в десятки тысяч единиц —
 * bloom размазывает его по всему кадру, и картинка «молочная». Здесь яркость под контролем.
 *
 * Плюс дешёвые процедурные облака (2 октавы value-noise на пиксель неба),
 * звёзды и луна ночью. Цвет горизонта совпадает с цветом тумана (см. fx/atmosphere.ts),
 * поэтому дальние здания растворяются в небе без шва.
 */
export class SkyDome {
  readonly mesh: THREE.Mesh;
  private u: Record<string, THREE.IUniform>;

  constructor(radius = 3000) {
    this.u = {
      top: { value: new THREE.Color("#3f78c8") },
      horizon: { value: new THREE.Color("#cfe2f5") },
      ground: { value: new THREE.Color("#4a4f55") },
      sunDir: { value: new THREE.Vector3(0, 1, 0) },
      sunColor: { value: new THREE.Color("#fff4e0") },
      sunPower: { value: 3 },
      haze: { value: 0.35 },
      clouds: { value: 0.3 },
      stars: { value: 0 },
      moon: { value: 0 },
      time: { value: 0 },
      /** 0 — градиент по таблице погоды (пасмурно/дождь/ночь), 1 — физическое рассеяние (ясно, закат) */
      phys: { value: 0 },
      physGain: { value: 1 },
      mie: { value: 1 },
    };
    const mat = new THREE.ShaderMaterial({
      uniforms: this.u,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = p.xyww; }`,
      fragmentShader: /* glsl */ `
        uniform vec3 top; uniform vec3 horizon; uniform vec3 ground; uniform vec3 sunDir; uniform vec3 sunColor;
        uniform float sunPower; uniform float haze; uniform float clouds; uniform float stars; uniform float moon; uniform float time;
        uniform float phys; uniform float physGain; uniform float mie;
        varying vec3 vDir;
        ${SKY_GLSL}
        float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
        float vnoise(vec2 p){ vec2 i = floor(p); vec2 f = fract(p); f = f*f*(3.0-2.0*f);
          return mix(mix(h21(i), h21(i+vec2(1,0)), f.x), mix(h21(i+vec2(0,1)), h21(i+vec2(1,1)), f.x), f.y); }
        void main(){
          vec3 d = normalize(vDir);
          float h = d.y;
          vec3 col = h > 0.0 ? mix(horizon, top, pow(clamp(h, 0.0, 1.0), 0.55)) : mix(horizon, ground, clamp(-h * 6.0, 0.0, 1.0));
          vec3 sd = normalize(sunDir);
          if (phys > 0.0) {
            // рассеяние: над горизонтом — модель, ниже — её горизонт уходит в цвет земли (как туман над полем)
            vec3 pd = normalize(vec3(d.x, max(h, 0.012), d.z));
            vec3 pc = skyPhys(pd, sd, mie) * physGain;
            pc = h > 0.0 ? pc : mix(pc, ground, clamp(-h * 6.0, 0.0, 1.0));
            // у самого горизонта — к цвету тумана, чтобы дальние дома растворялись без шва
            pc = mix(pc, horizon, (1.0 - smoothstep(0.0, 0.07, abs(h))) * 0.55);
            col = mix(col, pc, phys);
          }
          float s = max(dot(d, sd), 0.0);
          vec3 sun = sunColor * (pow(s, 900.0) * sunPower + pow(s, 12.0) * haze * 0.6 + pow(s, 3.0) * haze * 0.15);
          // облака: проекция на плоскость неба, 2 октавы шума, дрейф по ветру
          if (h > 0.0 && clouds > 0.0) {
            vec2 cp = d.xz / (h + 0.12) * 1.6 + vec2(time * 0.004, time * 0.0015);
            float n = vnoise(cp) * 0.62 + vnoise(cp * 2.7 + 3.1) * 0.28 + vnoise(cp * 7.3) * 0.1;
            float cov = smoothstep(1.0 - clouds * 0.85, 1.12 - clouds * 0.55, n) * smoothstep(0.0, 0.18, h);
            // облака светит небо (днём — почти белые, ночью — городская засветка снизу), плюс солнце сбоку
            float skyL = max(max(horizon.r, horizon.g), horizon.b);
            vec3 cloudLit = mix(horizon * 0.92, vec3(min(1.0, skyL * 1.25)) + sunColor * 0.2 * min(sunPower, 1.0), 0.5) + sunColor * pow(s, 6.0) * 0.35 * min(sunPower, 1.0);
            col = mix(col, mix(cloudLit, horizon, 0.25 * (1.0 - h)), cov * 0.9);
            sun *= 1.0 - cov * 0.85;
          }
          col += sun;
          if (stars > 0.0 && h > 0.02) {
            vec2 sp = d.xz / (h + 0.4) * 260.0;
            float st = step(0.9965, h21(floor(sp))) * smoothstep(0.02, 0.25, h);
            col += vec3(0.8, 0.85, 1.0) * st * stars * (0.4 + 0.6 * h21(floor(sp) + 7.0));
          }
          if (moon > 0.0) col += vec3(0.75, 0.82, 1.0) * (smoothstep(0.99955, 0.9997, s) * 1.6 + pow(s, 60.0) * 0.08) * moon;
          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 32, 16), mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -1;
  }

  set(o: {
    top: THREE.ColorRepresentation; horizon: THREE.ColorRepresentation; ground?: THREE.ColorRepresentation; sunDir: THREE.Vector3; sunPower: number; haze: number;
    sunColor?: THREE.ColorRepresentation; clouds?: number; stars?: number; moon?: number; phys?: number; physGain?: number; mie?: number;
  }): void {
    this.u.phys.value = o.phys ?? 0;
    this.u.physGain.value = o.physGain ?? 1;
    this.u.mie.value = o.mie ?? 1;
    (this.u.top.value as THREE.Color).set(o.top);
    (this.u.horizon.value as THREE.Color).set(o.horizon);
    if (o.ground) (this.u.ground.value as THREE.Color).set(o.ground);
    (this.u.sunDir.value as THREE.Vector3).copy(o.sunDir);
    if (o.sunColor !== undefined) (this.u.sunColor.value as THREE.Color).set(o.sunColor);
    this.u.sunPower.value = o.sunPower;
    this.u.haze.value = o.haze;
    if (o.clouds !== undefined) this.u.clouds.value = o.clouds;
    if (o.stars !== undefined) this.u.stars.value = o.stars;
    if (o.moon !== undefined) this.u.moon.value = o.moon;
  }

  /** Время для дрейфа облаков, с. */
  tick(t: number): void {
    this.u.time.value = t;
  }

  horizonColor(): THREE.Color {
    return this.u.horizon.value as THREE.Color;
  }

  follow(p: THREE.Vector3): void {
    this.mesh.position.copy(p);
  }
}
