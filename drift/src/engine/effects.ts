import * as THREE from "three";

function softTexture(inner: string, outer: string): THREE.Texture {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d")!;
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, inner);
  grd.addColorStop(1, outer);
  g.fillStyle = grd;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Частицы дыма/брызг на THREE.Points с индивидуальным размером и прозрачностью. */
export class Particles {
  readonly points: THREE.Points;
  private pos: Float32Array;
  private vel: Float32Array;
  private life: Float32Array;
  private maxLife: Float32Array;
  private size: Float32Array;
  private alpha: Float32Array;
  private grow: Float32Array;
  private next = 0;
  private geo: THREE.BufferGeometry;
  private mat: THREE.ShaderMaterial;

  constructor(private count: number, color: THREE.ColorRepresentation, additive = false) {
    this.pos = new Float32Array(count * 3);
    this.vel = new Float32Array(count * 3);
    this.life = new Float32Array(count);
    this.maxLife = new Float32Array(count).fill(1);
    this.size = new Float32Array(count);
    this.alpha = new Float32Array(count);
    this.grow = new Float32Array(count);
    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute("position", new THREE.BufferAttribute(this.pos, 3));
    this.geo.setAttribute("size", new THREE.BufferAttribute(this.size, 1));
    this.geo.setAttribute("alpha", new THREE.BufferAttribute(this.alpha, 1));
    this.mat = new THREE.ShaderMaterial({
      uniforms: { map: { value: softTexture("rgba(255,255,255,1)", "rgba(255,255,255,0)") }, color: { value: new THREE.Color(color) }, scale: { value: 600 }, light: { value: 1 } },
      vertexShader: `attribute float size; attribute float alpha; varying float vA; uniform float scale;
        void main(){ vec4 mv = modelViewMatrix * vec4(position,1.0); float d = -mv.z; vA = alpha * smoothstep(1.5, 8.0, d); gl_PointSize = min(size * scale / d, scale * 0.45); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform sampler2D map; uniform vec3 color; uniform float light; varying float vA;
        void main(){ vec4 t = texture2D(map, gl_PointCoord); gl_FragColor = vec4(color * light, t.a * vA); if (gl_FragColor.a < 0.01) discard; }`,
      transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.points = new THREE.Points(this.geo, this.mat);
    this.points.frustumCulled = false;
  }

  setColor(c: THREE.ColorRepresentation): void {
    (this.mat.uniforms.color.value as THREE.Color).set(c);
  }
  /** Освещённость частиц (ночью дым не должен светиться сам по себе). */
  setLight(k: number): void {
    this.mat.uniforms.light.value = k;
  }
  setScale(h: number): void {
    this.mat.uniforms.scale.value = h * 0.9;
  }

  emit(p: THREE.Vector3, v: THREE.Vector3, life: number, size: number, grow: number): void {
    const i = this.next;
    this.next = (this.next + 1) % this.count;
    this.pos.set([p.x, p.y, p.z], i * 3);
    this.vel.set([v.x, v.y, v.z], i * 3);
    this.life[i] = life;
    this.maxLife[i] = life;
    this.size[i] = size;
    this.grow[i] = grow;
  }

  update(dt: number, baseAlpha: number, wind: THREE.Vector2): void {
    for (let i = 0; i < this.count; i++) {
      if (this.life[i] <= 0) {
        this.alpha[i] = 0;
        continue;
      }
      this.life[i] -= dt;
      const k = i * 3;
      this.vel[k] = this.vel[k] * (1 - dt * 1.2) + wind.x * dt;
      this.vel[k + 1] = this.vel[k + 1] * (1 - dt * 0.8) + 0.25 * dt;
      this.vel[k + 2] = this.vel[k + 2] * (1 - dt * 1.2) + wind.y * dt;
      this.pos[k] += this.vel[k] * dt;
      this.pos[k + 1] += this.vel[k + 1] * dt;
      this.pos[k + 2] += this.vel[k + 2] * dt;
      this.size[i] += this.grow[i] * dt;
      const t = this.life[i] / this.maxLife[i];
      this.alpha[i] = Math.max(0, baseAlpha * Math.min(1, t * 1.6) * Math.min(1, (1 - t) * 8));
    }
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.size.needsUpdate = true;
    this.geo.attributes.alpha.needsUpdate = true;
  }

  clear(): void {
    this.life.fill(0);
    this.alpha.fill(0);
  }
}

/** Следы шин: кольцевой буфер четырёхугольников. */
export class Skidmarks {
  readonly mesh: THREE.Mesh;
  private pos: Float32Array;
  private next = 0;
  private last: (THREE.Vector3 | null)[] = [null, null];
  private lastDir: THREE.Vector3[] = [new THREE.Vector3(), new THREE.Vector3()];
  private geo: THREE.BufferGeometry;

  constructor(private max = 3000) {
    this.pos = new Float32Array(max * 6 * 3);
    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute("position", new THREE.BufferAttribute(this.pos, 3));
    const mat = new THREE.MeshBasicMaterial({ color: "#0a0a0a", transparent: true, opacity: 0.55, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
    this.mesh = new THREE.Mesh(this.geo, mat);
    this.mesh.frustumCulled = false;
  }

  setColor(c: string, op: number): void {
    const m = this.mesh.material as THREE.MeshBasicMaterial;
    m.color.set(c);
    m.opacity = op;
  }

  add(wheel: number, p: THREE.Vector3, active: boolean, width: number): void {
    if (!active) {
      this.last[wheel] = null;
      return;
    }
    const prev = this.last[wheel];
    if (!prev) {
      this.last[wheel] = p.clone();
      return;
    }
    const d = p.clone().sub(prev);
    if (d.lengthSq() < 0.09) return;
    if (d.lengthSq() > 16) {
      this.last[wheel] = p.clone();
      return;
    }
    const dir = d.normalize();
    const side = new THREE.Vector3(-dir.z, 0, dir.x).multiplyScalar(width / 2);
    const pd = this.lastDir[wheel].lengthSq() > 0 ? new THREE.Vector3(-this.lastDir[wheel].z, 0, this.lastDir[wheel].x).multiplyScalar(width / 2) : side;
    const y = 0.015;
    const a = [prev.x + pd.x, y, prev.z + pd.z];
    const b = [prev.x - pd.x, y, prev.z - pd.z];
    const c = [p.x + side.x, y, p.z + side.z];
    const e = [p.x - side.x, y, p.z - side.z];
    const i = this.next * 18;
    this.pos.set([...a, ...b, ...c, ...b, ...e, ...c], i);
    this.next = (this.next + 1) % this.max;
    this.geo.attributes.position.needsUpdate = true;
    this.last[wheel] = p.clone();
    this.lastDir[wheel].copy(dir);
  }

  clear(): void {
    this.pos.fill(0);
    this.geo.attributes.position.needsUpdate = true;
    this.last = [null, null];
  }
}

/** Осадки вокруг камеры: дождь линиями, снег точками. */
export class Precipitation {
  readonly group = new THREE.Group();
  private rain: THREE.LineSegments;
  private snow: THREE.Points;
  private rainPos: Float32Array;
  private snowPos: Float32Array;
  mode: "none" | "rain" | "snow" = "none";
  private R = 40;

  constructor(n: number) {
    this.rainPos = new Float32Array(n * 6);
    const rg = new THREE.BufferGeometry();
    rg.setAttribute("position", new THREE.BufferAttribute(this.rainPos, 3));
    this.rain = new THREE.LineSegments(rg, new THREE.LineBasicMaterial({ color: "#a8b8c8", transparent: true, opacity: 0.35 }));
    this.rain.frustumCulled = false;
    this.snowPos = new Float32Array(n * 3);
    const sg = new THREE.BufferGeometry();
    sg.setAttribute("position", new THREE.BufferAttribute(this.snowPos, 3));
    this.snow = new THREE.Points(sg, new THREE.PointsMaterial({ color: "#ffffff", size: 0.12, transparent: true, opacity: 0.85, map: softTexture("rgba(255,255,255,1)", "rgba(255,255,255,0)"), depthWrite: false }));
    this.snow.frustumCulled = false;
    for (let i = 0; i < n; i++) {
      const x = (Math.random() - 0.5) * 2 * this.R;
      const y = Math.random() * 30;
      const z = (Math.random() - 0.5) * 2 * this.R;
      this.rainPos.set([x, y, z, x + 0.05, y - 0.7, z], i * 6);
      this.snowPos.set([x, y, z], i * 3);
    }
    this.group.add(this.rain, this.snow);
  }

  setMode(m: "none" | "rain" | "snow"): void {
    this.mode = m;
    this.rain.visible = m === "rain";
    this.snow.visible = m === "snow";
  }

  update(dt: number, center: THREE.Vector3, t: number): void {
    this.group.position.set(center.x, 0, center.z);
    if (this.mode === "rain") {
      const p = this.rainPos;
      for (let i = 0; i < p.length; i += 6) {
        p[i + 1] -= 28 * dt;
        p[i + 4] -= 28 * dt;
        if (p[i + 4] < 0) {
          const y = 22 + Math.random() * 8;
          p[i + 1] = y;
          p[i + 4] = y - 0.7;
        }
      }
      this.rain.geometry.attributes.position.needsUpdate = true;
    } else if (this.mode === "snow") {
      const p = this.snowPos;
      for (let i = 0; i < p.length; i += 3) {
        p[i + 1] -= 1.6 * dt;
        p[i] += Math.sin(t * 0.8 + i) * 0.6 * dt;
        if (p[i + 1] < 0) p[i + 1] = 25 + Math.random() * 5;
      }
      this.snow.geometry.attributes.position.needsUpdate = true;
    }
  }
}

/** Вспышки огня из выхлопа. */
export class Flames {
  readonly group = new THREE.Group();
  private sprites: THREE.Sprite[] = [];
  private light: THREE.PointLight;
  private t = 0;

  constructor() {
    const mat = new THREE.SpriteMaterial({ map: softTexture("rgba(255,240,180,1)", "rgba(255,80,0,0)"), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true });
    for (let i = 0; i < 2; i++) {
      const s = new THREE.Sprite(mat);
      s.visible = false;
      this.sprites.push(s);
      this.group.add(s);
    }
    this.light = new THREE.PointLight("#ff8a2a", 0, 6, 2);
    this.group.add(this.light);
  }

  fire(points: THREE.Vector3[]): void {
    this.t = 0.09;
    points.forEach((p, i) => {
      const s = this.sprites[i];
      if (!s) return;
      s.position.copy(p);
      const k = 0.5 + Math.random() * 0.5;
      s.scale.set(k, k, k);
      s.visible = true;
    });
    if (points[0]) this.light.position.copy(points[0]);
    this.light.intensity = 25;
  }

  update(dt: number): void {
    this.t -= dt;
    if (this.t <= 0) {
      this.sprites.forEach((s) => (s.visible = false));
      this.light.intensity = 0;
    }
  }
}
