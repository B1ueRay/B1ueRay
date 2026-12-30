import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { QUALITY_PRESETS, type QualityPreset, type Settings } from "../core/settings";
import { WEATHERS, type WeatherId } from "../data/world";
import { SkyDome } from "./skyDome";
import { setParticleBudget } from "./effects";
import { setTextureAnisotropy } from "./textures";
import { atmosphereFor } from "./fx/atmosphere";
import { PostPipeline } from "./fx/pipeline";
import { DynamicResolution } from "./fx/dynamicResolution";
import { LAYER_FX, LAYER_GROUND, setActiveQuality, type PreRenderHook } from "./fx/globals";

export interface RenderStats {
  /** Вызовы отрисовки за кадр — все проходы (тени, отражение, сцена, эффекты, пост). */
  calls: number;
  triangles: number;
  /** Разбивка: основная сцена / эффекты / пост-обработка. */
  sceneCalls: number;
  fxCalls: number;
  postCalls: number;
  geometries: number;
  textures: number;
  programs: number;
  /** Масштаб динамического разрешения и итоговый внутренний размер. */
  scale: number;
  w: number;
  h: number;
  frameMs: number;
  quality: Settings["quality"];
}

const urlParams = typeof location !== "undefined" ? new URLSearchParams(location.search) : new URLSearchParams();

export class Renderer {
  readonly gl: THREE.WebGLRenderer;
  readonly camera: THREE.PerspectiveCamera;
  private pipeline: PostPipeline;
  private pmrem: THREE.PMREMGenerator;
  private envCache = new Map<string, THREE.Texture>();
  private scene: THREE.Scene | null = null;
  private configured = "";
  private t0 = performance.now();
  private last: RenderStats | null = null;
  private statsEl: HTMLElement | null = null;
  private statsTimer = 0;
  readonly drs = new DynamicResolution();
  pixelRatio = 1;
  private canvasW = 0;
  private canvasH = 0;

  constructor(container: HTMLElement, private settings: () => Settings) {
    // MSAA делаем в HDR-буфере пайплайна; у экранного буфера сглаживание не нужно.
    this.gl = new THREE.WebGLRenderer({ antialias: false, powerPreference: "high-performance", preserveDrawingBuffer: false, stencil: false });
    this.gl.outputColorSpace = THREE.SRGBColorSpace;
    this.gl.toneMapping = THREE.ACESFilmicToneMapping;
    this.gl.toneMappingExposure = 1;
    this.gl.shadowMap.enabled = true;
    this.gl.shadowMap.type = THREE.PCFShadowMap;
    this.gl.info.autoReset = false;
    container.appendChild(this.gl.domElement);
    this.camera = new THREE.PerspectiveCamera(62, 1, 0.1, 5000);
    this.camera.layers.enable(LAYER_GROUND);
    this.camera.layers.enable(LAYER_FX);
    this.pmrem = new THREE.PMREMGenerator(this.gl);
    this.pipeline = new PostPipeline(this.gl, this.camera);
    if (urlParams.get("drs") === "0") this.drs.enabled = false;
    window.addEventListener("resize", () => this.resize());
    this.resize();
    if (urlParams.has("stats")) this.makeStatsOverlay();
  }

  private preset(): QualityPreset {
    return QUALITY_PRESETS[this.settings().quality] ?? QUALITY_PRESETS.high;
  }

  /** Внутреннее разрешение: «родное» или фиксированная высота (1080/1440/2160 = 4K). */
  resize(): void {
    const s = this.settings();
    const q = this.preset();
    setActiveQuality(s.quality in QUALITY_PRESETS ? s.quality : "high");
    setParticleBudget(q.particles);
    setTextureAnisotropy(Math.min(q.anisotropy, this.gl.capabilities.getMaxAnisotropy()));
    const w = window.innerWidth;
    const h = window.innerHeight;
    let ratio: number;
    if (s.resolution === "native") ratio = Math.min(window.devicePixelRatio || 1, q.maxPixelRatio);
    else ratio = Math.min(4, Number(s.resolution) / h);
    this.pixelRatio = ratio;
    this.gl.setPixelRatio(ratio);
    this.gl.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.fov = s.fov;
    this.camera.updateProjectionMatrix();
    this.gl.shadowMap.enabled = s.shadows;
    this.drs.setRange(q.drsMin, q.drsMax);
    const bloomOn = s.bloom && q.bloom;
    const agx = urlParams.get("tonemap") === "agx";
    const key = `${s.quality}|${bloomOn}|${agx}`;
    if (key !== this.configured) {
      this.configured = key;
      this.pipeline.configure(q, bloomOn, agx);
    }
    this.applyRenderSize();
  }

  private applyRenderSize(): void {
    const v = new THREE.Vector2();
    this.gl.getDrawingBufferSize(v);
    const k = this.drs.scale;
    this.pipeline.setSize(v.x * k, v.y * k);
  }

  /** Размер реального внутреннего рендера (с учётом динамического разрешения). */
  renderSize(): { w: number; h: number } {
    return this.pipeline.size;
  }

  setScene(scene: THREE.Scene): void {
    this.scene = scene;
  }

  /**
   * Env-карта под погоду: то же небо, что и SkyDome (через fx/atmosphere), плюс «софтбоксы»:
   * солнце днём, фонари и неон ночью — дают правдоподобные блики на лаке.
   * key — id погоды (иначе — старый градиент по цвету sky).
   */
  envFor(key: string, sky: string, night: boolean): THREE.Texture {
    const cached = this.envCache.get(key);
    if (cached) return cached;
    const env = new THREE.Scene();
    const weather = WEATHERS.find((w) => w.id === (key as WeatherId));
    const disposables: { dispose(): void }[] = [];
    if (weather) {
      const a = atmosphereFor(weather);
      const dome = new SkyDome(50);
      dome.set({ top: a.skyTop, horizon: a.skyHorizon, ground: a.skyGround, sunDir: a.sunDir, sunPower: a.night ? 0 : Math.min(a.sunPower, 1.5), haze: a.haze, sunColor: a.sunColor, clouds: a.clouds * 0.6, stars: 0, moon: 0, phys: a.phys, physGain: a.physGain, mie: a.mie });
      env.add(dome.mesh);
      disposables.push(dome.mesh.geometry, dome.mesh.material as THREE.Material);
      if (!a.night) {
        // солнечный софтбокс: яркость под интенсивность солнца, чтобы блик на лаке не был «молочным»
        const sunMat = new THREE.MeshBasicMaterial({ color: a.sunColor.clone().multiplyScalar(4 + a.sunIntensity * 6) });
        const sun = new THREE.Mesh(new THREE.SphereGeometry(a.clouds > 0.8 ? 9 : 4, 16, 8), sunMat);
        sun.position.copy(a.sunDir).multiplyScalar(40);
        env.add(sun);
        disposables.push(sun.geometry, sunMat);
      } else {
        const warm = new THREE.MeshBasicMaterial({ color: new THREE.Color("#ffb468").multiplyScalar(6) });
        const cool = new THREE.MeshBasicMaterial({ color: new THREE.Color("#9fd2ff").multiplyScalar(3) });
        const neon = new THREE.MeshBasicMaterial({ color: new THREE.Color("#ff4fa0").multiplyScalar(2.5) });
        disposables.push(warm, cool, neon);
        for (let i = 0; i < 14; i++) {
          const ang = (i / 14) * Math.PI * 2 + 0.2;
          const m = i % 5 === 0 ? neon : i % 3 === 0 ? cool : warm;
          const g = new THREE.BoxGeometry(i % 2 ? 1.2 : 3, 0.6, 1.2);
          disposables.push(g);
          const b = new THREE.Mesh(g, m);
          b.position.set(Math.cos(ang) * 35, 6 + (i % 4) * 3, Math.sin(ang) * 35);
          b.lookAt(0, 0, 0);
          env.add(b);
        }
      }
    } else {
      const geo = new THREE.SphereGeometry(50, 32, 16);
      const mat = new THREE.ShaderMaterial({
        side: THREE.BackSide,
        uniforms: { top: { value: new THREE.Color(sky) }, bottom: { value: new THREE.Color(night ? "#050507" : "#3a3430") } },
        vertexShader: "varying vec3 p; void main(){ p = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }",
        fragmentShader: "uniform vec3 top; uniform vec3 bottom; varying vec3 p; void main(){ float t = smoothstep(-0.2, 0.6, p.y); gl_FragColor = vec4(mix(bottom, top*1.4, t), 1.); }",
      });
      env.add(new THREE.Mesh(geo, mat));
      disposables.push(geo, mat);
    }
    const tex = this.pmrem.fromScene(env, 0.02).texture;
    for (const d of disposables) d.dispose();
    this.envCache.set(key, tex);
    return tex;
  }

  studioEnv(): THREE.Texture {
    const c = this.envCache.get("studio");
    if (c) return c;
    const t = this.pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.envCache.set("studio", t);
    return t;
  }

  render(): void {
    if (!this.scene) return;
    const now = performance.now();
    if (this.drs.frame(now)) this.applyRenderSize();
    // кто-то снаружи поменял размер холста (setPixelRatio/setSize) — подстроить внутренний буфер
    const cv = this.gl.domElement;
    if (cv.width !== this.canvasW || cv.height !== this.canvasH) {
      this.canvasW = cv.width;
      this.canvasH = cv.height;
      this.applyRenderSize();
    }
    const scene = this.scene;
    const gl = this.gl;
    gl.info.reset();
    const time = (now - this.t0) / 1000;
    const pre = scene.userData.preRender as PreRenderHook | undefined;
    const size = this.pipeline.size;
    if (pre) pre(gl, this.camera, { w: size.w, h: size.h, preset: this.preset(), time });
    const exposure = typeof scene.userData.exposure === "number" ? scene.userData.exposure : 1;
    this.pipeline.render(scene, exposure, time);
    const ph = this.pipeline.phase;
    this.last = {
      calls: gl.info.render.calls, triangles: gl.info.render.triangles,
      sceneCalls: ph.scene, fxCalls: ph.fx, postCalls: ph.post,
      geometries: gl.info.memory.geometries, textures: gl.info.memory.textures, programs: gl.info.programs?.length ?? 0,
      scale: this.drs.scale, w: size.w, h: size.h, frameMs: this.drs.frameMs, quality: this.settings().quality,
    };
    if (this.statsEl && now - this.statsTimer > 500) {
      this.statsTimer = now;
      const s = this.last;
      this.statsEl.textContent = `${s.quality} · ${(1000 / s.frameMs).toFixed(0)} fps (${s.frameMs.toFixed(1)} ms) · ${s.w}×${s.h} @${s.scale.toFixed(2)}\n` +
        `calls ${s.calls} (scene ${s.sceneCalls}, fx ${s.fxCalls}, post ${s.postCalls}) · tris ${(s.triangles / 1000).toFixed(0)}k · prog ${s.programs} · tex ${s.textures}`;
    }
  }

  /** Статистика последнего кадра (renderer.info за все проходы кадра). */
  stats(): RenderStats | null {
    return this.last;
  }

  private makeStatsOverlay(): void {
    const el = document.createElement("pre");
    el.style.cssText = "position:fixed;right:6px;bottom:6px;z-index:9999;margin:0;padding:4px 6px;font:11px/1.3 ui-monospace,monospace;color:#cfe;background:rgba(0,0,0,.55);pointer-events:none;white-space:pre;border-radius:4px";
    document.body.appendChild(el);
    this.statsEl = el;
  }
}
