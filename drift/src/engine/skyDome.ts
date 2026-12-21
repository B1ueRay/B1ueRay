import * as THREE from "three";

/**
 * Небо-градиент с ограниченной яркостью солнца.
 * Шейдер Sky из three/examples даёт солнце с яркостью в десятки тысяч единиц —
 * bloom размазывает его по всему кадру, и картинка «молочная». Здесь яркость под контролем.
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
    };
    const mat = new THREE.ShaderMaterial({
      uniforms: this.u,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = p.xyww; }`,
      fragmentShader: `uniform vec3 top; uniform vec3 horizon; uniform vec3 ground; uniform vec3 sunDir; uniform vec3 sunColor; uniform float sunPower; uniform float haze; varying vec3 vDir;
        void main(){
          vec3 d = normalize(vDir);
          float h = d.y;
          vec3 col = h > 0.0 ? mix(horizon, top, pow(clamp(h, 0.0, 1.0), 0.55)) : mix(horizon, ground, clamp(-h * 6.0, 0.0, 1.0));
          float s = max(dot(d, normalize(sunDir)), 0.0);
          col += sunColor * (pow(s, 900.0) * sunPower + pow(s, 12.0) * haze * 0.6 + pow(s, 3.0) * haze * 0.15);
          gl_FragColor = vec4(col, 1.0);
        }`,
    });
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 32, 16), mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -1;
  }

  set(o: { top: THREE.ColorRepresentation; horizon: THREE.ColorRepresentation; ground?: THREE.ColorRepresentation; sunDir: THREE.Vector3; sunPower: number; haze: number }): void {
    (this.u.top.value as THREE.Color).set(o.top);
    (this.u.horizon.value as THREE.Color).set(o.horizon);
    if (o.ground) (this.u.ground.value as THREE.Color).set(o.ground);
    (this.u.sunDir.value as THREE.Vector3).copy(o.sunDir);
    this.u.sunPower.value = o.sunPower;
    this.u.haze.value = o.haze;
  }

  follow(p: THREE.Vector3): void {
    this.mesh.position.copy(p);
  }
}
