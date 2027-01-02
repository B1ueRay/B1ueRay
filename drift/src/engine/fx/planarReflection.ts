import * as THREE from "three";
import { LAYER_FX, LAYER_GROUND } from "./globals";

/**
 * Планарное отражение для мокрой дороги: вся земля у нас в плоскости y≈0,
 * поэтому одна зеркальная камера обслуживает все дороги, площадки и лужи сразу.
 * Рендер в пониженном разрешении (0.25–0.5 от кадра), без теней, без земли (LAYER_GROUND)
 * и без частиц (LAYER_FX). Мип-карты дают дешёвое «размытие по шероховатости» в шейдере дороги.
 * Алгоритм зеркальной камеры и косой отсекающей плоскости — как в three/examples Reflector (Lengyel).
 */
export class PlanarReflection {
  readonly target: THREE.WebGLRenderTarget;
  readonly textureMatrix = new THREE.Matrix4();
  private cam = new THREE.PerspectiveCamera();
  private plane = new THREE.Plane();
  private clip = new THREE.Vector4();
  private q = new THREE.Vector4();
  private v = new THREE.Vector3();
  private look = new THREE.Vector3();
  private rot = new THREE.Matrix4();
  private camPos = new THREE.Vector3();
  private readonly normal = new THREE.Vector3(0, 1, 0);
  /** Высота зеркала (чуть выше дорожного полотна, чтобы не ловить колёса «внутри» асфальта). */
  height = 0.02;
  lastCalls = 0;

  constructor() {
    this.target = new THREE.WebGLRenderTarget(16, 16, {
      type: THREE.HalfFloatType,
      generateMipmaps: true,
      minFilter: THREE.LinearMipmapLinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: true,
    });
    this.cam.layers.set(0);
    this.cam.layers.disable(LAYER_FX);
    this.cam.layers.disable(LAYER_GROUND);
  }

  setSize(w: number, h: number): void {
    const W = Math.max(16, Math.floor(w));
    const H = Math.max(16, Math.floor(h));
    if (this.target.width !== W || this.target.height !== H) this.target.setSize(W, H);
  }

  render(gl: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera): void {
    const cam = this.cam;
    const n = this.normal;
    const p0 = this.v.set(0, this.height, 0);
    this.camPos.setFromMatrixPosition(camera.matrixWorld);
    if (this.camPos.y < this.height + 0.01) return;
    // позиция зеркальной камеры
    cam.position.copy(this.camPos);
    cam.position.y = 2 * this.height - this.camPos.y;
    // точка взгляда, отражённая
    this.rot.extractRotation(camera.matrixWorld);
    this.look.set(0, 0, -1).applyMatrix4(this.rot).add(this.camPos);
    this.look.y = 2 * this.height - this.look.y;
    cam.up.set(0, 1, 0).applyMatrix4(this.rot).reflect(n);
    cam.lookAt(this.look);
    cam.far = camera.far;
    cam.near = camera.near;
    cam.updateMatrixWorld();
    cam.projectionMatrix.copy(camera.projectionMatrix);
    cam.projectionMatrix.elements[8] *= -1;
    cam.projectionMatrix.elements[12] *= -1;

    this.textureMatrix.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
    this.textureMatrix.multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse);

    // косая отсекающая плоскость: всё, что ниже зеркала, не рисуем
    this.plane.setFromNormalAndCoplanarPoint(n, p0).applyMatrix4(cam.matrixWorldInverse);
    const c = this.clip.set(this.plane.normal.x, this.plane.normal.y, this.plane.normal.z, this.plane.constant);
    const pm = cam.projectionMatrix.elements;
    const q = this.q.set((Math.sign(c.x) + pm[8]) / pm[0], (Math.sign(c.y) + pm[9]) / pm[5], -1, (1 + pm[10]) / pm[14]);
    c.multiplyScalar(2 / c.dot(q));
    pm[2] = c.x;
    pm[6] = c.y;
    pm[10] = c.z + 1 - 0.003;
    pm[14] = c.w;
    cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();

    const prevRT = gl.getRenderTarget();
    const prevShadow = gl.shadowMap.autoUpdate;
    const callsBefore = gl.info.render.calls;
    gl.shadowMap.autoUpdate = false;
    gl.setRenderTarget(this.target);
    gl.state.buffers.depth.setMask(true);
    if (gl.autoClear === false) gl.clear();
    gl.render(scene, cam);
    gl.shadowMap.autoUpdate = prevShadow;
    gl.setRenderTarget(prevRT);
    this.lastCalls = gl.info.render.calls - callsBefore;
  }

  dispose(): void {
    this.target.dispose();
  }
}
