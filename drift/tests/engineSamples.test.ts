import { describe, expect, it } from "vitest";
import { existsSync, readFileSync, statSync } from "node:fs";
import { ENGINE_SAMPLE_SETS, TYRE_SQUEAL_LOOP } from "../src/engine/engineSampleManifest";
import { RATE_MAX, RATE_MIN, layerPoints, mixVoices, neighbourGains, sampleArchetype, type SampleArchetype } from "../src/engine/engineSamples";
import { CARS } from "../src/data/cars";

const ARCH = Object.keys(ENGINE_SAMPLE_SETS) as SampleArchetype[];
const file = (a: string) => new URL(`../public/audio/engines/${a}.mp3`, import.meta.url);

describe("sampled engine: manifest and files", () => {
  it("every set has an idle loop, on-load and off-load loops, and its MP3 next to it", () => {
    for (const a of ARCH) {
      const loops = ENGINE_SAMPLE_SETS[a];
      expect(loops.filter((l) => l.layer === "idle").length, a).toBe(1);
      expect(loops.filter((l) => l.layer === "on").length, a).toBeGreaterThanOrEqual(3);
      expect(loops.filter((l) => l.layer === "off").length, a).toBeGreaterThanOrEqual(3);
      expect(existsSync(file(a)), a).toBe(true);
      // MP3 без ID3, с кадрами MPEG-1 Layer III
      const head = readFileSync(file(a)).subarray(0, 2);
      expect(head[0]).toBe(0xff);
      expect(head[1] & 0xe0).toBe(0xe0);
    }
    expect(existsSync(file("tyres"))).toBe(true);
    expect(TYRE_SQUEAL_LOOP.dur).toBeGreaterThan(0.5);
  });

  it("loops are long enough that MP3 padding (<50 ms) never reaches the looped period", () => {
    for (const a of ARCH) for (const l of ENGINE_SAMPLE_SETS[a]) {
      // петля записана дважды подряд, start указывает на середину: запас = dur/2
      expect(l.dur / 2, `${a} ${l.rpm}`).toBeGreaterThan(0.12);
      expect(l.start).toBeGreaterThanOrEqual(l.dur / 2 - 1e-6);
    }
  });

  it("phone budget: all engine audio together stays well under 2.5 MB", () => {
    const total = [...ARCH, "tyres"].reduce((s, a) => s + statSync(file(a)).size, 0);
    expect(total).toBeLessThan(2.5 * 1024 * 1024);
  });

  it("loops hold a whole number of engine cycles (seamless loop = exact rpm)", () => {
    const cyl: Record<SampleArchetype, number> = { i4: 4, i6: 6, v8: 8 };
    for (const a of ARCH) for (const l of ENGINE_SAMPLE_SETS[a]) {
      const cycles = (l.dur * l.rpm) / 120; // 4-тактный цикл = 2 оборота
      expect(Math.abs(cycles - Math.round(cycles)), `${a} ${l.rpm}`).toBeLessThan(0.01);
      expect(cyl[a]).toBeGreaterThan(0);
    }
  });
});

describe("sampled engine: archetype mapping", () => {
  it("maps engine strings from the roster", () => {
    expect(sampleArchetype(4, false, "1.6 I4 атмо")).toBe("i4");
    expect(sampleArchetype(4, false, "2.4 B4 атмо")).toBe("i4");
    expect(sampleArchetype(6, false, "3.0 I6 твин-турбо")).toBe("i6");
    expect(sampleArchetype(6, false, "3.6 B6 твин-турбо")).toBe("i6");
    expect(sampleArchetype(8, false, "6.2 V8 атмо")).toBe("v8");
    // ротор и V12 — синтез
    expect(sampleArchetype(2, true, "1.3 ротор твин-турбо")).toBeNull();
    expect(sampleArchetype(4, true, "2.6 4-ротор атмо")).toBeNull();
    expect(sampleArchetype(12, false, "5.0 V12 атмо")).toBeNull();
  });

  it("every piston car in the roster gets a sample set", () => {
    for (const c of CARS) {
      const a = sampleArchetype(c.cylinders, !!c.rotary, c.engine);
      if (c.rotary || c.cylinders > 8) expect(a, c.id).toBeNull();
      else expect(a, `${c.id} ${c.engine}`).not.toBeNull();
    }
  });
});

describe("sampled engine: crossfade maths", () => {
  it("neighbour crossfade is equal-power and lands exactly on a loop at its rpm", () => {
    const pts = layerPoints(ENGINE_SAMPLE_SETS.i4, "on");
    for (let rpm = 700; rpm < 8000; rpm += 137) {
      const g = neighbourGains(pts, rpm);
      expect(g.reduce((s, x) => s + x.gain * x.gain, 0)).toBeCloseTo(1, 9);
    }
    const at = neighbourGains(pts, pts[3].rpm);
    const main = at.find((x) => x.index === pts[3].index)!;
    expect(main.gain).toBeCloseTo(1, 6);
  });

  it("playbackRate = rpm / loop rpm, so the firing frequency follows rpm exactly", () => {
    const loops = ENGINE_SAMPLE_SETS.v8;
    const mix = mixVoices(loops, { rpm: 3000, load: 1, idle: 800, redline: 6600 });
    loops.forEach((l, i) => {
      const want = Math.min(RATE_MAX, Math.max(RATE_MIN, 3000 / l.rpm));
      expect(mix[i].rate).toBeCloseTo(want, 9);
      // частота вспышек V8 после растяжения: rpm/60 × 4
      if (mix[i].gain > 0 && want === 3000 / l.rpm) expect(((l.rpm / 60) * 4) * mix[i].rate).toBeCloseTo(200, 6);
    });
  });

  it("full throttle plays on-load loops, a lift at high rpm plays the overrun loops", () => {
    for (const a of ARCH) {
      const loops = ENGINE_SAMPLE_SETS[a];
      const layerGain = (m: { gain: number }[], layer: string) => m.reduce((s, x, i) => s + (loops[i].layer === layer ? x.gain ** 2 : 0), 0);
      const onMix = mixVoices(loops, { rpm: 3500, load: 1, idle: 850, redline: 7000 });
      const offMix = mixVoices(loops, { rpm: 3500, load: 0, idle: 850, redline: 7000 });
      expect(layerGain(onMix, "on"), a).toBeGreaterThan(layerGain(onMix, "off"));
      expect(layerGain(offMix, "off"), a).toBeGreaterThan(layerGain(offMix, "on"));
      // сброс тише полного газа
      const sum = (m: { gain: number }[]) => m.reduce((s, x) => s + x.gain ** 2, 0);
      expect(sum(offMix)).toBeLessThan(sum(onMix));
    }
  });

  it("idle uses the idle loop regardless of throttle, louder with rpm under load", () => {
    const loops = ENGINE_SAMPLE_SETS.i6;
    const idleI = loops.findIndex((l) => l.layer === "idle");
    const m = mixVoices(loops, { rpm: 800, load: 0, idle: 800, redline: 7000 });
    expect(m[idleI].gain).toBeGreaterThan(0.3);
    const lo = mixVoices(loops, { rpm: 2000, load: 1, idle: 800, redline: 7000 }).reduce((s, x) => s + x.gain ** 2, 0);
    const hi = mixVoices(loops, { rpm: 6500, load: 1, idle: 800, redline: 7000 }).reduce((s, x) => s + x.gain ** 2, 0);
    expect(hi).toBeGreaterThan(lo);
  });

  it("weights are finite for silly inputs", () => {
    for (const a of ARCH) for (const rpm of [0, -5, 50, 1e5]) for (const load of [-1, 0.5, 3]) {
      for (const v of mixVoices(ENGINE_SAMPLE_SETS[a], { rpm, load, idle: 900, redline: 7000 })) {
        expect(Number.isFinite(v.gain) && Number.isFinite(v.rate)).toBe(true);
      }
    }
  });
});
