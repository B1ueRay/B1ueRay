import * as THREE from "three";

/**
 * Стабилизированная тень солнца вокруг машины.
 * Квадрат ±R вокруг точки чуть впереди машины (туда смотрит камера), центр
 * привязан к сетке текселей в пространстве света → при движении тень не «кипит» (нет shimmer).
 * Поворот света постоянен в пределах погоды, поэтому достаточно квантовать сдвиг.
 */
export class ShadowFit {
  private right = new THREE.Vector3();
  private up = new THREE.Vector3();
  private dir = new THREE.Vector3();
  private c = new THREE.Vector3();
  private lastFwd = new THREE.Vector3(0, 0, 1);

  constructor(private light: THREE.DirectionalLight) {}

  /** Подогнать камеру теней: радиус R метров, карта mapSize, разброс глубины depth. */
  configure(radius: number, mapSize: number, softness: number): void {
    const sc = this.light.shadow.camera;
    sc.left = sc.bottom = -radius;
    sc.right = sc.top = radius;
    sc.near = 1;
    sc.far = 420;
    sc.updateProjectionMatrix();
    if (this.light.shadow.mapSize.x !== mapSize) {
      this.light.shadow.mapSize.set(mapSize, mapSize);
      this.light.shadow.map?.dispose();
      this.light.shadow.map = null;
    }
    // смещения в мировых единицах ∝ размеру текселя
    const texel = (2 * radius) / mapSize;
    this.light.shadow.bias = -0.0002;
    this.light.shadow.normalBias = texel * 0.9;
    this.light.shadow.radius = softness;
  }

  update(carPos: THREE.Vector3, yaw: number, sunDir: THREE.Vector3): void {
    const sc = this.light.shadow.camera;
    const R = sc.right;
    const mapSize = this.light.shadow.mapSize.x;
    // базис света
    this.dir.copy(sunDir).normalize();
    const ref = Math.abs(this.dir.y) > 0.99 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
    this.right.crossVectors(ref, this.dir).normalize();
    this.up.crossVectors(this.dir, this.right).normalize();
    // смещение вперёд по курсу (сглаженное), чтобы тень покрывала то, что видит камера
    const fwd = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
    this.lastFwd.lerp(fwd, 0.08).normalize();
    this.c.copy(carPos).addScaledVector(this.lastFwd, R * 0.45);
    this.c.y = 0;
    // квантование по текселям в плоскости света
    const texel = (2 * R) / mapSize;
    const x = Math.round(this.c.dot(this.right) / texel) * texel;
    const y = Math.round(this.c.dot(this.up) / texel) * texel;
    const z = this.c.dot(this.dir);
    this.c.set(0, 0, 0).addScaledVector(this.right, x).addScaledVector(this.up, y).addScaledVector(this.dir, z);
    this.light.target.position.copy(this.c);
    this.light.position.copy(this.c).addScaledVector(this.dir, 200);
    this.light.target.updateMatrixWorld();
    this.light.updateMatrixWorld();
  }
}
