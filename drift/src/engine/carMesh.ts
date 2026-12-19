import * as THREE from "three";
import type { CarSpec, BodyStyle } from "../data/cars";
import type { Build, Tune } from "../data/parts";
import type { CarState } from "../core/physics";

interface Profile {
  nose: number; beltF: number; beltR: number; tail: number;
  hood: number; roofF: number; roofR: number; deck: number; roofH: number; bevel: number;
}

const PROFILES: Record<BodyStyle, Profile> = {
  coupe: { nose: 0.47, beltF: 0.62, beltR: 0.66, tail: 0.62, hood: 0.3, roofF: 0.45, roofR: 0.67, deck: 0.84, roofH: 1, bevel: 0.06 },
  fastback: { nose: 0.45, beltF: 0.6, beltR: 0.64, tail: 0.6, hood: 0.3, roofF: 0.44, roofR: 0.62, deck: 0.93, roofH: 1, bevel: 0.06 },
  sedan: { nose: 0.5, beltF: 0.62, beltR: 0.67, tail: 0.64, hood: 0.28, roofF: 0.4, roofR: 0.7, deck: 0.8, roofH: 1, bevel: 0.05 },
  wagon: { nose: 0.5, beltF: 0.6, beltR: 0.65, tail: 0.66, hood: 0.27, roofF: 0.38, roofR: 0.93, deck: 0.97, roofH: 1, bevel: 0.05 },
  roadster: { nose: 0.45, beltF: 0.66, beltR: 0.7, tail: 0.66, hood: 0.34, roofF: 0.5, roofR: 0.64, deck: 0.74, roofH: 0.96, bevel: 0.07 },
  muscle: { nose: 0.52, beltF: 0.64, beltR: 0.68, tail: 0.66, hood: 0.35, roofF: 0.48, roofR: 0.7, deck: 0.86, roofH: 1, bevel: 0.06 },
  box: { nose: 0.58, beltF: 0.63, beltR: 0.65, tail: 0.63, hood: 0.27, roofF: 0.37, roofR: 0.7, deck: 0.78, roofH: 1, bevel: 0.025 },
  hyper: { nose: 0.3, beltF: 0.55, beltR: 0.64, tail: 0.62, hood: 0.32, roofF: 0.43, roofR: 0.6, deck: 0.86, roofH: 1, bevel: 0.07 },
};

export const WHEEL_R = 0.31;
const SILL = 0.17;

export interface CarVisual {
  root: THREE.Group;
  body: THREE.Group;
  wheels: { pivot: THREE.Group; spin: THREE.Group; front: boolean; side: number }[];
  exhaustLocal: THREE.Vector3[];
  headPos: THREE.Vector3;
  tailMat: THREE.MeshStandardMaterial;
  headMat: THREE.MeshStandardMaterial;
  paint: THREE.MeshPhysicalMaterial;
  rearWheelLocal: THREE.Vector3[];
  dispose(): void;
}

function profileShape(spec: CarSpec, p: Profile, axleF: number, axleR: number, archR: number): THREE.Shape {
  const L = spec.body.length;
  const H = spec.body.height;
  const zf = L / 2;
  const at = (frac: number) => zf - frac * L;
  const s = new THREE.Shape();
  s.moveTo(zf, SILL + 0.05);
  s.lineTo(zf + 0.02, p.nose * H);
  s.lineTo(at(p.hood), p.beltF * H);
  s.lineTo(at(p.deck), p.beltR * H);
  s.lineTo(-zf, p.tail * H);
  s.lineTo(-zf - 0.01, SILL + 0.06);
  // днище с арками (сзади вперёд)
  const cy = WHEEL_R;
  const archDz = Math.sqrt(Math.max(0.01, archR * archR - (cy - SILL) * (cy - SILL)));
  const arch = (zc: number) => {
    s.lineTo(zc - archDz, SILL);
    const a0 = Math.atan2(SILL - cy, -archDz);
    const a1 = Math.atan2(SILL - cy, archDz);
    // от левой точки по верху к правой
    const steps = 14;
    let start = a0;
    if (start < 0) start += Math.PI * 2;
    let end = a1;
    if (end > start) end -= Math.PI * 2;
    for (let i = 1; i <= steps; i++) {
      const a = start + ((end - start) * i) / steps;
      s.lineTo(zc + Math.cos(a) * archR, cy + Math.sin(a) * archR);
    }
  };
  s.lineTo(-zf + 0.1, SILL);
  arch(axleR);
  arch(axleF);
  s.lineTo(zf - 0.08, SILL);
  s.closePath();
  return s;
}

function extrude(shape: THREE.Shape, width: number, bevel: number): THREE.BufferGeometry {
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.05, width - bevel * 2), bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel * 0.8, bevelSegments: 3, curveSegments: 6,
  });
  g.rotateY(-Math.PI / 2);
  g.translate((width - bevel * 2) / 2, 0, 0);
  g.computeVertexNormals();
  return g;
}

function rustColor(hex: string, cond: number): THREE.Color {
  const c = new THREE.Color(hex);
  const rust = new THREE.Color("#5b3a22");
  return c.lerp(rust, (1 - cond / 100) * 0.75);
}

export function buildCarVisual(spec: CarSpec, build: Build, tune: Tune, color: string, bodyCond = 100): CarVisual {
  const p = PROFILES[spec.body.style];
  const L = spec.body.length;
  const H = spec.body.height;
  const wide = build.widebody ? 0.16 : 0;
  const W = spec.body.width + wide * 0.6;
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const disposables: { dispose(): void }[] = [];

  const paint = new THREE.MeshPhysicalMaterial({
    color: rustColor(color, bodyCond), metalness: bodyCond > 80 ? 0.55 : 0.2, roughness: bodyCond > 80 ? 0.32 : 0.75,
    clearcoat: bodyCond > 80 ? 1 : 0, clearcoatRoughness: 0.06,
  });
  const glass = new THREE.MeshPhysicalMaterial({ color: "#0b0e12", metalness: 0.3, roughness: 0.05, clearcoat: 1, transparent: true, opacity: 0.92 });
  const trim = new THREE.MeshStandardMaterial({ color: "#111214", roughness: 0.6, metalness: 0.2 });
  const chrome = new THREE.MeshStandardMaterial({ color: "#cfd3d8", roughness: 0.15, metalness: 1 });
  const headMat = new THREE.MeshStandardMaterial({ color: "#ffffff", emissive: "#fff6e0", emissiveIntensity: 1.2, roughness: 0.1 });
  const tailMat = new THREE.MeshStandardMaterial({ color: "#550000", emissive: "#ff1a1a", emissiveIntensity: 0.6, roughness: 0.2 });
  disposables.push(paint, glass, trim, chrome, headMat, tailMat);

  const axleShift = -0.04;
  const axleF = spec.wheelbase / 2 + axleShift;
  const axleR = -spec.wheelbase / 2 + axleShift;
  const archR = WHEEL_R + 0.07;

  const lower = extrude(profileShape(spec, p, axleF, axleR, archR), W, p.bevel);
  disposables.push(lower);
  const lowerMesh = new THREE.Mesh(lower, paint);
  lowerMesh.castShadow = true;
  lowerMesh.receiveShadow = true;
  body.add(lowerMesh);

  // салон (стекло) + крыша
  const zf = L / 2;
  const at = (frac: number) => zf - frac * L;
  const cab = new THREE.Shape();
  cab.moveTo(at(p.hood) - 0.02, p.beltF * H - 0.01);
  cab.lineTo(at(p.roofF), p.roofH * H);
  cab.lineTo(at(p.roofR), p.roofH * H);
  cab.lineTo(at(p.deck) + 0.02, p.beltR * H - 0.01);
  cab.closePath();
  const cabW = W * 0.84;
  const cabG = extrude(cab, cabW, 0.03);
  disposables.push(cabG);
  const cabMesh = new THREE.Mesh(cabG, glass);
  cabMesh.castShadow = true;
  body.add(cabMesh);
  const roofLen = at(p.roofF) - at(p.roofR);
  const roofG = new THREE.BoxGeometry(cabW * 0.96, 0.035, roofLen * 0.98);
  disposables.push(roofG);
  const roof = new THREE.Mesh(roofG, spec.body.style === "roadster" ? trim : paint);
  roof.position.set(0, p.roofH * H + 0.02, (at(p.roofF) + at(p.roofR)) / 2);
  roof.castShadow = true;
  body.add(roof);
  // стойки
  const pillarG = new THREE.BoxGeometry(0.05, 1, 0.07);
  disposables.push(pillarG);
  for (const side of [-1, 1]) {
    for (const [z0, y0, z1, y1] of [
      [at(p.hood) - 0.02, p.beltF * H, at(p.roofF), p.roofH * H],
      [at(p.roofR), p.roofH * H, at(p.deck) + 0.02, p.beltR * H],
    ]) {
      const m = new THREE.Mesh(pillarG, paint);
      const len = Math.hypot(z1 - z0, y1 - y0);
      m.scale.y = len;
      m.position.set((side * cabW) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
      m.rotation.x = Math.atan2(z1 - z0, y1 - y0);
      body.add(m);
    }
  }

  // фары/фонари
  const lampG = new THREE.BoxGeometry(0.32, 0.09, 0.05);
  disposables.push(lampG);
  const headPos = new THREE.Vector3(0, p.nose * H - 0.08, zf + 0.03);
  for (const side of [-1, 1]) {
    const h = new THREE.Mesh(lampG, headMat);
    h.position.set(side * (W / 2 - 0.25), p.nose * H - 0.08, zf + 0.025);
    body.add(h);
    const t = new THREE.Mesh(lampG, tailMat);
    t.position.set(side * (W / 2 - 0.25), p.tail * H - 0.1, -zf - 0.02);
    body.add(t);
  }
  // решётка и диффузор
  const grilleG = new THREE.BoxGeometry(W * 0.5, 0.12, 0.04);
  disposables.push(grilleG);
  const grille = new THREE.Mesh(grilleG, trim);
  grille.position.set(0, p.nose * H - 0.2, zf + 0.03);
  body.add(grille);
  const lipG = new THREE.BoxGeometry(W * 0.96, 0.05, 0.25);
  disposables.push(lipG);
  const lip = new THREE.Mesh(lipG, trim);
  lip.position.set(0, SILL + 0.02, zf - 0.08);
  body.add(lip);
  const sideSkirtG = new THREE.BoxGeometry(0.05, 0.06, spec.wheelbase - archR * 2);
  disposables.push(sideSkirtG);
  for (const side of [-1, 1]) {
    const sk = new THREE.Mesh(sideSkirtG, trim);
    sk.position.set((side * W) / 2, SILL + 0.02, axleShift);
    body.add(sk);
    // зеркала
    const mir = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.08, 0.1), paint);
    mir.position.set(side * (W / 2 + 0.04), p.beltF * H + 0.06, at(p.hood) - 0.12);
    body.add(mir);
    disposables.push(mir.geometry);
  }

  // широкий кузов: расширители
  if (build.widebody) {
    const flareG = new THREE.CylinderGeometry(archR + 0.05, archR + 0.05, 0.2, 18, 1, true, 0, Math.PI);
    disposables.push(flareG);
    for (const z of [axleF, axleR]) for (const side of [-1, 1]) {
      const f = new THREE.Mesh(flareG, paint);
      f.rotation.z = Math.PI / 2;
      f.rotation.y = Math.PI / 2;
      f.position.set(side * (W / 2 + 0.02), WHEEL_R, z);
      f.castShadow = true;
      body.add(f);
    }
  }

  // крыло
  if (build.wing === "gt") {
    const plate = new THREE.Mesh(new THREE.BoxGeometry(W * 0.92, 0.03, 0.32), trim);
    plate.position.set(0, p.beltR * H + 0.33, -zf + 0.3);
    plate.rotation.x = -0.08;
    body.add(plate);
    disposables.push(plate.geometry);
    for (const side of [-1, 1]) {
      const up = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.32, 0.12), trim);
      up.position.set(side * W * 0.28, p.beltR * H + 0.17, -zf + 0.32);
      body.add(up);
      disposables.push(up.geometry);
      const end = new THREE.Mesh(new THREE.BoxGeometry(0.015, 0.14, 0.36), trim);
      end.position.set((side * W * 0.92) / 2, p.beltR * H + 0.33, -zf + 0.3);
      body.add(end);
      disposables.push(end.geometry);
    }
  } else if (build.wing === "duck") {
    const duck = new THREE.Mesh(new THREE.BoxGeometry(W * 0.8, 0.05, 0.16), paint);
    duck.position.set(0, p.beltR * H + 0.03, -zf + 0.15);
    duck.rotation.x = -0.25;
    body.add(duck);
    disposables.push(duck.geometry);
  }

  // выхлоп
  const exhaustLocal: THREE.Vector3[] = [];
  const tipR = build.exhaust === "straight" || build.exhaust === "popcorn" ? 0.055 : 0.04;
  const tipG = new THREE.CylinderGeometry(tipR, tipR, 0.2, 12, 1, true);
  disposables.push(tipG);
  const dual = spec.cylinders >= 6 || build.exhaust !== "stock";
  for (const x of dual ? [-W * 0.3, W * 0.3] : [W * 0.3]) {
    const tip = new THREE.Mesh(tipG, chrome);
    tip.rotation.x = Math.PI / 2;
    tip.position.set(x, SILL + 0.06, -zf - 0.02);
    body.add(tip);
    exhaustLocal.push(new THREE.Vector3(x, SILL + 0.06, -zf - 0.14));
  }

  // колёса
  const wheelW = 0.21 + { stock: 0, wide: 0.03, xwide: 0.06 }[build.wheels];
  const trackHalf = (spec.track + wide + { stock: 0, wide: 0.06, xwide: 0.12 }[build.wheels]) / 2;
  const tireG = new THREE.CylinderGeometry(WHEEL_R, WHEEL_R, wheelW, 28);
  tireG.rotateZ(Math.PI / 2);
  const rimG = new THREE.CylinderGeometry(WHEEL_R * 0.66, WHEEL_R * 0.66, wheelW + 0.012, 20);
  rimG.rotateZ(Math.PI / 2);
  const spokeG = new THREE.BoxGeometry(0.02, WHEEL_R * 1.2, 0.05);
  const discG = new THREE.CylinderGeometry(WHEEL_R * 0.5, WHEEL_R * 0.5, 0.03, 18);
  discG.rotateZ(Math.PI / 2);
  disposables.push(tireG, rimG, spokeG, discG);
  const tireMat = new THREE.MeshStandardMaterial({ color: "#151515", roughness: 0.92 });
  const rimMat = new THREE.MeshStandardMaterial({ color: build.wheels === "stock" ? "#9aa0a6" : "#2a2c30", metalness: 0.9, roughness: 0.25 });
  const discMat = new THREE.MeshStandardMaterial({ color: "#6a6a6a", metalness: 0.8, roughness: 0.4 });
  disposables.push(tireMat, rimMat, discMat);
  const wheels: CarVisual["wheels"] = [];
  const rearWheelLocal: THREE.Vector3[] = [];
  for (const [z, front] of [[axleF, true], [axleR, false]] as const) {
    for (const side of [1, -1]) {
      const pivot = new THREE.Group();
      pivot.position.set(side * (trackHalf - wheelW / 2 + 0.04), WHEEL_R, z);
      const camber = (front ? tune.camberF : tune.camberR) * (build.suspension === "pro" ? 1 : 0.3);
      pivot.rotation.z = -side * THREE.MathUtils.degToRad(camber);
      const spin = new THREE.Group();
      const tire = new THREE.Mesh(tireG, tireMat);
      tire.castShadow = true;
      spin.add(tire);
      const rim = new THREE.Mesh(rimG, rimMat);
      spin.add(rim);
      for (let k = 0; k < 5; k++) {
        const sp = new THREE.Mesh(spokeG, rimMat);
        sp.position.x = side * (wheelW / 2 + 0.008);
        sp.rotation.x = (k / 5) * Math.PI;
        spin.add(sp);
      }
      pivot.add(spin);
      const disc = new THREE.Mesh(discG, discMat);
      disc.position.x = -side * 0.02;
      pivot.add(disc);
      root.add(pivot);
      wheels.push({ pivot, spin, front, side });
      if (!front) rearWheelLocal.push(new THREE.Vector3(pivot.position.x, 0.02, z));
    }
  }

  // высота: кузов относительно колёс
  const hF = tune.heightF / 1000;
  const hR = tune.heightR / 1000;
  const adjustable = build.suspension !== "stock";
  body.userData.baseY = adjustable ? (hF + hR) / 2 : 0;
  body.userData.basePitch = adjustable ? Math.atan2(hR - hF, spec.wheelbase) : 0;
  body.position.y = body.userData.baseY;

  return {
    root, body, wheels, exhaustLocal, headPos, tailMat, headMat, paint, rearWheelLocal,
    dispose() {
      disposables.forEach((d) => d.dispose());
    },
  };
}

export function updateCarVisual(v: CarVisual, s: CarState, dt: number, rollStiff: number, braking: boolean): void {
  v.root.position.set(s.x, 0, s.z);
  v.root.rotation.y = s.yaw;
  const k = 0.016 / Math.max(0.3, rollStiff);
  const rollT = THREE.MathUtils.clamp(s.ay * k, -0.09, 0.09);
  const pitchT = THREE.MathUtils.clamp(-s.ax * k * 0.7, -0.05, 0.05);
  v.body.rotation.z += (rollT - v.body.rotation.z) * Math.min(1, dt * 8);
  v.body.rotation.x += (v.body.userData.basePitch + pitchT - v.body.rotation.x) * Math.min(1, dt * 8);
  const u = s.vx * Math.sin(s.yaw) + s.vz * Math.cos(s.yaw);
  for (const w of v.wheels) {
    if (w.front) w.pivot.rotation.y = s.delta;
    const omega = w.front ? u / WHEEL_R : w.side > 0 ? s.wL : s.wR;
    w.spin.rotation.x += omega * dt;
  }
  v.tailMat.emissiveIntensity = braking ? 3 : 0.6;
}
