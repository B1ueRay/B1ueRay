import { describe, expect, it } from "vitest";
import {
  ENGINE_WORKLET_SRC, cycleFrequency, detectLayout, firingFrequency, firingPattern, harmonicSpectrum, pulseTimes, workletConfig,
} from "../src/engine/audioWorkletEngine";
import { EXHAUST_PROFILES } from "../src/engine/audio";
import { GENRES, generateTrack, sectionAt, trackName, type Genre } from "../src/engine/music";
import { CARS } from "../src/data/cars";

const intervals = (ts: number[]) => ts.slice(1).map((t, i) => t - ts[i]);

describe("firing order / pulse timing", () => {
  it("detects layouts from engine strings", () => {
    expect(detectLayout(4, false, "2.0 I4 турбо")).toBe("inline");
    expect(detectLayout(6, false, "2.5 I6 атмо")).toBe("inline");
    expect(detectLayout(8, false, "4.4 V8 атмо")).toBe("v");
    expect(detectLayout(4, false, "2.4 B4 атмо")).toBe("boxer");
    expect(detectLayout(6, false, "3.6 B6 твин-турбо")).toBe("boxer");
    expect(detectLayout(2, true, "1.3 ротор")).toBe("rotary");
    expect(detectLayout(12, false, "5.0 V12 атмо")).toBe("v");
  });

  it("I4 fires 1-3-4-2 every 180° — 200 pulses/s at 6000 rpm", () => {
    const p = firingPattern(4, false, "2.0 I4");
    expect(p.pulses.map((q) => q.cyl)).toEqual([1, 3, 4, 2]);
    expect(firingFrequency(p, 6000)).toBeCloseTo(200);
    const ts = pulseTimes(p, 6000, 1).map((x) => x.t);
    expect(ts.length).toBe(200);
    for (const d of intervals(ts)) expect(d).toBeCloseTo(0.005, 9);
  });

  it("I6 is evenly spaced at 120° (smooth howl)", () => {
    const p = firingPattern(6, false, "2.5 I6");
    expect(p.pulses.map((q) => q.cyl)).toEqual([1, 5, 3, 6, 2, 4]);
    const ts = pulseTimes(p, 7200, 0.5).map((x) => x.t);
    const iv = intervals(ts);
    const exp = 120 / (6 * 7200);
    for (const d of iv) expect(d).toBeCloseTo(exp, 9);
  });

  it("cross-plane V8: even overall, uneven per bank (burble)", () => {
    const p = firingPattern(8, false, "5.0 V8");
    expect(p.banks).toBe(2);
    const all = pulseTimes(p, 3000, 0.2);
    for (const d of intervals(all.map((x) => x.t))) expect(d).toBeCloseTo(90 / (6 * 3000), 9);
    const bankA = intervals(all.filter((x) => x.bank === 0).map((x) => x.t));
    const uniq = new Set(bankA.map((d) => Math.round(d * 1e6)));
    expect(uniq.size).toBeGreaterThan(1); // 270°/180°/90°/180° внутри банка
  });

  it("unequal-length boxer 4 has uneven collector arrival (rumble)", () => {
    const p = firingPattern(4, false, "2.4 B4");
    const iv = intervals(pulseTimes(p, 3000, 0.2).map((x) => x.t));
    const min = Math.min(...iv);
    const max = Math.max(...iv);
    expect(max / min).toBeGreaterThan(1.2);
    // но за цикл — ровно 4 импульса
    expect(firingFrequency(p, 3000)).toBeCloseTo(100);
  });

  it("rotary: each rotor fires once per eccentric-shaft rev", () => {
    const p = firingPattern(2, true, "1.3 ротор");
    expect(p.cycleDeg).toBe(360);
    expect(firingFrequency(p, 9000)).toBeCloseTo(300);
    expect(cycleFrequency(p, 9000)).toBeCloseTo(150);
    expect(pulseTimes(p, 9000, 1).length).toBe(300);
    expect(firingPattern(4, true, "2.6 4-ротор").pulses.length).toBe(4);
  });

  it("every car in the roster gets a valid pattern", () => {
    for (const c of CARS) {
      const p = firingPattern(c.cylinders, !!c.rotary, c.engine);
      expect(p.pulses.length).toBe(c.cylinders);
      for (const q of p.pulses) {
        expect(q.angle).toBeGreaterThanOrEqual(0);
        expect(q.angle).toBeLessThan(p.cycleDeg);
      }
      const cfg = workletConfig(p, EXHAUST_PROFILES.sport, c.redline, 900);
      expect(cfg.pulses.length).toBe(c.cylinders);
    }
  });

  it("fallback spectrum: even-firing I4 concentrates energy on firing harmonics", () => {
    const { real, imag } = harmonicSpectrum(firingPattern(4, false, "I4"), 16);
    const mag = (k: number) => Math.hypot(real[k], imag[k]);
    // у ровного I4 импульсы каждые 1/4 цикла — гармоники 1..3 гасятся, 4 — основная
    expect(mag(4)).toBeGreaterThan(10 * (mag(1) + mag(2) + mag(3)));
    // неровный оппозит даёт субгармоники (рокот)
    const b = harmonicSpectrum(firingPattern(4, false, "B4"), 16);
    const bm = (k: number) => Math.hypot(b.real[k], b.imag[k]);
    expect(bm(1) + bm(2) + bm(3)).toBeGreaterThan(0.2);
    for (const v of [...real, ...imag]) expect(Number.isFinite(v)).toBe(true);
  });

  it("worklet source registers the processor and parses", () => {
    expect(ENGINE_WORKLET_SRC).toContain("registerProcessor(\"ss-engine\"");
    // синтаксис: оборачиваем в функцию с заглушками глобалов ворклета
    const fn = new Function("AudioWorkletProcessor", "registerProcessor", "sampleRate", ENGINE_WORKLET_SRC);
    let Proc: (new () => { process: (i: unknown, o: Float32Array[][], p: Record<string, Float32Array>) => boolean }) | null = null;
    class Base {
      port = { onmessage: null as unknown, postMessage() {} };
    }
    fn(Base, (_n: string, c: typeof Proc) => (Proc = c), 48000);
    expect(Proc).not.toBeNull();
    // и реально генерирует звук без NaN
    const pr = new Proc!();
    const o0 = new Float32Array(128);
    const o1 = new Float32Array(128);
    let energy = 0;
    for (let b = 0; b < 400; b++) {
      pr.process([], [[o0], [o1]], { rpm: new Float32Array([3000]), throttle: new Float32Array([0.6]), cut: new Float32Array([0]), limiter: new Float32Array([0]), boost: new Float32Array([0]) });
      for (const v of o0) {
        expect(Number.isFinite(v)).toBe(true);
        energy += v * v;
      }
    }
    expect(Math.sqrt(energy / (400 * 128))).toBeGreaterThan(0.01);
  });
});

describe("exhaust profiles", () => {
  it("stock < sport < straight in loudness, rasp and muffler brightness", () => {
    const { stock, sport, straight, popcorn } = EXHAUST_PROFILES;
    expect(stock.loud).toBeLessThan(sport.loud);
    expect(sport.loud).toBeLessThan(straight.loud);
    expect(stock.drive).toBeLessThan(sport.drive);
    expect(sport.drive).toBeLessThan(straight.drive);
    expect(stock.muffler).toBeLessThan(sport.muffler);
    expect(sport.muffler).toBeLessThan(straight.muffler);
    expect(stock.pops).toBe(0);
    expect(popcorn.pops).toBeGreaterThan(straight.pops);
  });
});

describe("procedural music", () => {
  const genres: Genre[] = GENRES.map((g) => g.id);

  it("same seed → identical track (determinism)", () => {
    for (const g of genres) {
      expect(generateTrack(g, 42)).toEqual(generateTrack(g, 42));
      expect(trackName(g, 7)).toBe(trackName(g, 7));
    }
  });

  it("different seeds give distinct tracks", () => {
    for (const g of genres) {
      const sigs = new Set<string>();
      for (let s = 1; s <= 8; s++) {
        const t = generateTrack(g, s);
        sigs.add(JSON.stringify([t.bpm, t.root, t.A.lead.map((e) => e.notes), t.A.kick]));
      }
      expect(sigs.size).toBeGreaterThanOrEqual(6);
      const names = new Set(Array.from({ length: 8 }, (_, i) => trackName(g, i + 1)));
      expect(names.size).toBeGreaterThanOrEqual(6);
    }
  });

  it("tempo ranges fit the genre", () => {
    for (let s = 1; s < 30; s++) {
      const p = generateTrack("phonk", s).bpm;
      expect(p).toBeGreaterThanOrEqual(130);
      expect(p).toBeLessThanOrEqual(145);
      const w = generateTrack("synthwave", s).bpm;
      expect(w).toBeGreaterThanOrEqual(92);
      expect(w).toBeLessThanOrEqual(118);
      const l = generateTrack("lofi", s).bpm;
      expect(l).toBeLessThanOrEqual(88);
    }
  });

  it("patterns are well-formed", () => {
    for (const g of genres) {
      for (let s = 1; s < 10; s++) {
        const t = generateTrack(g, s);
        const steps = t.loopBars * 16;
        for (const pat of [t.A, t.B]) {
          for (const arr of [pat.kick, pat.snare, pat.hat, pat.ohat, pat.perc]) expect(arr.length).toBe(steps);
          for (const e of [...pat.bass, ...pat.lead, ...pat.chords, ...pat.arp]) {
            expect(e.step).toBeGreaterThanOrEqual(0);
            expect(e.step).toBeLessThan(steps);
            expect(e.len).toBeGreaterThan(0);
            for (const n of e.notes) {
              expect(Number.isInteger(n)).toBe(true);
              expect(n).toBeGreaterThanOrEqual(20);
              expect(n).toBeLessThanOrEqual(100);
            }
          }
          expect(pat.kick.some((v) => v > 0)).toBe(true);
        }
        if (g === "phonk") expect(t.A.lead.length).toBeGreaterThan(6); // ковбелл-мелодия
        expect(sectionAt(t, 0)).toBe("intro");
        expect(sectionAt(t, t.totalBars - 1)).toBe("outro");
      }
    }
  });
});
