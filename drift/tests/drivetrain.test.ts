import { describe, expect, it } from "vitest";
import { CARS, carById, type CarSpec } from "../src/data/cars";
import { STOCK_BUILD, STOCK_TUNE, type Build, type Tune } from "../src/data/parts";
import { bodyDrag, deriveParams, RHO_AIR } from "../src/core/tuning";
import { weatherById } from "../src/data/world";
import { createState, step, PHYS_DT, type Assists, type CarState, type DriveInput } from "../src/core/physics";
import { IDLE, NO_ASSISTS, chaosTape, params } from "./helpers";

/**
 * Привод (RWD / AWD / FWD) и аэродинамика по машинам.
 * AWD: межосевой диф со статической долей `awd.front` + вязкостная муфта по разнице скоростей осей.
 */

const DRIFT: Partial<Build> = { diff: "welded", handbrake: "hydro", angleKit: "street", suspension: "coilover", tireF: "sport", tireR: "drift", clutch: "sport" };
const DRIFT_TUNE: Partial<Tune> = { heightF: -35, heightR: -30, springF: 0.55, springR: 0.5, damper: 0.55, arbF: 0.6, arbR: 0.45, camberF: -4.5, camberR: -0.75, toeF: -0.1, toeR: 0.15, caster: 7.5, ackermann: 0.3, pressureF: 2.0, pressureR: 2.6 };
const clear = weatherById("clear");

function paramsOf(spec: CarSpec, drift = false) {
  return deriveParams(spec, { ...STOCK_BUILD, ...(drift ? DRIFT : {}) }, { ...STOCK_TUNE, ...(drift ? DRIFT_TUNE : {}) }, clear);
}
function rolling(s: CarState, v: number, R: number, gear: number, ratio: number) {
  s.vz = v;
  s.wL = s.wR = s.wFL = s.wFR = v / R;
  s.gear = gear;
  s.engineW = (v / R) * ratio;
}
const fwd = (s: CarState) => s.vx * Math.sin(s.yaw) + s.vz * Math.cos(s.yaw);
const latV = (s: CarState) => s.vx * Math.cos(s.yaw) - s.vz * Math.sin(s.yaw);

describe("привод: распределение момента", () => {
  it("каждой машине назначен привод и реальная аэродинамика; AWD — с параметрами межосевого дифа", () => {
    for (const c of CARS) {
      expect(["RWD", "AWD", "FWD"]).toContain(c.drive);
      expect(c.aero.cd, c.id).toBeGreaterThanOrEqual(0.25);
      expect(c.aero.cd, c.id).toBeLessThanOrEqual(0.55);
      // лобовая площадь ≈ 0.78–0.9 от габарита ширина×высота
      const k = c.aero.area / (c.body.width * c.body.height);
      expect(k, c.id).toBeGreaterThan(0.72);
      expect(k, c.id).toBeLessThan(0.95);
      if (c.drive === "AWD") {
        expect(c.awd, c.id).toBeDefined();
        expect(c.awd!.front).toBeGreaterThanOrEqual(0);
        expect(c.awd!.front).toBeLessThanOrEqual(0.5); // дрифт-игра: только с задним смещением
      }
    }
    expect(CARS.filter((c) => c.drive === "AWD").length).toBeGreaterThanOrEqual(2);
  });

  it("сумма моментов на осях = выход трансмиссии (Tc·i·η) на любом шаге, у всех машин и приводов", () => {
    for (const base of CARS) {
      for (const drive of ["RWD", "AWD", "FWD"] as const) {
        const spec: CarSpec = { ...base, drive, awd: base.awd ?? { front: 0.35, coupling: 60, cap: 1000 } };
        const p = paramsOf(spec);
        const s = createState(0, 0, 0, p);
        for (const inp of chaosTape(base.id.length * 7 + drive.length, 600)) {
          step(p, s, inp, PHYS_DT, NO_ASSISTS);
          expect(Math.abs(s.torqueF + s.torqueR - s.torqueDrive)).toBeLessThan(1e-6 * (1 + Math.abs(s.torqueDrive)));
          if (drive === "RWD") expect(Math.abs(s.torqueF)).toBe(0);
          if (drive === "FWD") expect(Math.abs(s.torqueR)).toBe(0);
        }
      }
    }
  });

  it("AWD без муфты: доля переда ровно равна статической; с муфтой — растёт, когда зад буксует", () => {
    const spec = carById("soraR4");
    const fixed = paramsOf({ ...spec, awd: { ...spec.awd!, coupling: 0 } });
    const s = createState(0, 0, 0, fixed);
    rolling(s, 12, fixed.wheelRadius, 2, fixed.gears[1] * fixed.finalDrive);
    for (let i = 0; i < 120; i++) {
      step(fixed, s, { ...IDLE, throttle: 1 }, PHYS_DT, NO_ASSISTS);
      if (Math.abs(s.torqueDrive) > 50) expect(s.torqueF / s.torqueDrive).toBeCloseTo(spec.awd!.front, 9);
    }
    // зад на льду (gripR 0.25): задние колёса обгоняют передние → муфта гонит момент вперёд
    const p = paramsOf(spec);
    const s2 = createState(0, 0, 0, p);
    rolling(s2, 12, p.wheelRadius, 2, p.gears[1] * p.finalDrive);
    let shareSum = 0;
    let n = 0;
    for (let i = 0; i < 240; i++) {
      step(p, s2, { ...IDLE, throttle: 1 }, PHYS_DT, NO_ASSISTS, { gripF: 1, gripR: 0.25 });
      if (i > 60 && s2.torqueDrive > 50) {
        shareSum += s2.torqueF / s2.torqueDrive;
        n++;
      }
    }
    expect(n).toBeGreaterThan(50);
    expect(shareSum / n).toBeGreaterThan(spec.awd!.front + 0.05);
    expect(shareSum / n).toBeLessThanOrEqual(0.5 + 1e-9); // блокировка — не больше 50:50
  });

  it("подключаемый перед (Raijin, front = 0): на сцеплении почти задний привод, при пробуксовке зада — до половины момента вперёд", () => {
    const p = params("raijin");
    const s = createState(0, 0, 0, p);
    rolling(s, 25, p.wheelRadius, 4, p.gears[3] * p.finalDrive);
    let cruise = 0;
    for (let i = 0; i < 240; i++) {
      step(p, s, { ...IDLE, throttle: 0.4 }, PHYS_DT, NO_ASSISTS);
      if (i > 60 && s.torqueDrive > 100) cruise = Math.max(cruise, Math.abs(s.torqueF) / s.torqueDrive);
    }
    expect(cruise).toBeLessThan(0.1);
    const s2 = createState(0, 0, 0, p);
    rolling(s2, 8, p.wheelRadius, 1, p.gears[0] * p.finalDrive);
    let peak = 0;
    for (let i = 0; i < 240; i++) {
      step(p, s2, { ...IDLE, throttle: 1 }, PHYS_DT, NO_ASSISTS, { gripF: 1, gripR: 0.35 });
      if (s2.torqueDrive > 100) peak = Math.max(peak, s2.torqueF / s2.torqueDrive);
    }
    expect(peak).toBeGreaterThan(0.2);
    expect(peak).toBeLessThanOrEqual(0.5 + 1e-9);
  });

  it("ручник размыкает межосевую муфту (как на раллийных AWD): момент делится только статически", () => {
    const spec = carById("soraR4");
    const p = paramsOf(spec, true);
    const s = createState(0, 0, 0, p);
    rolling(s, 15, p.wheelRadius, 2, p.gears[1] * p.finalDrive);
    for (let i = 0; i < 60; i++) {
      step(p, s, { ...IDLE, throttle: 1, handbrake: 1, clutch: 0 }, PHYS_DT, NO_ASSISTS);
      if (Math.abs(s.torqueDrive) > 1) expect(s.torqueF / s.torqueDrive).toBeCloseTo(spec.awd!.front, 9);
    }
  });

  it("старт на уличной резине: полный привод быстрее до 100 км/ч, чем тот же кузов с задним", () => {
    const t100 = (spec: CarSpec) => {
      const p = paramsOf(spec);
      const s = createState(0, 0, 0, p);
      for (let i = 0; i < 120 * 20; i++) {
        step(p, s, { ...IDLE, throttle: 1 }, PHYS_DT, NO_ASSISTS);
        if (s.speed >= 27.78) return i * PHYS_DT;
      }
      return Infinity;
    };
    for (const id of ["raijin", "soraR4"]) {
      const awd = t100(carById(id));
      const rwd = t100({ ...carById(id), drive: "RWD" });
      expect(awd, id).toBeLessThan(rwd - 0.5);
      // реальные R34 / GD-седан: 4.8–5.5 с; в игре — без учёта времени реакции и «идеальный» старт
      expect(awd, id).toBeGreaterThan(3.8);
      expect(awd, id).toBeLessThan(6.5);
    }
  });
});

describe("привод: поведение в заносе", () => {
  /** Вход ручником с газом в пол; дальше — «руки» с ассистом контрруля или водитель-контрруль с долей `cs`. */
  function slide(spec: CarSpec, driver: "assist" | "commit", cs = 0.7): number[] {
    const p = paramsOf(spec, true);
    const s = createState(0, 0, 0, p);
    rolling(s, 20, p.wheelRadius, 2, p.gears[1] * p.finalDrive);
    const as: Assists = { countersteer: driver === "assist" ? 0.6 : 0, stability: 0, autoGearbox: false };
    const slip: number[] = [];
    for (let i = 0; i < 120 * 6; i++) {
      const t = i * PHYS_DT;
      const inp: DriveInput = { ...IDLE, throttle: 1 };
      if (t < 0.5) {
        inp.steer = -1;
        inp.handbrake = t < 0.35 ? 1 : 0;
      } else if (driver === "commit") {
        // передние колёса по вектору скорости передней оси (×cs — меньше контрруля), газ в пол
        const u = fwd(s);
        const vxf = latV(s) + s.r * p.a;
        inp.steer = Math.max(-1, Math.min(1, (-Math.atan2(vxf, Math.max(1, Math.abs(u))) * 0.92 * cs) / p.maxLock));
      }
      step(p, s, inp, PHYS_DT, as);
      if (i % 60 === 59) slip.push(s.slipDeg);
    }
    return slip;
  }

  it("AWD вытягивает машину из заноса: с ассистом контрруля RWD-версия уходит в разворот, AWD выравнивается", () => {
    for (const id of ["raijin", "soraR4"]) {
      const awd = slide(carById(id), "assist");
      const rwd = slide({ ...carById(id), drive: "RWD" }, "assist");
      expect(Math.max(...rwd), id).toBeGreaterThan(90);
      expect(Math.max(...awd), id).toBeLessThan(60);
      expect(awd[awd.length - 1], id).toBeLessThan(5);
    }
  });

  it("AWD остаётся дрифт-машиной: смелый газ и меньше контрруля держат устойчивый занос 15–60° ≥ 3 с", () => {
    const slip = slide(carById("soraR4"), "commit", 0.7);
    const held = slip.slice(2).filter((a) => a > 15 && a < 60).length; // отсчёты по 0.5 с
    expect(held).toBeGreaterThanOrEqual(6);
    // тот же водитель на RWD-версии с тем же малым контррулём — разворот (RWD требует больше контрруля)
    const rwd = slide({ ...carById("soraR4"), drive: "RWD" }, "commit", 0.7);
    expect(Math.max(...rwd)).toBeGreaterThan(100);
  });
});

describe("аэродинамика по машинам", () => {
  it("сопротивление = ½ρ·Cd·A (+ надбавки крыла и расширителей)", () => {
    for (const c of CARS) {
      const p = params(c.id);
      expect(p.drag, c.id).toBeCloseTo(0.5 * RHO_AIR * c.aero.cd * c.aero.area, 9);
      expect(bodyDrag(c)).toBeCloseTo(p.drag, 9);
      const w = params(c.id, { ...STOCK_BUILD, wing: "gt", widebody: 1 });
      expect(w.drag - p.drag).toBeCloseTo(0.11, 9);
      expect(p.liftF).toBeCloseTo(0.5 * RHO_AIR * c.aero.clF * c.aero.area, 9);
      expect(p.liftR).toBeCloseTo(0.5 * RHO_AIR * c.aero.clR * c.aero.area, 9);
    }
  });

  it("накат на нейтрали со 150 км/ч: замедление ≈ (½ρCdA·v² + качение)/m", () => {
    for (const id of ["vostok07", "vogelE3", "corvoC"]) {
      const c = carById(id);
      const p = params(id);
      const s = createState(0, 0, 0, p);
      rolling(s, 41.7, p.wheelRadius, 0, 0);
      const v0 = fwd(s);
      for (let i = 0; i < 12; i++) step(p, s, IDLE, PHYS_DT, NO_ASSISTS);
      const a = (v0 - fwd(s)) / (12 * PHYS_DT);
      const v = (v0 + fwd(s)) / 2;
      const expected = (bodyDrag(c) * v * v + 0.01 * (1 + v / 44.4) * p.mass * 9.81) / p.mass;
      expect(a / expected, id).toBeGreaterThan(0.9);
      expect(a / expected, id).toBeLessThan(1.15);
      // кирпич против обтекаемого: «семёрка» тормозится воздухом заметно сильнее
    }
    expect(bodyDrag(carById("vostok07"))).toBeGreaterThan(bodyDrag(carById("corvoC")) * 1.4);
  });

  it("подъёмная сила кузова разгружает ось на скорости (лифт > 0) или догружает (прижим < 0)", () => {
    for (const id of ["vostok07", "oniV12"]) {
      const p = params(id);
      const s = createState(0, 0, 0, p);
      rolling(s, 50, p.wheelRadius, 0, 0);
      step(p, s, IDLE, PHYS_DT, NO_ASSISTS);
      const total = s.fz.reduce((a, b) => a + b, 0);
      const expected = p.mass * 9.81 - (p.liftF + p.liftR) * fwd(s) ** 2 + p.downforce * fwd(s) ** 2;
      expect(total / expected, id).toBeCloseTo(1, 2);
    }
  });
});

/**
 * Максималка в стоке — в пределах ±15 % от правдоподобной реальной цифры архетипа
 * (без электронного ограничителя; для вымышленных DLC-машин — оценка по мощности и Cd·A их класса).
 */
const VMAX_REF: Record<string, number> = {
  vostok07: 150, // ВАЗ-2107 1.6: 150 км/ч
  toraZ86: 200, // AE86 4A-GE: ~195–200
  kanzenNA: 203, // NA 1.8: 203
  hoshiS3: 228, // S13 180SX CA18DET: ~225–230
  hoshiS5: 250, // S15 Spec-R без ограничителя: ~250
  vogelE3: 233, // E36 325i: 233
  kanzenRX7: 256, // FD3S (US): 159 mph
  kurogane: 255, // JZX100 Tourer V без ограничителя: ~250–260
  vogelTouring: 265, // E39 540i Touring без ограничителя: ~260–270
  ronin86: 235, // GR86 6MT: 226 паспорт (с ограничителем), по сопротивлению ~240
  falkonGT: 270, // Mustang GT S550 без ограничителя: ~265–280
  supreme4: 285, // A80 Twin Turbo без ограничителя: ~285
  corvoC: 290, // C7 Stingray: 290
  vostok05T: 220, // рестомод 185 л.с., Cd 0.46: оценка
  raijin: 295, // R34 без ограничителя: ~290–300
  soraR4: 255, // GD-седан 280 л.с.: ~250–255
  oniV12: 300, // V12 ~320 л.с., Cd·A 0.66: оценка
  phantomWide: 305, // оппозитная шестёрка 445 л.с., широкий кузов: оценка
  kitsune: 265, // 4-роторный 240 л.с., Cd·A 0.59: оценка
};

describe("максимальная скорость в стоке", () => {
  it("каждая машина — ±15 % от реальной/оценочной максималки", () => {
    for (const c of CARS) {
      const ref = VMAX_REF[c.id];
      expect(ref, `нет эталона максималки для ${c.id}`).toBeDefined();
      const p = params(c.id);
      const s = createState(0, 0, 0, p);
      let vmax = 0;
      for (let i = 0; i < 120 * 150; i++) {
        step(p, s, { ...IDLE, throttle: 1 }, PHYS_DT, NO_ASSISTS);
        vmax = Math.max(vmax, s.speed * 3.6);
      }
      expect(vmax / ref, `${c.id}: ${vmax.toFixed(0)} км/ч против ${ref}`).toBeGreaterThan(0.85);
      expect(vmax / ref, `${c.id}: ${vmax.toFixed(0)} км/ч против ${ref}`).toBeLessThan(1.15);
    }
  }, 120_000);
});
