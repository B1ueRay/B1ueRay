import * as THREE from "three";
import { FullScreenQuad } from "three/examples/jsm/postprocessing/Pass.js";
import { GTAOPass } from "three/examples/jsm/postprocessing/GTAOPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { SMAAPass } from "three/examples/jsm/postprocessing/SMAAPass.js";
import { FXAAPass } from "three/examples/jsm/postprocessing/FXAAPass.js";
import type { QualityPreset } from "../../core/settings";
import { fxUniforms, LAYER_FX, LAYER_GROUND } from "./globals";

/**
 * Кадр:
 *  1. непрозрачная сцена + земля → HDR-буфер (HalfFloat, MSAA по пресету, depth-текстура);
 *  2. GTAO (половинное разрешение, нормали из глубины — без лишнего прохода сцены) → умножение на кадр;
 *  3. слой эффектов (дым, дождь, конусы света) поверх, мягкие частицы читают глубину из п.1;
 *  4. bloom (UnrealBloom, только high/ultra);
 *  5. грейд: экспозиция, тонмаппинг AgX/ACES, виньетка, дизеринг, sRGB;
 *  6. SMAA/FXAA (по пресету) → экран, с апскейлом из динамического разрешения.
 */
export class PostPipeline {
  private sceneRT: THREE.WebGLRenderTarget;
  private ldrRT: THREE.WebGLRenderTarget;
  private gtao: GTAOPass | null = null;
  private bloom: UnrealBloomPass | null = null;
  private smaa: SMAAPass | null = null;
  private fxaa: FXAAPass | null = null;
  private grade: FullScreenQuad;
  private gradeMat: THREE.ShaderMaterial;
  private aoQuad: FullScreenQuad;
  private aoMat: THREE.ShaderMaterial;
  private preset: QualityPreset | null = null;
  private bloomOn = false;
  private w = 1;
  private h = 1;
  private layersSave = new THREE.Layers();
  /** Включает мягкие частицы по глубине (нельзя читать depth, прикреплённую к текущему FBO). */
  private canSampleDepth = false;
  private camera: THREE.PerspectiveCamera;
  /** Статистика последнего кадра по фазам. */
  readonly phase = { scene: 0, fx: 0, post: 0 };

  constructor(private gl: THREE.WebGLRenderer, camera: THREE.PerspectiveCamera) {
    this.camera = camera;
    this.sceneRT = this.makeSceneRT(0);
    this.ldrRT = new THREE.WebGLRenderTarget(1, 1, { type: THREE.UnsignedByteType, depthBuffer: false });
    this.gradeMat = new THREE.ShaderMaterial({
      uniforms: {
        tDiffuse: { value: null },
        toneMappingExposure: { value: 1 },
        vignette: { value: 0.22 },
        time: { value: 0 },
      },
      defines: { AGX: 0 },
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
      fragmentShader: /* glsl */ `
        precision highp float;
        uniform sampler2D tDiffuse; uniform float vignette; uniform float time;
        varying vec2 vUv;
        // colorspace_pars уже в префиксе ShaderMaterial; тонмаппинг подключаем сами (toneMapped = false)
        #include <tonemapping_pars_fragment>
        float h12(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233)) + time) * 43758.5453); }
        void main(){
          vec3 c = texture2D(tDiffuse, vUv).rgb;
          #if AGX == 1
            c = AgXToneMapping(c);
          #else
            c = ACESFilmicToneMapping(c);
          #endif
          vec2 q = vUv - 0.5;
          c *= 1.0 - vignette * dot(q, q) * 2.2;
          vec4 o = sRGBTransferOETF(vec4(clamp(c, 0.0, 1.0), 1.0));
          o.rgb += (h12(gl_FragCoord.xy) - 0.5) / 255.0;
          gl_FragColor = vec4(o.rgb, 1.0);
        }`,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });
    this.grade = new FullScreenQuad(this.gradeMat);
    this.aoMat = new THREE.ShaderMaterial({
      uniforms: { tAO: { value: null }, intensity: { value: 0.85 } },
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
      fragmentShader: `uniform sampler2D tAO; uniform float intensity; varying vec2 vUv;
        void main(){ float ao = texture2D(tAO, vUv).r; gl_FragColor = vec4(vec3(mix(1.0, ao, intensity)), 1.0); }`,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendSrc: THREE.DstColorFactor,
      blendDst: THREE.ZeroFactor,
      blendEquation: THREE.AddEquation,
    });
    this.aoQuad = new FullScreenQuad(this.aoMat);
  }

  private makeSceneRT(samples: number): THREE.WebGLRenderTarget {
    const depth = new THREE.DepthTexture(1, 1);
    depth.type = THREE.UnsignedIntType;
    const rt = new THREE.WebGLRenderTarget(this.w, this.h, {
      type: THREE.HalfFloatType,
      samples,
      depthBuffer: true,
      depthTexture: depth,
    });
    rt.texture.name = "sceneHDR";
    return rt;
  }

  /** Перенастроить под пресет (вызывается при смене качества/bloom). */
  configure(p: QualityPreset, bloomOn: boolean, agx: boolean): void {
    const samples = p.msaa;
    if (!this.preset || this.preset.msaa !== samples) {
      this.sceneRT.dispose();
      this.sceneRT = this.makeSceneRT(samples);
      this.sceneRT.setSize(this.w, this.h);
      this.gtao?.dispose();
      this.gtao = null;
    }
    // Чтение depth во время рисования в тот же RT безопасно, только когда рисуем в MSAA-renderbuffer,
    // а читаем резолвнутую текстуру. При render-to-texture MSAA (мобильные) или без MSAA — нельзя.
    this.canSampleDepth = p.softParticles && samples > 0 && !this.gl.extensions.has("WEBGL_multisampled_render_to_texture");
    if (p.ao && !this.gtao) {
      this.gtao = new GTAOPass(new THREE.Scene(), this.camera, Math.max(1, this.w >> 1), Math.max(1, this.h >> 1), { depthTexture: this.sceneRT.depthTexture! });
      this.gtao.output = GTAOPass.OUTPUT.Off;
      this.gtao.updateGtaoMaterial({ radius: 1.4, distanceExponent: 1.6, thickness: 1.5, distanceFallOff: 1, scale: 1.15, samples: p.shadowMap >= 4096 ? 16 : 10 });
      this.gtao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: p.shadowMap >= 4096 ? 16 : 8 });
    } else if (!p.ao && this.gtao) {
      this.gtao.dispose();
      this.gtao = null;
    }
    this.bloomOn = bloomOn;
    if (bloomOn && !this.bloom) this.bloom = new UnrealBloomPass(new THREE.Vector2(this.w, this.h), 0.32, 0.5, 1.0);
    if (p.aa === "smaa" && !this.smaa) this.smaa = new SMAAPass();
    if (p.aa === "fxaa" && !this.fxaa) this.fxaa = new FXAAPass();
    this.gradeMat.defines.AGX = agx ? 1 : 0;
    this.gradeMat.needsUpdate = true;
    this.preset = p;
    this.applySize();
  }

  /** Размер внутреннего рендера (уже с учётом DPR и динамического разрешения). */
  setSize(w: number, h: number): void {
    w = Math.max(1, Math.floor(w));
    h = Math.max(1, Math.floor(h));
    if (w === this.w && h === this.h) return;
    this.w = w;
    this.h = h;
    this.applySize();
  }

  private applySize(): void {
    const { w, h } = this;
    this.sceneRT.setSize(w, h);
    this.ldrRT.setSize(w, h);
    this.gtao?.setSize(Math.max(1, w >> 1), Math.max(1, h >> 1));
    this.bloom?.setSize(w, h);
    this.smaa?.setSize(w, h);
    this.fxaa?.setSize(w, h);
    fxUniforms.viewport.value.set(w, h);
  }

  get size(): { w: number; h: number } {
    return { w: this.w, h: this.h };
  }

  render(scene: THREE.Scene, exposure: number, time: number): void {
    const gl = this.gl;
    const cam = this.camera;
    const p = this.preset!;
    fxUniforms.viewport.value.set(this.w, this.h);
    fxUniforms.cameraNear.value = cam.near;
    fxUniforms.cameraFar.value = cam.far;
    const info = gl.info.render;

    // 1. сцена без эффектов
    let c0 = info.calls;
    this.layersSave.mask = cam.layers.mask;
    cam.layers.enable(0);
    cam.layers.enable(LAYER_GROUND);
    cam.layers.disable(LAYER_FX);
    gl.setRenderTarget(this.sceneRT);
    // Последним в прошлом кадре рисовался материал с depthWrite=false (пост/частицы):
    // без явной маски autoClear не очистит глубину, и земля «проигрывает» z-тест устаревшему буферу.
    gl.state.buffers.depth.setMask(true);
    gl.render(scene, cam);
    this.phase.scene = info.calls - c0;

    // 2. AO
    c0 = info.calls;
    if (this.gtao) {
      this.gtao.render(gl, this.ldrRT, this.sceneRT, 0, false);
      this.aoMat.uniforms.tAO.value = this.gtao.gtaoMap;
      gl.setRenderTarget(this.sceneRT);
      const ac = gl.autoClear;
      gl.autoClear = false; // иначе FullScreenQuad очистит кадр перед умножением
      this.aoQuad.render(gl);
      gl.autoClear = ac;
    }

    // 3. эффекты
    const fx0 = info.calls;
    cam.layers.set(LAYER_FX);
    // null, если читать нельзя: иначе даже неиспользуемый сэмплер = feedback loop
    fxUniforms.sceneDepth.value = this.canSampleDepth ? this.sceneRT.depthTexture : null;
    fxUniforms.depthOn.value = this.canSampleDepth ? 1 : 0;
    const autoClear = gl.autoClear;
    const shadowAuto = gl.shadowMap.autoUpdate;
    const bg = scene.background;
    gl.autoClear = false;
    gl.shadowMap.autoUpdate = false;
    scene.background = null;
    gl.setRenderTarget(this.sceneRT);
    gl.render(scene, cam);
    scene.background = bg;
    gl.autoClear = autoClear;
    gl.shadowMap.autoUpdate = shadowAuto;
    fxUniforms.depthOn.value = 0;
    fxUniforms.sceneDepth.value = null;
    cam.layers.mask = this.layersSave.mask;
    this.phase.fx = info.calls - fx0;

    // 4. bloom
    if (this.bloomOn && this.bloom) this.bloom.render(gl, this.ldrRT, this.sceneRT, 0, false);

    // 5–6. грейд + AA
    gl.toneMappingExposure = exposure;
    this.gradeMat.uniforms.toneMappingExposure.value = exposure;
    this.gradeMat.uniforms.time.value = time % 100;
    this.gradeMat.uniforms.tDiffuse.value = this.sceneRT.texture;
    const aa = p.aa === "smaa" ? this.smaa : p.aa === "fxaa" ? this.fxaa : null;
    if (aa) {
      gl.setRenderTarget(this.ldrRT);
      this.grade.render(gl);
      aa.renderToScreen = true;
      aa.render(gl, null as unknown as THREE.WebGLRenderTarget, this.ldrRT, 0, false);
    } else {
      gl.setRenderTarget(null);
      this.grade.render(gl);
    }
    this.phase.post = info.calls - c0 - this.phase.fx;
  }

  dispose(): void {
    this.sceneRT.dispose();
    this.ldrRT.dispose();
    this.gtao?.dispose();
    this.bloom?.dispose();
    this.smaa?.dispose();
    this.fxaa?.dispose();
    this.gradeMat.dispose();
    this.aoMat.dispose();
  }
}
