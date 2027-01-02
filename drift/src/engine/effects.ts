import * as THREE from "three";
import { activePreset, fxUniforms, LAYER_FX } from "./fx/globals";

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

let particleBudget = 1;
/** Множитель числа частиц от пресета качества (mobile 0.35 … ultra 1.3). Ставит Renderer. */
export function setParticleBudget(k: number): void {
  particleBudget = Math.max(0.1, k);
}

/**
 * Частицы дыма/брызг на THREE.Points с индивидуальным размером и прозрачностью.
 * Освещены: амбиент неба + солнце с рассеянием вперёд (контровой свет) + 4 ближайших фонаря.
 * Мягкие: аналитическое затухание у плоскости земли (везде) и по глубине сцены (desktop-пресеты).
 * Размер в пикселях считается из проекции и реального буфера → не зависит от DPR и динамического разрешения.
 */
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
  private count: number;

  constructor(count: number, color: THREE.ColorRepresentation, additive = false) {
    count = Math.max(64, Math.round(count * particleBudget));
    this.count = count;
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
    const soft = activePreset().softParticles;
    this.mat = new THREE.ShaderMaterial({
      defines: soft ? { SOFT_DEPTH: 1 } : {},
      uniforms: {
        map: { value: softTexture("rgba(255,255,255,1)", "rgba(255,255,255,0)") },
        color: { value: new THREE.Color(color) },
        scale: { value: 0.81 },
        light: { value: 1 },
        additive: { value: additive ? 1 : 0 },
        viewport: fxUniforms.viewport,
        sceneDepth: fxUniforms.sceneDepth,
        depthOn: fxUniforms.depthOn,
        cameraNear: fxUniforms.cameraNear,
        cameraFar: fxUniforms.cameraFar,
        sunDir: fxUniforms.sunDir,
        sunColor: fxUniforms.sunColor,
        ambient: fxUniforms.ambient,
        lamps: fxUniforms.lamps,
        lampColor: fxUniforms.lampColor,
        fogColor: fxUniforms.fogColor,
        fogDensity: fxUniforms.fogDensity,
      },
      vertexShader: /* glsl */ `
        attribute float size; attribute float alpha;
        uniform float scale; uniform vec2 viewport;
        uniform vec3 sunDir; uniform vec3 sunColor; uniform vec3 ambient; uniform vec4 lamps[4]; uniform vec3 lampColor; uniform float fogDensity;
        varying float vA; varying vec3 vLit; varying float vViewZ; varying float vCenterY; varying float vSizeW; varying vec2 vAxisY; varying float vFog;
        void main(){
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vec4 mv = viewMatrix * wp;
          float d = max(-mv.z, 0.05);
          vA = alpha * smoothstep(1.5, 8.0, d);
          float pxPerM = projectionMatrix[1][1] * viewport.y * 0.5 / d;
          // авторский размер: size·scale·H/d при DPR 1 → в пикселях реального буфера
          float px = min(size * scale * viewport.y / d, scale * 0.45 * viewport.y);
          gl_PointSize = px;
          vSizeW = px / pxPerM;
          vViewZ = d;
          vCenterY = wp.y;
          vAxisY = vec2(viewMatrix[1][1], viewMatrix[1][0]);
          vec3 V = normalize(cameraPosition - wp.xyz);
          float fwd = pow(max(dot(-V, normalize(sunDir)), 0.0), 4.0);
          vec3 L = ambient + sunColor * (0.3 + 1.1 * fwd);
          for (int i = 0; i < 4; i++) { vec3 dl = lamps[i].xyz - wp.xyz; L += lampColor * lamps[i].w / (1.0 + dot(dl, dl) * 0.025); }
          vLit = L;
          vFog = 1.0 - exp(-pow(fogDensity * length(mv.xyz), 2.0));
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        #include <packing>
        uniform sampler2D map; uniform vec3 color; uniform float light; uniform float additive;
        uniform sampler2D sceneDepth; uniform float depthOn; uniform vec2 viewport; uniform float cameraNear; uniform float cameraFar;
        uniform vec3 fogColor;
        varying float vA; varying vec3 vLit; varying float vViewZ; varying float vCenterY; varying float vSizeW; varying vec2 vAxisY; varying float vFog;
        void main(){
          vec4 t = texture2D(map, gl_PointCoord);
          vec2 pc = gl_PointCoord - 0.5;
          // высота фрагмента на плоскости спрайта над землёй → мягкое пересечение с асфальтом
          float fy = vCenterY - pc.y * vSizeW * vAxisY.x + pc.x * vSizeW * vAxisY.y;
          float soft = smoothstep(0.0, 0.3 * vSizeW + 0.05, fy);
          #ifdef SOFT_DEPTH
          if (depthOn > 0.5) {
            float sd = texture2D(sceneDepth, gl_FragCoord.xy / viewport).x;
            float sz = -perspectiveDepthToViewZ(sd, cameraNear, cameraFar);
            soft *= clamp((sz - vViewZ) / max(0.35 * vSizeW, 0.2), 0.0, 1.0);
          }
          #endif
          float a = t.a * vA * soft;
          if (a < 0.004) discard;
          float trim = mix(1.0, light / 0.9, 0.35);
          vec3 c = additive > 0.5 ? color * light : color * vLit * 0.55 * trim;
          c = mix(c, fogColor, vFog);
          gl_FragColor = vec4(c, a);
        }`,
      transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.points = new THREE.Points(this.geo, this.mat);
    this.points.frustumCulled = false;
    this.points.layers.set(LAYER_FX);
  }

  setColor(c: THREE.ColorRepresentation): void {
    (this.mat.uniforms.color.value as THREE.Color).set(c);
  }
  /** Освещённость частиц (ночью дым не должен светиться сам по себе). */
  setLight(k: number): void {
    this.mat.uniforms.light.value = k;
  }
  /** h — высота окна в CSS-пикселях × 0.9 (историческое API): хранится как доля высоты кадра. */
  setScale(h: number): void {
    const H = typeof window !== "undefined" ? window.innerHeight || 1 : 1;
    this.mat.uniforms.scale.value = (h * 0.9) / H;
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
    n = Math.max(200, Math.round(n * particleBudget));
    this.rainPos = new Float32Array(n * 6);
    const rg = new THREE.BufferGeometry();
    rg.setAttribute("position", new THREE.BufferAttribute(this.rainPos, 3));
    // t: 0 — хвост капли (прозрачный), 1 — голова
    const tt = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) tt[i * 2 + 1] = 1;
    rg.setAttribute("t", new THREE.BufferAttribute(tt, 1));
    this.rain = new THREE.LineSegments(rg, new THREE.ShaderMaterial({
      uniforms: { ambient: fxUniforms.ambient, lamps: fxUniforms.lamps, lampColor: fxUniforms.lampColor, sunColor: fxUniforms.sunColor },
      vertexShader: /* glsl */ `
        attribute float t; uniform vec3 ambient; uniform vec3 sunColor; uniform vec4 lamps[4]; uniform vec3 lampColor;
        varying float vT; varying vec3 vL; varying float vD;
        void main(){ vec4 wp = modelMatrix * vec4(position, 1.0); vT = t;
          vec3 L = ambient * 0.9 + sunColor * 0.15;
          for (int i = 0; i < 4; i++) { vec3 dl = lamps[i].xyz - wp.xyz; L += lampColor * lamps[i].w * 1.6 / (1.0 + dot(dl, dl) * 0.03); }
          vL = L; vec4 mv = viewMatrix * wp; vD = -mv.z; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: /* glsl */ `
        varying float vT; varying vec3 vL; varying float vD;
        void main(){ float a = vT * 0.42 * smoothstep(0.6, 3.0, vD) * (1.0 - smoothstep(25.0, 45.0, vD));
          gl_FragColor = vec4(vec3(0.75, 0.8, 0.86) * vL, a); }`,
      transparent: true, depthWrite: false,
    }));
    this.rain.frustumCulled = false;
    this.rain.layers.set(LAYER_FX);
    this.snowPos = new Float32Array(n * 3);
    const sg = new THREE.BufferGeometry();
    sg.setAttribute("position", new THREE.BufferAttribute(this.snowPos, 3));
    this.snow = new THREE.Points(sg, new THREE.PointsMaterial({ color: "#ffffff", size: 0.12, transparent: true, opacity: 0.85, map: softTexture("rgba(255,255,255,1)", "rgba(255,255,255,0)"), depthWrite: false }));
    this.snow.frustumCulled = false;
    this.snow.layers.set(LAYER_FX);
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
      s.layers.set(LAYER_FX);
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

/**
 * Фары: 1–2 SpotLight + «ковёр» света на асфальте впереди (аддитивная проекция, работает и на
 * слабом мобильном освещении) + ореолы фар (попадают в отражение мокрой дороги и в bloom).
 * Можно держать в мире и двигать через place() (как раньше), а можно прицепить к машине
 * через attachTo(car.root, car.headPos) — тогда свет без задержки повторяет курс и крен кузова.
 */
export class Headlights {
  readonly group = new THREE.Group();
  readonly lights: THREE.SpotLight[] = [];
  private carpet: THREE.Mesh;
  private flare: THREE.Points;
  private u = { k: { value: 0 }, color: { value: new THREE.Color("#fff1d6") }, fogDensity: fxUniforms.fogDensity, viewport: fxUniforms.viewport };
  private attached = false;
  private k = 0;

  constructor(count = 2, halfWidth = 0.62) {
    for (let i = 0; i < count; i++) {
      const l = new THREE.SpotLight("#fff2d6", 0, 85, 0.52, 0.55, 1.25);
      const x = count === 1 ? 0 : (i === 0 ? -1 : 1) * halfWidth;
      l.position.set(x, 0, 0);
      l.target.position.set(x * 2.5, -1.1, 26);
      this.group.add(l, l.target);
      this.lights.push(l);
    }
    // световой ковёр: трапеция 2.4 → 15 м шириной, 34 м длиной, затухание по длине и к краям
    const g = new THREE.PlaneGeometry(1, 1, 1, 8);
    g.rotateX(-Math.PI / 2);
    g.translate(0, 0, -0.5);
    const pos = g.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const t = -pos.getZ(i); // 0 у фар … 1 вдали
      pos.setXYZ(i, pos.getX(i) * (2.4 + t * 12.6), 0, t * 34 + 1.2);
    }
    this.carpet = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: this.u,
      vertexShader: /* glsl */ `
        uniform float fogDensity; varying vec2 vUv; varying float vFog;
        void main(){ vUv = uv; vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vFog = exp(-pow(fogDensity * length(mv.xyz), 2.0)); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: /* glsl */ `
        uniform float k; uniform vec3 color; varying vec2 vUv; varying float vFog;
        void main(){ float along = vUv.y; float across = abs(vUv.x - 0.5) * 2.0;
          float a = smoothstep(0.0, 0.12, along) * pow(1.0 - along, 1.6) * (1.0 - across * across);
          gl_FragColor = vec4(color * a * k * 0.55 * vFog, 1.0); }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
    }));
    this.carpet.frustumCulled = false;
    this.carpet.renderOrder = 2;
    // ореолы фар
    const fp = new Float32Array(6);
    fp.set([-halfWidth, 0, 0.05, halfWidth, 0, 0.05]);
    const fg = new THREE.BufferGeometry();
    fg.setAttribute("position", new THREE.BufferAttribute(fp, 3));
    this.flare = new THREE.Points(fg, new THREE.ShaderMaterial({
      uniforms: this.u,
      vertexShader: /* glsl */ `
        uniform vec2 viewport; varying float vFacing;
        void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0);
          // ярче, когда смотрим в фары (камера спереди), сзади — едва видно
          vec3 fwd = normalize((modelViewMatrix * vec4(0.0, 0.0, 1.0, 0.0)).xyz);
          vFacing = 0.15 + 0.85 * smoothstep(-0.2, 0.8, dot(fwd, normalize(-mv.xyz)));
          gl_PointSize = clamp(0.9 * projectionMatrix[1][1] * viewport.y * 0.5 / max(-mv.z, 0.1), 2.0, 160.0);
          gl_Position = projectionMatrix * mv; }`,
      fragmentShader: /* glsl */ `
        uniform float k; uniform vec3 color; varying float vFacing;
        void main(){ float r = length(gl_PointCoord - 0.5) * 2.0; if (r > 1.0) discard;
          float c = exp(-r * r * 30.0) * 5.0 + exp(-r * r * 5.0) * 0.4;
          gl_FragColor = vec4(color * c * k * vFacing, 1.0); }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    this.flare.frustumCulled = false;
    this.group.add(this.carpet, this.flare);
  }

  /** Прицепить к машине: root — корень машины, head — локальная точка между фарами (CarVisual.headPos). */
  attachTo(root: THREE.Object3D, head: THREE.Vector3): void {
    this.group.removeFromParent();
    root.add(this.group);
    this.group.position.copy(head);
    this.group.rotation.set(0, 0, 0);
    // ковёр лежит на земле, а не на высоте фар
    this.carpet.position.set(0, -head.y + 0.03, 0);
    this.attached = true;
  }

  get isAttached(): boolean {
    return this.attached;
  }

  /** Без привязки к машине: поставить в мировую точку фар с курсом yaw. */
  place(headWorld: THREE.Vector3, yaw: number): void {
    if (this.attached) return;
    this.group.position.copy(headWorld);
    this.group.rotation.set(0, yaw, 0);
    this.carpet.position.set(0, -headWorld.y + 0.03, 0);
  }

  /** k: 0 — выкл, 1 — ночь. Сила SpotLight в канделах three (физкорректные единицы). */
  set(k: number): void {
    this.k = k;
    const per = this.lights.length === 1 ? 2 : 1;
    for (const l of this.lights) l.intensity = 210 * k * per;
    this.u.k.value = k;
    this.carpet.visible = k > 0.01;
    this.flare.visible = k > 0.01;
  }

  get intensity(): number {
    return this.k;
  }

  dispose(): void {
    this.group.removeFromParent();
    this.carpet.geometry.dispose();
    (this.carpet.material as THREE.Material).dispose();
    this.flare.geometry.dispose();
    (this.flare.material as THREE.Material).dispose();
    for (const l of this.lights) l.dispose();
  }
}
