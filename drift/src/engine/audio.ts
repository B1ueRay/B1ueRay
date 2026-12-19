import type { Exhaust } from "../data/parts";

/** Синтезированный звук: мотор, резина, турбина, хлопки, дождь. Никаких внешних файлов. */
export class GameAudio {
  ctx: AudioContext | null = null;
  private master!: GainNode;
  private engGain!: GainNode;
  private osc1!: OscillatorNode;
  private osc2!: OscillatorNode;
  private sub!: OscillatorNode;
  private shaper!: WaveShaperNode;
  private filter!: BiquadFilterNode;
  private tireGain!: GainNode;
  private tireFilter!: BiquadFilterNode;
  private turboOsc!: OscillatorNode;
  private turboGain!: GainNode;
  private rainGain!: GainNode;
  private windGain!: GainNode;
  private windFilter!: BiquadFilterNode;
  private noise!: AudioBuffer;
  private exhaust: Exhaust = "stock";
  private cyl = 4;
  private rotary = false;
  private lastBoost = 0;
  volume = 0.7;
  engineVolume = 0.8;

  init(): void {
    if (this.ctx) {
      void this.ctx.resume();
      return;
    }
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.volume;
    const comp = ctx.createDynamicsCompressor();
    this.master.connect(comp).connect(ctx.destination);

    const len = ctx.sampleRate * 2;
    this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;

    this.engGain = ctx.createGain();
    this.engGain.gain.value = 0;
    this.filter = ctx.createBiquadFilter();
    this.filter.type = "lowpass";
    this.filter.Q.value = 2;
    this.shaper = ctx.createWaveShaper();
    this.setDistortion(4);
    this.osc1 = ctx.createOscillator();
    this.osc1.type = "sawtooth";
    this.osc2 = ctx.createOscillator();
    this.osc2.type = "square";
    this.sub = ctx.createOscillator();
    this.sub.type = "sine";
    const g1 = ctx.createGain();
    g1.gain.value = 0.5;
    const g2 = ctx.createGain();
    g2.gain.value = 0.18;
    const g3 = ctx.createGain();
    g3.gain.value = 0.6;
    this.osc1.connect(g1).connect(this.shaper);
    this.osc2.connect(g2).connect(this.shaper);
    this.sub.connect(g3).connect(this.filter);
    this.shaper.connect(this.filter).connect(this.engGain).connect(this.master);
    this.osc1.start();
    this.osc2.start();
    this.sub.start();

    const tireSrc = this.loopNoise();
    this.tireFilter = ctx.createBiquadFilter();
    this.tireFilter.type = "bandpass";
    this.tireFilter.frequency.value = 1200;
    this.tireFilter.Q.value = 4;
    this.tireGain = ctx.createGain();
    this.tireGain.gain.value = 0;
    tireSrc.connect(this.tireFilter).connect(this.tireGain).connect(this.master);

    this.turboOsc = ctx.createOscillator();
    this.turboOsc.type = "sine";
    this.turboGain = ctx.createGain();
    this.turboGain.gain.value = 0;
    this.turboOsc.connect(this.turboGain).connect(this.master);
    this.turboOsc.start();

    const rainSrc = this.loopNoise();
    const rf = ctx.createBiquadFilter();
    rf.type = "highpass";
    rf.frequency.value = 900;
    this.rainGain = ctx.createGain();
    this.rainGain.gain.value = 0;
    rainSrc.connect(rf).connect(this.rainGain).connect(this.master);

    const windSrc = this.loopNoise();
    this.windFilter = ctx.createBiquadFilter();
    this.windFilter.type = "lowpass";
    this.windFilter.frequency.value = 400;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0;
    windSrc.connect(this.windFilter).connect(this.windGain).connect(this.master);
  }

  private loopNoise(): AudioBufferSourceNode {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    src.start(0, Math.random());
    return src;
  }

  private setDistortion(k: number): void {
    const n = 1024;
    const curve = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const x = (i * 2) / n - 1;
      curve[i] = ((1 + k) * x) / (1 + k * Math.abs(x));
    }
    this.shaper.curve = curve;
  }

  setCar(cylinders: number, rotary: boolean, exhaust: Exhaust): void {
    this.cyl = cylinders;
    this.rotary = rotary;
    this.exhaust = exhaust;
    if (!this.ctx) return;
    this.setDistortion({ stock: 2, sport: 5, straight: 10, popcorn: 12 }[exhaust]);
    this.osc2.type = rotary ? "sawtooth" : "square";
  }

  setVolumes(master: number, engine: number): void {
    this.volume = master;
    this.engineVolume = engine;
    if (this.ctx) this.master.gain.setTargetAtTime(master, this.ctx.currentTime, 0.05);
  }

  update(o: { rpm: number; throttle: number; slip: number; boost: number; speed: number; rain: boolean; active: boolean }): void {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const fire = this.rotary ? (o.rpm / 60) * 2 * (this.cyl / 2) : (o.rpm / 60) * (this.cyl / 2);
    const f = Math.max(20, fire);
    this.osc1.frequency.setTargetAtTime(f, t, 0.015);
    this.osc2.frequency.setTargetAtTime(f * (this.rotary ? 1.5 : 0.5), t, 0.015);
    this.sub.frequency.setTargetAtTime(f / 2, t, 0.015);
    const ex = { stock: 700, sport: 1300, straight: 2400, popcorn: 2600 }[this.exhaust];
    this.filter.frequency.setTargetAtTime(ex * (0.5 + o.throttle * 0.8) + o.rpm * 0.12, t, 0.03);
    const loud = { stock: 0.12, sport: 0.17, straight: 0.24, popcorn: 0.25 }[this.exhaust];
    this.engGain.gain.setTargetAtTime(o.active ? loud * (0.45 + o.throttle * 0.55) * this.engineVolume : 0, t, 0.04);
    this.tireGain.gain.setTargetAtTime(o.active ? Math.min(0.35, o.slip * 0.4) : 0, t, 0.05);
    this.tireFilter.frequency.setTargetAtTime(900 + o.speed * 12, t, 0.05);
    this.turboOsc.frequency.setTargetAtTime(1800 + o.boost * 4200, t, 0.05);
    this.turboGain.gain.setTargetAtTime(o.active ? o.boost * 0.025 : 0, t, 0.05);
    if (this.lastBoost > 0.55 && o.throttle < 0.1 && o.active) this.blowOff();
    this.lastBoost = o.throttle < 0.1 ? 0 : o.boost;
    this.rainGain.gain.setTargetAtTime(o.rain && o.active ? 0.06 : 0, t, 0.3);
    this.windGain.gain.setTargetAtTime(o.active ? Math.min(0.12, o.speed * 0.0025) : 0, t, 0.2);
    this.windFilter.frequency.setTargetAtTime(300 + o.speed * 15, t, 0.2);
  }

  private burst(dur: number, freq: number, type: BiquadFilterType, gain: number): void {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    const g = ctx.createGain();
    const t = ctx.currentTime;
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(f).connect(g).connect(this.master);
    src.start(t, Math.random());
    src.stop(t + dur + 0.05);
  }

  pop(): void {
    if (!this.ctx) return;
    this.burst(0.09, 600 + Math.random() * 500, "lowpass", 0.6);
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    o.frequency.value = 70;
    const g = ctx.createGain();
    const t = ctx.currentTime;
    g.gain.setValueAtTime(0.5, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + 0.15);
  }

  blowOff(): void {
    if (!this.ctx) return;
    this.burst(0.35, 3500, "bandpass", 0.12);
  }

  impact(strength: number): void {
    if (!this.ctx) return;
    this.burst(0.25, 300, "lowpass", Math.min(1, strength / 12));
  }

  click(): void {
    if (!this.ctx) return;
    this.burst(0.03, 4000, "highpass", 0.08);
  }

  silence(): void {
    if (!this.ctx) return;
    this.update({ rpm: 800, throttle: 0, slip: 0, boost: 0, speed: 0, rain: false, active: false });
  }
}
