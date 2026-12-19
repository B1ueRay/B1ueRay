import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { QUALITY_PRESETS, type Settings } from "../core/settings";

export class Renderer {
  readonly gl: THREE.WebGLRenderer;
  readonly camera: THREE.PerspectiveCamera;
  private composer: EffectComposer | null = null;
  private renderPass: RenderPass | null = null;
  private bloom: UnrealBloomPass | null = null;
  private pmrem: THREE.PMREMGenerator;
  private envCache = new Map<string, THREE.Texture>();
  private scene: THREE.Scene | null = null;
  pixelRatio = 1;

  constructor(container: HTMLElement, private settings: () => Settings) {
    this.gl = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance", preserveDrawingBuffer: false });
    this.gl.outputColorSpace = THREE.SRGBColorSpace;
    this.gl.toneMapping = THREE.ACESFilmicToneMapping;
    this.gl.toneMappingExposure = 1;
    this.gl.shadowMap.enabled = true;
    this.gl.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(this.gl.domElement);
    this.camera = new THREE.PerspectiveCamera(62, 1, 0.1, 5000);
    this.pmrem = new THREE.PMREMGenerator(this.gl);
    window.addEventListener("resize", () => this.resize());
    this.resize();
  }

  /** Внутреннее разрешение: «родное» или фиксированная высота (1080/1440/2160 = 4K). */
  resize(): void {
    const s = this.settings();
    const q = QUALITY_PRESETS[s.quality];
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
    if (this.composer) {
      this.composer.setPixelRatio(ratio);
      this.composer.setSize(w, h);
    }
  }

  renderSize(): { w: number; h: number } {
    const v = new THREE.Vector2();
    this.gl.getDrawingBufferSize(v);
    return { w: v.x, h: v.y };
  }

  setScene(scene: THREE.Scene): void {
    this.scene = scene;
    if (!this.composer) {
      this.composer = new EffectComposer(this.gl);
      this.renderPass = new RenderPass(scene, this.camera);
      this.composer.addPass(this.renderPass);
      this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.35, 0.5, 0.85);
      this.composer.addPass(this.bloom);
      this.composer.addPass(new OutputPass());
      this.resize();
    }
    this.renderPass!.scene = scene;
  }

  envFor(key: string, sky: string, night: boolean): THREE.Texture {
    const cached = this.envCache.get(key);
    if (cached) return cached;
    const env = new THREE.Scene();
    const geo = new THREE.SphereGeometry(50, 32, 16);
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      uniforms: { top: { value: new THREE.Color(sky) }, bottom: { value: new THREE.Color(night ? "#050507" : "#3a3430") } },
      vertexShader: "varying vec3 p; void main(){ p = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }",
      fragmentShader: "uniform vec3 top; uniform vec3 bottom; varying vec3 p; void main(){ float t = smoothstep(-0.2, 0.6, p.y); gl_FragColor = vec4(mix(bottom, top*1.4, t), 1.); }",
    });
    env.add(new THREE.Mesh(geo, mat));
    // «софтбоксы»: солнце днём, фонари ночью — дают блики на лаке
    const lampMat = new THREE.MeshBasicMaterial({ color: night ? "#ffcf8a" : "#ffffff" });
    for (let i = 0; i < (night ? 10 : 3); i++) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(night ? 2 : 14, 1, night ? 2 : 6), lampMat);
      const a = (i / (night ? 10 : 3)) * Math.PI * 2;
      b.position.set(Math.cos(a) * 35, night ? 10 : 30, Math.sin(a) * 35);
      b.lookAt(0, 0, 0);
      env.add(b);
    }
    const tex = this.pmrem.fromScene(env, 0.02).texture;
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
    const s = this.settings();
    const useBloom = s.bloom && QUALITY_PRESETS[s.quality].bloom;
    if (useBloom && this.composer) this.composer.render();
    else this.gl.render(this.scene, this.camera);
  }
}
