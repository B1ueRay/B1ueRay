import * as THREE from "three";
import { concreteTexture, stripeTexture } from "./textures";

/** Студия гаража для предпросмотра тюнинга. */
export class GarageScene {
  readonly scene = new THREE.Scene();
  private holder = new THREE.Group();
  private angle = 0.6;
  private target = 0.6;
  private pitch = 0.22;
  dist = 6.4;

  constructor() {
    this.scene.background = new THREE.Color("#0c0d10");
    this.scene.fog = new THREE.Fog("#0c0d10", 14, 40);
    const tex = concreteTexture();
    tex.repeat.set(6, 6);
    const floor = new THREE.Mesh(new THREE.CircleGeometry(30, 64), new THREE.MeshStandardMaterial({ map: tex, color: "#6d6e72", roughness: 0.35, metalness: 0.2 }));
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.scene.add(floor);
    const plate = new THREE.Mesh(new THREE.CylinderGeometry(3.6, 3.6, 0.06, 64), new THREE.MeshStandardMaterial({ color: "#1b1c20", roughness: 0.4, metalness: 0.6 }));
    plate.position.y = 0.03;
    plate.receiveShadow = true;
    this.scene.add(plate);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(3.62, 0.03, 8, 96), new THREE.MeshStandardMaterial({ color: "#ff3d8b", emissive: "#ff3d8b", emissiveIntensity: 2 }));
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.06;
    this.scene.add(ring);
    // стены с полосами и стеллажи
    const wall = new THREE.Mesh(new THREE.CylinderGeometry(16, 16, 9, 48, 1, true), new THREE.MeshStandardMaterial({ color: "#1a1c21", roughness: 0.9, side: THREE.BackSide }));
    wall.position.y = 4.5;
    this.scene.add(wall);
    const stripe = new THREE.Mesh(new THREE.CylinderGeometry(15.9, 15.9, 0.6, 48, 1, true), new THREE.MeshStandardMaterial({ map: stripeTexture("#111", "#e0b000"), side: THREE.BackSide }));
    stripe.position.y = 1;
    (stripe.material as THREE.MeshStandardMaterial).map!.repeat.set(40, 1);
    this.scene.add(stripe);
    this.scene.add(new THREE.HemisphereLight("#9fb6ff", "#20181a", 0.5));
    const key = new THREE.SpotLight("#ffffff", 600, 40, 0.6, 0.5, 1.5);
    key.position.set(5, 9, 5);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.bias = -0.0003;
    this.scene.add(key, key.target);
    const rim = new THREE.SpotLight("#7ab8ff", 300, 40, 0.7, 0.6, 1.5);
    rim.position.set(-6, 6, -6);
    this.scene.add(rim, rim.target);
    const pinkRim = new THREE.PointLight("#ff3d8b", 30, 15);
    pinkRim.position.set(0, 1.5, -6);
    this.scene.add(pinkRim);
    for (let i = 0; i < 6; i++) {
      const tube = new THREE.Mesh(new THREE.BoxGeometry(3, 0.08, 0.08), new THREE.MeshStandardMaterial({ color: "#fff", emissive: "#e8f0ff", emissiveIntensity: 3 }));
      const a = (i / 6) * Math.PI * 2;
      tube.position.set(Math.cos(a) * 7, 7.5, Math.sin(a) * 7);
      tube.rotation.y = -a;
      this.scene.add(tube);
    }
    this.scene.add(this.holder);
  }

  setCar(obj: THREE.Object3D | null): void {
    this.holder.clear();
    if (obj) this.holder.add(obj);
  }

  rotate(d: number): void {
    this.target += d;
  }

  update(dt: number, cam: THREE.PerspectiveCamera, focus: "full" | "front" | "rear" | "wheel" = "full"): void {
    this.target += dt * 0.12;
    this.angle += (this.target - this.angle) * Math.min(1, dt * 4);
    const look = new THREE.Vector3(0, 0.6, 0);
    let dist = this.dist;
    if (focus === "wheel") { dist = 3.2; look.set(0.8, 0.35, 1.2); }
    if (focus === "rear") { dist = 4.2; look.set(0, 0.6, -1.6); }
    if (focus === "front") { dist = 4.2; look.set(0, 0.6, 1.6); }
    cam.position.set(look.x + Math.sin(this.angle) * dist, 1.2 + this.pitch * dist, look.z + Math.cos(this.angle) * dist);
    cam.lookAt(look);
  }
}
