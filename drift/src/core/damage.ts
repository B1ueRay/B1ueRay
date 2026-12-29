import type { VehicleParams } from "./tuning";

/** Повреждения узлов 0..1 (0 — целый). Хранятся в сейве машины. */
export interface Damage {
  bumperF: number;
  bumperR: number;
  panelsL: number;
  panelsR: number;
  radiator: number;
  engine: number;
  steering: number;
  suspFL: number;
  suspFR: number;
  suspRL: number;
  suspRR: number;
  wheelFL: number;
  wheelFR: number;
  wheelRL: number;
  wheelRR: number;
  /** смещение схождения от погнутых рычагов, град (знак — куда тянет) */
  toeShiftF: number;
  toeShiftR: number;
}

export const NO_DAMAGE: Damage = {
  bumperF: 0, bumperR: 0, panelsL: 0, panelsR: 0, radiator: 0, engine: 0, steering: 0,
  suspFL: 0, suspFR: 0, suspRL: 0, suspRR: 0, wheelFL: 0, wheelFR: 0, wheelRL: 0, wheelRR: 0, toeShiftF: 0, toeShiftR: 0,
};

export const DAMAGE_NAMES: Record<keyof Omit<Damage, "toeShiftF" | "toeShiftR">, string> = {
  bumperF: "Передний бампер", bumperR: "Задний бампер", panelsL: "Левые панели", panelsR: "Правые панели",
  radiator: "Радиатор", engine: "Двигатель", steering: "Рулевая рейка/тяги",
  suspFL: "Подвеска ПЛ", suspFR: "Подвеска ПП", suspRL: "Подвеска ЗЛ", suspRR: "Подвеска ЗП",
  wheelFL: "Диск ПЛ", wheelFR: "Диск ПП", wheelRL: "Диск ЗЛ", wheelRR: "Диск ЗП",
};

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));

/**
 * Удар: localX/localZ — точка контакта в осях машины (+z вперёд, +x влево),
 * vn — нормальная скорость удара, м/с; mass — масса машины.
 * Энергия E = ½·m·vn². Пороги (кДж) взяты из логики «скуфф / бампер / рычаг / мотор».
 */
export function applyHit(d: Damage, localX: number, localZ: number, vn: number, mass: number, halfLen: number): string[] {
  const E = (0.5 * mass * vn * vn) / 1000; // кДж
  const out: string[] = [];
  if (E < 2) return out; // царапина
  const front = localZ > halfLen * 0.35;
  const rear = localZ < -halfLen * 0.35;
  const left = localX > 0;
  const sev = clamp01((E - 2) / 60);
  const add = (k: keyof Damage, v: number) => {
    (d[k] as number) = clamp01((d[k] as number) + v);
  };
  if (front) {
    add("bumperF", sev * 1.4);
    if (E > 12) { add("radiator", sev * 0.9); out.push("Пробит радиатор — следи за температурой"); }
    if (E > 30) { add("engine", sev * 0.5); out.push("Удар по мотору"); }
  } else if (rear) {
    add("bumperR", sev * 1.4);
  } else {
    add(left ? "panelsL" : "panelsR", sev * 1.2);
  }
  // колёса и рычаги: удар рядом с колесом
  const nearFront = localZ > 0;
  if (E > 8) {
    const susp: keyof Damage = nearFront ? (left ? "suspFL" : "suspFR") : left ? "suspRL" : "suspRR";
    const wheel: keyof Damage = nearFront ? (left ? "wheelFL" : "wheelFR") : left ? "wheelRL" : "wheelRR";
    add(susp, sev * 0.8);
    add(wheel, sev * 0.6);
    // погнутый рычаг уводит схождение: машину тянет в сторону удара
    const shift = sev * 1.6 * (left ? 1 : -1);
    if (nearFront) d.toeShiftF = Math.max(-2.5, Math.min(2.5, d.toeShiftF + shift));
    else d.toeShiftR = Math.max(-2.5, Math.min(2.5, d.toeShiftR + shift));
    out.push(`${DAMAGE_NAMES[susp as keyof typeof DAMAGE_NAMES]}: погнут рычаг — машину тянет`);
  }
  if (E > 20 && nearFront) { add("steering", sev * 0.7); out.push("Погнута рулевая тяга — меньше выворот"); }
  return out;
}

/** Модифицирует параметры машины с учётом повреждений и температуры. */
export function damagedParams(p: VehicleParams, d: Damage, coolant: number): VehicleParams & { steerPull: number; vibration: number } {
  const overheat = clamp01((coolant - 108) / 18);
  const power = (1 - d.engine * 0.6) * (1 - overheat * 0.5);
  const frontWheel = (d.wheelFL + d.wheelFR) / 2;
  const rearWheel = (d.wheelRL + d.wheelRR) / 2;
  const frontSusp = (d.suspFL + d.suspFR) / 2;
  const rearSusp = (d.suspRL + d.suspRR) / 2;
  const aero = (d.bumperF + d.bumperR + d.panelsL + d.panelsR) / 4;
  return {
    ...p,
    powerW: p.powerW * power,
    peakTorque: p.peakTorque * power,
    muF: p.muF * (1 - frontWheel * 0.12 - frontSusp * 0.1),
    muR: p.muR * (1 - rearWheel * 0.12 - rearSusp * 0.1),
    maxLock: p.maxLock * (1 - d.steering * 0.35),
    drag: p.drag * (1 + aero * 0.25),
    downforce: p.downforce * (1 - d.bumperR * 0.6),
    steerPull: ((d.toeShiftF * 0.6 + d.toeShiftR * 0.3) * Math.PI) / 180,
    vibration: Math.max(d.wheelFL, d.wheelFR, d.wheelRL, d.wheelRR),
  };
}

/** Температура ОЖ: нагрев от нагрузки, охлаждение потоком; дырявый радиатор охлаждает хуже и теряет жидкость. */
export function coolantStep(temp: number, d: Damage, throttle: number, rpmFrac: number, speed: number, dt: number): number {
  const heat = 3 + throttle * rpmFrac * 9;
  const cooling = (2 + Math.min(speed, 30) * 0.35) * (1 - d.radiator * 0.85) * Math.max(0, (temp - 80) / 15);
  return Math.min(135, Math.max(20, temp + (heat - cooling) * dt * 0.6));
}

export interface RepairJob { key: keyof typeof DAMAGE_NAMES | "alignment"; name: string; cost: number; sec: number }

export function repairJobs(d: Damage, tier: number): RepairJob[] {
  const jobs: RepairJob[] = [];
  const base = [0, 1, 1.5, 2.2, 3.2][tier] ?? 1;
  for (const k of Object.keys(DAMAGE_NAMES) as (keyof typeof DAMAGE_NAMES)[]) {
    const v = d[k];
    // неполная запись (старый сейв) — отсутствующий узел считаем целым, а не NaN
    if (!(typeof v === "number" && v > 0.01)) continue;
    const kind = k.startsWith("susp") ? 500 : k.startsWith("wheel") ? 350 : k === "engine" ? 2500 : k === "radiator" ? 600 : k === "steering" ? 700 : 450;
    jobs.push({ key: k, name: DAMAGE_NAMES[k], cost: Math.round(kind * base * (0.4 + v)), sec: Math.round(8 + v * (k === "engine" ? 60 : 25)) });
  }
  if (Math.abs(d.toeShiftF || 0) + Math.abs(d.toeShiftR || 0) > 0.05) jobs.push({ key: "alignment", name: "Сход-развал (выставить геометрию)", cost: Math.round(150 * base), sec: 12 });
  return jobs;
}

export function applyRepair(d: Damage, key: RepairJob["key"]): void {
  if (key === "alignment") {
    d.toeShiftF = 0;
    d.toeShiftR = 0;
    return;
  }
  d[key] = 0;
  // замена рычага возвращает геометрию частично — остальное на сход-развале
  if (key.startsWith("susp")) {
    if (key === "suspFL" || key === "suspFR") d.toeShiftF *= 0.3;
    else d.toeShiftR *= 0.3;
  }
}

export function damageTotal(d: Damage): number {
  return (Object.keys(DAMAGE_NAMES) as (keyof typeof DAMAGE_NAMES)[]).reduce((a, k) => a + d[k], 0) / Object.keys(DAMAGE_NAMES).length;
}
