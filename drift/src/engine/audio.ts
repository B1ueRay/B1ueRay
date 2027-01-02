import type { Exhaust } from "../data/parts";
import { MusicPlayer, type Genre } from "./music";
import {
  WORKLET_NAME, cycleFrequency, firingPattern, harmonicSpectrum, loadEngineWorklet, workletConfig,
  type ExhaustVoice, type FiringPattern,
} from "./audioWorkletEngine";
import type { SampleArchetype, SampleVoice } from "./engineSamples";

export type Perspective = "chase" | "cockpit";
export type SurfaceSound = "asphalt" | "concrete" | "dirt" | "grass" | "wet" | "snow";
export type { Genre } from "./music";

/** Кадр звука от сессии. Новые поля опциональны — старые вызовы компилируются как раньше. */
export interface AudioFrame {
  rpm: number;
  throttle: number;
  /** Общий «визг» 0..1 (старое поле; используется, если нет slipAngle/wheelspin). */
  slip: number;
  boost: number;
  /** м/с */
  speed: number;
  rain: boolean;
  active: boolean;
  /** Текущая передача (-1 R, 0 N, 1..n): смена — звук переключения. */
  gear?: number;
  /** Отсечка: «брап-брап» у красной зоны. */
  limiter?: boolean;
  surface?: SurfaceSound;
  /** Скольжение под углом (визг резины) 0..1. */
  slipAngle?: number;
  /** Пробуксовка (шорох/рёв дыма) 0..1. */
  wheelspin?: number;
}

/** Описание мотора для звука (всё опционально). */
export interface CarSound {
  /** Строка CarSpec.engine — по ней определяется компоновка (I6, V8, B4, ротор). */
  engine?: string;
  redline?: number;
  idle?: number;
  turbo?: boolean;
}

export interface ExhaustProfile extends ExhaustVoice {
  /** Громкость выхлопа (линейно). */
  loud: number;
  /** Срез глушителя, Гц. */
  muffler: number;
  mufQ: number;
  /** Гул (дрон) резонатора: частота и подъём, дБ. */
  droneF: number;
  droneDb: number;
  /** Слышимость впуска относительно выхлопа. */
  intake: number;
  /** Сброс давления: клапан («пшшш») или помпаж без клапана («ту-ту-ту»). */
  bov: "valve" | "flutter";
}

export const EXHAUST_PROFILES: Record<Exhaust, ExhaustProfile> = {
  stock: { loud: 0.62, combMs: 7.4, combG: 0.4, damp: 0.3, drive: 1.4, rasp: 0.08, pops: 0, muffler: 760, mufQ: 0.8, droneF: 140, droneDb: 2, intake: 0.9, bov: "valve" },
  sport: { loud: 0.72, combMs: 5.6, combG: 0.55, damp: 0.48, drive: 2.4, rasp: 0.24, pops: 0.12, muffler: 1500, mufQ: 1.1, droneF: 118, droneDb: 7, intake: 1.0, bov: "valve" },
  straight: { loud: 0.9, combMs: 3.9, combG: 0.68, damp: 0.72, drive: 4.8, rasp: 0.6, pops: 0.35, muffler: 5200, mufQ: 0.6, droneF: 135, droneDb: 3, intake: 0.85, bov: "flutter" },
  popcorn: { loud: 0.85, combMs: 4.4, combG: 0.64, damp: 0.62, drive: 3.8, rasp: 0.42, pops: 1, muffler: 3600, mufQ: 0.8, droneF: 125, droneDb: 4, intake: 0.9, bov: "flutter" },
};

const PERSP: Record<Perspective, { ex: number; body: number; intake: number; tire: number; wind: number }> = {
  chase: { ex: 1, body: 16000, intake: 0.14, tire: 1, wind: 1 },
  cockpit: { ex: 0.55, body: 1300, intake: 1.3, tire: 0.6, wind: 0.55 },
};

const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);

/**
 * Звук машины. Мотор — записи настоящих моторов (engineSamples.ts — ленивый чанк вместе с MP3), пока они
 * грузятся или если не загрузились — синтез из импульсов сгорания. Выхлоп, КПП, турбина, резина, удары, радио.
 */
export class GameAudio {
  ctx: BaseAudioContext | null = null;
  /** Резолвится, когда мотор готов (ворклет загружен или выбран фоллбэк). */
  ready: Promise<void> = Promise.resolve();
  /** Чем синтезируется мотор, когда записи не играют. */
  backend: "none" | "fallback" | "worklet" = "none";
  /** Что сейчас слышно: записи мотора или синтез. */
  engineVoice: "synth" | "samples" = "synth";
  /** Набор записей текущей машины (null — нет подходящих, играет синтез). */
  sampleSet: SampleArchetype | null = null;
  /** Ошибка загрузки записей (тогда играет синтез). */
  sampleError: string | null = null;
  /** Резолвится, когда выбор записей для текущей машины завершён. */
  samplesReady: Promise<void> = Promise.resolve();
  /** false — всегда синтез (настройка/тесты). */
  samplesEnabled = true;
  sampleBaseUrl = "./audio/engines/";
  readonly music = new MusicPlayer();
  volume = 0.7;
  engineVolume = 0.8;
  musicVolume = 0.55;
  perspective: Perspective = "chase";

  private master!: GainNode;
  private sfx!: GainNode;
  private musicIn!: GainNode;
  private engineBus!: GainNode;
  private exRaw!: GainNode;
  private muffler!: BiquadFilterNode;
  private drone!: BiquadFilterNode;
  private body!: BiquadFilterNode;
  private exLevel!: GainNode;
  private inRaw!: GainNode;
  private inBP!: BiquadFilterNode;
  private inLevel!: GainNode;
  private fx!: GainNode;
  private noise!: AudioBuffer;
  private grains!: AudioBuffer;
  // резина
  private tireBus!: GainNode;
  private sq1!: BiquadFilterNode;
  private sq2!: BiquadFilterNode;
  private sqGain!: GainNode;
  private scrubF!: BiquadFilterNode;
  private scrubGain!: GainNode;
  private hissGain!: GainNode;
  private rollGain!: GainNode;
  private crunch!: AudioBufferSourceNode;
  private crunchF!: BiquadFilterNode;
  private crunchGain!: GainNode;
  // турбина и окружение
  private turboOsc!: OscillatorNode;
  private turboOsc2!: OscillatorNode;
  private turboGain!: GainNode;
  private turboAirF!: BiquadFilterNode;
  private turboAir!: GainNode;
  private rainGain!: GainNode;
  private windGain!: GainNode;
  private windFilter!: BiquadFilterNode;
  // мотор: ворклет
  private node: AudioWorkletNode | null = null;
  private pRpm: AudioParam | null = null;
  private pThr: AudioParam | null = null;
  private pCut: AudioParam | null = null;
  private pLim: AudioParam | null = null;
  private pBoost: AudioParam | null = null;
  // мотор: фоллбэк на осцилляторах
  private fbOsc: OscillatorNode | null = null;
  private fbOscGain!: GainNode;
  private fbNoise: AudioBufferSourceNode | null = null;
  private fbNoiseGain!: GainNode;
  private fbShaper!: WaveShaperNode;
  private fbDelay!: DelayNode;
  private fbDamp!: BiquadFilterNode;
  private fbFb!: GainNode;
  private fbOut!: GainNode;
  private fbIn!: GainNode;
  private fbInNoise: AudioBufferSourceNode | null = null;
  private fbLfo: OscillatorNode | null = null;
  private fbLimDepth!: GainNode;
  private fbCut!: GainNode;

  private exhaust: Exhaust = "stock";
  private prof: ExhaustProfile = EXHAUST_PROFILES.stock;
  private cyl = 4;
  private rotary = false;
  private car: CarSound = {};
  private pattern: FiringPattern = firingPattern(4, false);
  private redline = 7000;
  private idle = 900;
  private lastBoost = 0;
  private boostNow = 0;
  private lastGear: number | null = null;
  private lastT = 0;
  private shiftUntil = 0;
  private dipUntil = 0;
  private dipFactor = 1;
  private lastShift = -1;
  private liftT = 9;
  private popAcc = 0;
  private limiterOn = false;
  private noiseOfs = 1;
  private sv: SampleVoice | null = null;
  private smp = false;
  private sampleReq = 0;
  private sampleKey = "";
  private turboShaft = 0;

  /** Создать/разбудить контекст. Вызывать из жеста пользователя. ctx — для офлайн-рендера в тестах. */
  init(ctx?: BaseAudioContext): void {
    if (this.ctx) {
      const c = this.ctx as AudioContext;
      if (typeof c.resume === "function" && c.state === "suspended") void c.resume();
      return;
    }
    let c = ctx ?? null;
    if (!c) {
      const Ctx = typeof window !== "undefined" ? (window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext) : undefined;
      if (!Ctx) return;
      c = new Ctx({ latencyHint: "interactive" });
    }
    this.ctx = c;
    this.build(c);
    this.buildFallback(c);
    this.applyCar();
    this.ready = loadEngineWorklet(c)
      .then(() => this.attachWorklet())
      .catch(() => {
        /* песочница без ворклетов — остаётся фоллбэк */
      });
    this.music.setVolume(this.musicVolume);
    this.music.attach(c, this.musicIn);
  }

  private build(ctx: BaseAudioContext): void {
    // финальная цепочка: мягкий компрессор + мягкий клиппер — никаких перегрузов на выходе
    const clip = ctx.createWaveShaper();
    clip.curve = SOFT_CLIP;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -8;
    comp.knee.value = 6;
    comp.ratio.value = 3;
    comp.attack.value = 0.004;
    comp.release.value = 0.15;
    this.master = ctx.createGain();
    this.master.gain.value = this.volume;
    this.master.connect(comp).connect(clip).connect(ctx.destination);
    this.sfx = ctx.createGain();
    this.sfx.connect(this.master);
    this.musicIn = ctx.createGain();
    this.musicIn.gain.value = 1.4;
    this.musicIn.connect(this.master);
    this.fx = ctx.createGain();
    this.fx.connect(this.sfx);

    const sr = ctx.sampleRate;
    const len = sr * 2;
    this.noise = ctx.createBuffer(1, len, sr);
    const d = this.noise.getChannelData(0);
    let seed = 1234567;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296);
    for (let i = 0; i < len; i++) d[i] = rnd() * 2 - 1;
    // «зёрна» для снега/гравия: редкие короткие хрусты
    this.grains = ctx.createBuffer(1, sr, sr);
    const gd = this.grains.getChannelData(0);
    for (let k = 0; k < 260; k++) {
      const p = Math.floor(rnd() * (sr - 400));
      const a = 0.3 + rnd() * 0.7;
      const dec = 20 + rnd() * 120;
      for (let j = 0; j < 400; j++) gd[p + j] += a * Math.exp(-j / dec) * (rnd() * 2 - 1);
    }

    // --- мотор: общий тракт выхлопа и впуска ---
    this.engineBus = ctx.createGain();
    this.engineBus.gain.value = 0;
    const hp = ctx.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.value = 30;
    const shelf = ctx.createBiquadFilter();
    shelf.type = "lowshelf";
    shelf.frequency.value = 90;
    shelf.gain.value = -4;
    this.engineBus.connect(hp).connect(shelf).connect(this.sfx);
    this.exRaw = ctx.createGain();
    this.muffler = ctx.createBiquadFilter();
    this.muffler.type = "lowpass";
    this.drone = ctx.createBiquadFilter();
    this.drone.type = "peaking";
    this.drone.Q.value = 2.2;
    this.body = ctx.createBiquadFilter();
    this.body.type = "lowpass";
    this.body.frequency.value = PERSP.chase.body;
    this.body.Q.value = 0.5;
    this.exLevel = ctx.createGain();
    this.exLevel.gain.value = 0.4;
    this.exRaw.connect(this.muffler).connect(this.drone).connect(this.body).connect(this.exLevel).connect(this.engineBus);
    this.inRaw = ctx.createGain();
    this.inBP = ctx.createBiquadFilter();
    this.inBP.type = "bandpass";
    this.inBP.frequency.value = 900;
    this.inBP.Q.value = 0.6;
    this.inLevel = ctx.createGain();
    this.inLevel.gain.value = 0.2;
    this.inRaw.connect(this.inBP).connect(this.inLevel).connect(this.engineBus);

    // --- резина ---
    this.tireBus = ctx.createGain();
    this.tireBus.connect(this.sfx);
    const sqSrc = this.loopNoise(this.noise);
    this.sq1 = ctx.createBiquadFilter();
    this.sq1.type = "bandpass";
    this.sq1.frequency.value = 1100;
    this.sq1.Q.value = 16;
    this.sq2 = ctx.createBiquadFilter();
    this.sq2.type = "bandpass";
    this.sq2.frequency.value = 2300;
    this.sq2.Q.value = 12;
    const sq2g = ctx.createGain();
    sq2g.gain.value = 0.45;
    this.sqGain = ctx.createGain();
    this.sqGain.gain.value = 0;
    sqSrc.connect(this.sq1).connect(this.sqGain);
    sqSrc.connect(this.sq2).connect(sq2g).connect(this.sqGain);
    this.sqGain.connect(this.tireBus);
    const scSrc = this.loopNoise(this.noise);
    this.scrubF = ctx.createBiquadFilter();
    this.scrubF.type = "lowpass";
    this.scrubF.frequency.value = 900;
    this.scrubGain = ctx.createGain();
    this.scrubGain.gain.value = 0;
    scSrc.connect(this.scrubF).connect(this.scrubGain).connect(this.tireBus);
    const hf = ctx.createBiquadFilter();
    hf.type = "bandpass";
    hf.frequency.value = 3800;
    hf.Q.value = 0.6;
    this.hissGain = ctx.createGain();
    this.hissGain.gain.value = 0;
    scSrc.connect(hf).connect(this.hissGain).connect(this.tireBus);
    const rf0 = ctx.createBiquadFilter();
    rf0.type = "lowpass";
    rf0.frequency.value = 220;
    this.rollGain = ctx.createGain();
    this.rollGain.gain.value = 0;
    scSrc.connect(rf0).connect(this.rollGain).connect(this.tireBus);
    this.crunch = this.loopNoise(this.grains);
    this.crunchF = ctx.createBiquadFilter();
    this.crunchF.type = "bandpass";
    this.crunchF.Q.value = 0.8;
    this.crunchF.frequency.value = 2400;
    this.crunchGain = ctx.createGain();
    this.crunchGain.gain.value = 0;
    this.crunch.connect(this.crunchF).connect(this.crunchGain).connect(this.tireBus);

    // --- турбина ---
    this.turboOsc = ctx.createOscillator();
    this.turboOsc.type = "sine";
    this.turboOsc2 = ctx.createOscillator();
    this.turboOsc2.type = "triangle";
    this.turboGain = ctx.createGain();
    this.turboGain.gain.value = 0;
    const t2g = ctx.createGain();
    t2g.gain.value = 0.3;
    this.turboOsc.connect(this.turboGain);
    this.turboOsc2.connect(t2g).connect(this.turboGain);
    this.turboGain.connect(this.engineBus);
    this.turboOsc.start();
    this.turboOsc2.start();
    const taSrc = this.loopNoise(this.noise);
    this.turboAirF = ctx.createBiquadFilter();
    this.turboAirF.type = "bandpass";
    this.turboAirF.Q.value = 2;
    this.turboAir = ctx.createGain();
    this.turboAir.gain.value = 0;
    taSrc.connect(this.turboAirF).connect(this.turboAir).connect(this.engineBus);

    // --- дождь и ветер ---
    const rainSrc = this.loopNoise(this.noise);
    const rf = ctx.createBiquadFilter();
    rf.type = "highpass";
    rf.frequency.value = 900;
    this.rainGain = ctx.createGain();
    this.rainGain.gain.value = 0;
    rainSrc.connect(rf).connect(this.rainGain).connect(this.sfx);
    const windSrc = this.loopNoise(this.noise);
    this.windFilter = ctx.createBiquadFilter();
    this.windFilter.type = "lowpass";
    this.windFilter.frequency.value = 400;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0;
    windSrc.connect(this.windFilter).connect(this.windGain).connect(this.sfx);
  }

  /** Мотор без AudioWorklet: PeriodicWave из спектра порядка работы + шум + труба на DelayNode. */
  private buildFallback(ctx: BaseAudioContext): void {
    this.backend = "fallback";
    this.fbOscGain = ctx.createGain();
    this.fbOscGain.gain.value = 0.6;
    this.fbCut = ctx.createGain();
    this.fbNoiseGain = ctx.createGain();
    this.fbNoiseGain.gain.value = 0;
    this.fbShaper = ctx.createWaveShaper();
    const sum = ctx.createGain();
    this.fbDelay = ctx.createDelay(0.05);
    this.fbDamp = ctx.createBiquadFilter();
    this.fbDamp.type = "lowpass";
    this.fbFb = ctx.createGain();
    this.fbOut = ctx.createGain();
    this.fbOut.gain.value = 0.3;
    this.fbOsc = ctx.createOscillator();
    this.fbOsc.frequency.value = 30;
    this.fbOsc.connect(this.fbOscGain).connect(this.fbCut).connect(this.fbShaper);
    this.fbNoise = this.loopNoise(this.noise);
    this.fbNoise.connect(this.fbNoiseGain).connect(this.fbCut);
    this.fbShaper.connect(sum);
    sum.connect(this.fbDelay).connect(this.fbDamp).connect(this.fbFb).connect(sum);
    sum.connect(this.fbOut).connect(this.exRaw);
    // отсечка: квадратный LFO модулирует усиление
    this.fbLfo = ctx.createOscillator();
    this.fbLfo.type = "square";
    this.fbLfo.frequency.value = 17;
    this.fbLimDepth = ctx.createGain();
    this.fbLimDepth.gain.value = 0;
    this.fbLfo.connect(this.fbLimDepth).connect(this.fbCut.gain);
    this.fbIn = ctx.createGain();
    this.fbIn.gain.value = 0;
    this.fbInNoise = this.loopNoise(this.noise);
    this.fbInNoise.connect(this.fbIn).connect(this.inRaw);
    const oscToIn = ctx.createGain();
    oscToIn.gain.value = 0.2;
    this.fbOscGain.connect(oscToIn).connect(this.inRaw);
    this.fbOsc.start();
    this.fbLfo.start();
  }

  private attachWorklet(): void {
    const ctx = this.ctx!;
    const node = new AudioWorkletNode(ctx, WORKLET_NAME, { numberOfInputs: 0, numberOfOutputs: 2, outputChannelCount: [1, 1] });
    this.node = node;
    this.pRpm = node.parameters.get("rpm") ?? null;
    this.pThr = node.parameters.get("throttle") ?? null;
    this.pCut = node.parameters.get("cut") ?? null;
    this.pLim = node.parameters.get("limiter") ?? null;
    this.pBoost = node.parameters.get("boost") ?? null;
    node.connect(this.exRaw, 0);
    node.connect(this.inRaw, 1);
    this.backend = "worklet";
    this.applyCar();
    if (this.smp) node.port.postMessage({ type: "sleep", on: true });
    // гасим фоллбэк
    this.fbOut.disconnect();
    this.fbIn.disconnect();
    for (const s of [this.fbOsc, this.fbNoise, this.fbInNoise, this.fbLfo]) {
      try {
        s?.stop();
      } catch {
        /* уже остановлен */
      }
    }
    this.fbOsc = this.fbNoise = this.fbInNoise = this.fbLfo = null;
  }

  private loopNoise(buf: AudioBuffer): AudioBufferSourceNode {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    this.noiseOfs = (this.noiseOfs * 7 + 3) % 97;
    src.start(0, (buf.duration * (this.noiseOfs + 1)) / 98);
    return src;
  }

  setCar(cylinders: number, rotary: boolean, exhaust: Exhaust, car: CarSound = {}): void {
    this.cyl = cylinders;
    this.rotary = rotary;
    this.exhaust = exhaust;
    this.car = car;
    this.applyCar();
  }

  private applyCar(): void {
    this.prof = EXHAUST_PROFILES[this.exhaust] ?? EXHAUST_PROFILES.stock;
    this.pattern = firingPattern(this.cyl, this.rotary, this.car.engine ?? "");
    this.redline = this.car.redline ?? (this.rotary ? 9000 : 7200);
    this.idle = this.car.idle ?? 900;
    this.lastGear = null;
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    const p = this.prof;
    this.muffler.frequency.setValueAtTime(p.muffler, t);
    this.muffler.Q.value = p.mufQ;
    this.drone.frequency.setValueAtTime(p.droneF, t);
    this.drone.gain.setValueAtTime(p.droneDb, t);
    this.inBP.frequency.setValueAtTime(this.rotary ? 1300 : 800, t);
    if (this.node) {
      this.node.port.postMessage(workletConfig(this.pattern, p, this.redline, this.idle));
    }
    if (this.fbOsc) {
      const { real, imag } = harmonicSpectrum(this.pattern, 80);
      this.fbOsc.setPeriodicWave(ctx.createPeriodicWave(real, imag));
      this.fbShaper.curve = drive(p.drive);
      this.fbDelay.delayTime.setValueAtTime(Math.max(128 / ctx.sampleRate, p.combMs / 1000), t);
      this.fbDamp.frequency.setValueAtTime(800 + p.damp * 5000, t);
      this.fbFb.gain.setValueAtTime(-p.combG, t);
    }
    this.sv?.setTone(this.exhaust);
    this.selectSamples();
  }

  /** Подобрать и лениво загрузить записи под мотор; до загрузки и при ошибке играет синтез. */
  private selectSamples(): void {
    const ctx = this.ctx!;
    const key = this.samplesEnabled && typeof fetch === "function" ? `${this.cyl}|${this.rotary}|${this.car.engine}|${this.sampleBaseUrl}` : "";
    if (key === this.sampleKey) return;
    this.sampleKey = key;
    const req = ++this.sampleReq;
    const mine = () => req === this.sampleReq && this.ctx === ctx;
    this.samplesReady = (key ? import("./engineSamples") : Promise.resolve(null))
      .then(async (m) => {
        const arch = m ? m.sampleArchetype(this.cyl, this.rotary, this.car.engine) : null;
        if (!mine()) return;
        this.sampleSet = arch;
        if (m && !this.sv) {
          this.sv = new m.SampleVoice(ctx, this.drone, this.tireBus);
          this.sv.setTone(this.exhaust);
          this.sv.loadTyres(this.sampleBaseUrl + "tyres.mp3");
        }
        const on = !!this.sv && (await this.sv.setSet(arch, `${this.sampleBaseUrl}${arch}.mp3`, this.idle, this.redline, mine));
        if (mine()) {
          this.sampleError = null;
          this.useSamples(on);
        }
      })
      .catch((e: unknown) => {
        if (!mine()) return;
        this.sampleError = String((e as Error)?.message ?? e);
        this.useSamples(false);
      });
  }

  /** Записи ↔ синтез: выхлоп синтеза глушится, ворклет засыпает (CPU телефона), впуск остаётся тихой подложкой. */
  private useSamples(on: boolean): void {
    this.smp = on;
    this.engineVoice = on ? "samples" : "synth";
    this.exRaw.gain.setTargetAtTime(on ? 0 : 1, this.ctx!.currentTime, 0.06);
    this.node?.port.postMessage({ type: "sleep", on });
  }

  setVolumes(master: number, engine: number, music?: number): void {
    this.volume = master;
    this.engineVolume = engine;
    if (music !== undefined) this.setMusicVolume(music);
    if (this.ctx) this.master.gain.setTargetAtTime(master, this.ctx.currentTime, 0.05);
  }

  setMusicVolume(v: number): void {
    this.musicVolume = v;
    this.music.setVolume(v);
  }

  /** Камера: в кокпите больше впуска и механики, снаружи — выхлопа. */
  setPerspective(p: Perspective): void {
    if (p === this.perspective) return;
    this.perspective = p;
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.body.frequency.setTargetAtTime(PERSP[p].body, t, 0.08);
  }

  /** Включить радио. До init() только запоминает жанр — стартует после жеста пользователя. */
  playMusic(genre?: Genre): void {
    this.music.play(genre);
  }

  update(o: AudioFrame): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    const dt = Math.min(0.1, Math.max(0, t - this.lastT));
    this.lastT = t;
    const p = this.prof;
    const per = PERSP[this.perspective];
    const thr = clamp01(o.throttle);
    const rn = clamp01(o.rpm / this.redline);
    this.boostNow = o.boost;

    // --- КПП ---
    if (o.gear !== undefined && o.active) {
      if (this.lastGear !== null && o.gear !== this.lastGear) {
        if (o.gear > 0 && this.lastGear > 0) this.shift(o.gear > this.lastGear);
        else this.clunk(false, 0.6);
      }
      this.lastGear = o.gear;
    }
    const lim = !!o.limiter && o.active;
    if (lim !== this.limiterOn) {
      this.limiterOn = lim;
      this.pLim?.setValueAtTime(lim ? 1 : 0, t);
      if (this.fbLimDepth) this.fbLimDepth.gain.setTargetAtTime(lim ? 0.45 : 0, t, 0.005);
      this.sv?.limiter(lim);
    }

    // --- мотор ---
    const rpm = Math.max(300, o.rpm * (t < this.dipUntil ? this.dipFactor : 1));
    const rpmTc = t < this.shiftUntil ? 0.06 : 0.022;
    if (this.pRpm) {
      this.pRpm.setTargetAtTime(rpm, t, rpmTc);
      this.pThr!.setTargetAtTime(thr, t, 0.03);
      this.pBoost!.setTargetAtTime(Math.max(0, o.boost), t, 0.05);
    }
    if (this.smp) {
      this.sv!.update(rpm, thr, o.active, this.idle, this.redline, dt, rpmTc);
      this.fallbackPops(o, dt, rn);
    }
    if (this.fbOsc) {
      this.fbOsc.frequency.setTargetAtTime(cycleFrequency(this.pattern, rpm), t, rpmTc);
      this.fbOscGain.gain.setTargetAtTime(0.35 + 0.65 * thr, t, 0.03);
      this.fbNoiseGain.gain.setTargetAtTime((p.rasp + 0.05) * (0.2 + thr) * 0.25, t, 0.03);
      this.fbIn.gain.setTargetAtTime(thr * (0.1 + rn * rn) * 0.6, t, 0.03);
      this.fallbackPops(o, dt, rn);
    }
    if (thr > 0.25) this.liftT = 0;
    else this.liftT += dt;
    this.muffler.frequency.setTargetAtTime(p.muffler * (0.75 + 0.5 * thr) + o.rpm * 0.04, t, 0.05);
    this.engineBus.gain.setTargetAtTime(o.active ? this.engineVolume : 0, t, o.active ? 0.05 : 0.12);
    // выхлоп громче под нагрузкой, но на холостых никогда не молчит
    this.exLevel.gain.setTargetAtTime(p.loud * per.ex * (0.8 + 0.2 * thr) * (0.9 + 0.2 * rn), t, 0.04);
    this.inLevel.gain.setTargetAtTime(p.intake * per.intake * (0.35 + 0.65 * thr) * (0.6 + 0.8 * rn) * (this.smp ? 0.3 : 1), t, 0.04);
    this.inBP.frequency.setTargetAtTime((this.rotary ? 1100 : 650) + 1400 * rn, t, 0.05);

    // --- турбина: вал с инерцией — свист раскручивается за наддувом и медленно выбегает после сброса ---
    const b = Math.max(0, o.boost);
    const shT = Math.min(1.5, 0.75 * b + (b > 0.02 ? 0.25 * rn : 0));
    this.turboShaft += (shT - this.turboShaft) * (1 - Math.exp(-dt / (shT > this.turboShaft ? 0.35 : 1.1)));
    const sh = this.turboShaft;
    this.turboOsc.frequency.setTargetAtTime(1900 + sh * 6200 + o.rpm * 0.12, t, 0.08);
    this.turboOsc2.frequency.setTargetAtTime(950 + sh * 3100 + o.rpm * 0.06, t, 0.08);
    this.turboGain.gain.setTargetAtTime(o.active ? 0.018 * Math.pow(sh, 1.6) * (0.3 + 0.7 * thr) : 0, t, 0.06);
    this.turboAirF.frequency.setTargetAtTime(1200 + b * 2500, t, 0.08);
    this.turboAir.gain.setTargetAtTime(o.active ? 0.05 * b * thr : 0, t, 0.06);
    if (this.lastBoost > 0.55 && thr < 0.1 && o.active && t > this.shiftUntil) this.turboRelease(this.lastBoost);
    this.lastBoost = thr < 0.1 ? 0 : b;

    // --- резина ---
    this.tires(o, t, per.tire);

    // --- окружение ---
    this.rainGain.gain.setTargetAtTime(o.rain && o.active ? 0.06 : 0, t, 0.3);
    this.windGain.gain.setTargetAtTime(o.active ? Math.min(0.12, o.speed * 0.0025) * per.wind : 0, t, 0.2);
    this.windFilter.frequency.setTargetAtTime(300 + o.speed * 15, t, 0.2);

    // --- радио под мотором ---
    const tireLoud = clamp01(Math.max(o.slipAngle ?? o.slip, o.wheelspin ?? 0));
    this.music.duck(o.active ? clamp01(0.25 + 0.55 * thr * (0.4 + rn) + 0.35 * tireLoud) : 0);
  }

  private tires(o: AudioFrame, t: number, k: number): void {
    const surf: SurfaceSound = o.surface ?? (o.rain ? "wet" : "asphalt");
    const sa = clamp01(o.slipAngle ?? o.slip);
    const spin = clamp01(o.wheelspin ?? o.slip * 0.6);
    const on = o.active ? k : 0;
    const v = Math.min(1, o.speed / 40);
    const hard = surf === "asphalt" || surf === "concrete";
    const loose = surf === "dirt" || surf === "grass" || surf === "snow";
    // визг — тональный, от угла скольжения; на мокром почти нет, на рыхлом — нет
    const sqK = hard ? 1 : surf === "wet" ? 0.22 : 0.05;
    const sq = sa * sa * (3 - 2 * sa);
    const wob = 1 + 0.035 * Math.sin(t * 2 * Math.PI * 5.3) + 0.02 * Math.sin(t * 2 * Math.PI * 1.7);
    const f = (880 + 420 * sa + o.speed * 3) * wob * (surf === "concrete" ? 1.12 : 1);
    this.sq1.frequency.setTargetAtTime(f, t, 0.04);
    this.sq2.frequency.setTargetAtTime(f * 2.07, t, 0.04);
    const sqL = on * sqK * sq * (0.5 + 0.5 * Math.min(1, o.speed / 8));
    // запись визга (если есть) — основа, синтетическая полоса остаётся тонкой «вибрацией» сверху;
    // пробуксовка без угла — тоже визг, но тише
    const rec = !!this.sv?.tyre;
    this.sqGain.gain.setTargetAtTime(sqL * (rec ? 0.18 : 0.5), t, 0.05);
    if (rec) this.sv!.tyres(Math.max(sqL, on * sqK * 0.35 * spin * spin), sa, o.speed, wob, f, surf === "concrete");
    // шорох/рёв пробуксовки — широкополосный
    this.scrubF.frequency.setTargetAtTime(500 + 900 * spin + o.speed * 6, t, 0.05);
    this.scrubGain.gain.setTargetAtTime(on * (hard ? 0.28 : surf === "wet" ? 0.12 : 0.08) * spin, t, 0.05);
    // мокро: шипение воды из-под колёс даже без скольжения
    this.hissGain.gain.setTargetAtTime(on * (surf === "wet" ? 0.05 * v + 0.08 * Math.max(sa, spin) : 0.01 * spin), t, 0.08);
    this.rollGain.gain.setTargetAtTime(on * 0.08 * v * (loose ? 1.4 : 1), t, 0.1);
    // снег/грунт: хруст зёрен, темп от скорости
    if (loose) {
      this.crunch.playbackRate.setTargetAtTime(0.6 + v * 1.4 + spin * 0.4, t, 0.1);
      this.crunchF.frequency.setTargetAtTime(surf === "snow" ? 1700 : surf === "dirt" ? 900 : 600, t, 0.1);
    }
    this.crunchGain.gain.setTargetAtTime(loose ? on * (0.15 * v + 0.45 * Math.max(sa, spin)) * Math.min(1, o.speed / 2) : 0, t, 0.08);
  }

  /** Переключение: отсечка, лязг КПП, сброс турбины, обороты падают к новой передаче. */
  shift(up: boolean): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    if (t - this.lastShift < 0.05) return;
    this.lastShift = t;
    const cut = up ? 0.085 : 0.05;
    this.pCut?.cancelScheduledValues(t);
    this.pCut?.setValueAtTime(1, t);
    this.pCut?.setValueAtTime(0, t + cut);
    if (this.fbCut) {
      this.fbCut.gain.cancelScheduledValues(t);
      this.fbCut.gain.setValueAtTime(0.25, t);
      this.fbCut.gain.setTargetAtTime(1, t + cut, 0.02);
    }
    this.sv?.shift(up, cut);
    this.dipFactor = up ? 0.93 : 1.04;
    this.dipUntil = t + cut;
    this.shiftUntil = t + 0.3;
    this.clunk(up, 1);
    if (up && this.boostNow > 0.3) this.turboRelease(this.boostNow);
    if (this.prof.pops > 0 && (!this.node || this.smp)) this.crackle(0.5 * this.prof.pops, t + 0.02);
  }

  /** Лязг КПП/сцепления: глухой удар + металлический щелчок кулачков. */
  private clunk(up: boolean, k: number): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(up ? 110 : 95, t);
    o.frequency.exponentialRampToValueAtTime(48, t + 0.07);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.22 * k, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
    o.connect(g).connect(this.engineBus);
    o.start(t);
    o.stop(t + 0.12);
    this.burst(0.025, 2500, "bandpass", 0.12 * k, t, 3, this.engineBus);
    this.burst(0.018, 3800, "bandpass", 0.06 * k, t + 0.035, 4, this.engineBus);
  }

  /** Сброс давления наддува: клапан («пшшш») или помпаж компрессора («ту-ту-ту»). */
  private turboRelease(boost: number): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    const b = Math.min(1.4, boost);
    if (this.prof.bov === "valve") {
      const src = ctx.createBufferSource();
      src.buffer = this.noise;
      const f = ctx.createBiquadFilter();
      f.type = "bandpass";
      f.Q.value = 0.9;
      f.frequency.setValueAtTime(4200, t);
      f.frequency.exponentialRampToValueAtTime(2200, t + 0.4);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.16 * b, t + 0.015);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.25 + 0.25 * b);
      src.connect(f).connect(g).connect(this.engineBus);
      src.start(t, 0.3);
      src.stop(t + 0.6);
      return;
    }
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = "bandpass";
    f.Q.value = 1.6;
    f.frequency.setValueAtTime(1500, t);
    f.frequency.exponentialRampToValueAtTime(900, t + 0.5);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    let tt = t;
    let rate = 24;
    let a = 0.2 * b;
    while (tt < t + 0.5) {
      const per = 1 / rate;
      g.gain.setValueAtTime(a, tt);
      g.gain.setValueAtTime(a * 0.12, tt + per * 0.45);
      tt += per;
      rate *= 0.94;
      a *= 0.86;
    }
    g.gain.setValueAtTime(0, tt);
    src.connect(f).connect(g).connect(this.engineBus);
    src.start(t, 0.7);
    src.stop(tt + 0.05);
  }

  /** Прострелы для фоллбэка: тот же закон, что в ворклете (сброс газа на высоких), без случайных таймингов. */
  private fallbackPops(o: AudioFrame, dt: number, rn: number): void {
    if (this.prof.pops <= 0 || !o.active) return;
    const hot = clamp01((rn - 0.42) / 0.3);
    const lift = o.throttle < 0.12 ? Math.exp(-this.liftT / 1.6) : 0;
    this.popAcc += dt * 22 * this.prof.pops * hot * lift;
    if (o.limiter) this.popAcc += dt * 8 * this.prof.pops;
    while (this.popAcc >= 1) {
      this.popAcc -= 1;
      this.crackle(0.35 + 0.5 * this.prof.pops, this.ctx!.currentTime + this.popAcc * 0.02);
    }
  }

  private crackle(a: number, t: number): void {
    // в глушитель напрямую: слышно и у синтеза, и у записей (exRaw у записей заглушён)
    this.burst(0.02, 1400, "lowpass", 0.5 * a, t, 0.7, this.muffler);
  }

  private burst(dur: number, freq: number, type: BiquadFilterType, gain: number, at?: number, q = 1, dest?: AudioNode): void {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = ctx.createGain();
    const t = at ?? ctx.currentTime;
    g.gain.setValueAtTime(Math.max(0.0002, gain), t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(dest ?? this.fx);
    src.start(t, (t * 3.7) % 1.5);
    src.stop(t + dur + 0.05);
  }

  /** Хлопок из выхлопа (вспышка пламени из физики). */
  pop(): void {
    if (!this.ctx) return;
    if (this.node && !this.smp) {
      this.node.port.postMessage({ type: "bang", amount: 1.2 });
      return;
    }
    this.burst(0.09, 600 + ((this.ctx.currentTime * 997) % 500), "lowpass", 0.6);
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    o.frequency.value = 70;
    const g = ctx.createGain();
    const t = ctx.currentTime;
    g.gain.setValueAtTime(0.5, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
    o.connect(g).connect(this.fx);
    o.start(t);
    o.stop(t + 0.15);
  }

  blowOff(): void {
    if (!this.ctx) return;
    this.turboRelease(Math.max(0.6, this.boostNow));
  }

  /** Удар: низкий «бум» кузова, хруст пластика/металла, звон для сильных. strength — м/с. */
  impact(strength: number): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const s = Math.min(1, strength / 12);
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(90 + 40 * s, t);
    o.frequency.exponentialRampToValueAtTime(38, t + 0.18);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.55 * s + 0.1, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.25);
    o.connect(g).connect(this.fx);
    o.start(t);
    o.stop(t + 0.3);
    this.burst(0.12 + 0.15 * s, 1100, "lowpass", 0.5 * s + 0.08, t, 0.7);
    this.burst(0.05 + 0.06 * s, 2400, "bandpass", 0.25 * s, t + 0.01, 1.5);
    // металлический звон: несколько негармоничных резонансов
    for (const [fr, a, d] of [[1830, 0.12, 0.25], [2770, 0.09, 0.2], [3910, 0.06, 0.15]] as const) this.burst(d * (0.5 + s), fr, "bandpass", a * s, t + 0.005, 25);
    if (strength > 8) for (let i = 0; i < 4; i++) this.burst(0.04, 5000 + i * 900, "bandpass", 0.06, t + 0.03 + i * 0.037, 8);
  }

  /** Звон повышения множителя: короткий двухтоновый «динь», выше с каждой ступенью. */
  scoreChime(step: number): void {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const base = 660 * Math.pow(2, Math.min(step, 8) / 12 * 2);
    for (const [k, d] of [[1, 0], [1.5, 0.07]] as const) {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = "triangle";
      o.frequency.value = base * k;
      g.gain.setValueAtTime(0.0001, t + d);
      g.gain.exponentialRampToValueAtTime(0.09, t + d + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + d + 0.28);
      o.connect(g).connect(this.sfx);
      o.start(t + d);
      o.stop(t + d + 0.32);
    }
  }

  /** Связка ушла в банк: «каш» — мягкий аккорд, длиннее за большие очки. */
  bankChime(points: number): void {
    if (!this.ctx || points <= 0) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const len = 0.25 + Math.min(0.5, points / 20000);
    for (const [f, d] of [[523, 0], [659, 0.05], [784, 0.1], [1047, 0.15]] as const) {
      if (points < 3000 && f > 800) continue;
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = "sine";
      o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t + d);
      g.gain.exponentialRampToValueAtTime(0.07, t + d + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, t + d + len);
      o.connect(g).connect(this.sfx);
      o.start(t + d);
      o.stop(t + d + len + 0.05);
    }
  }

  click(): void {
    if (!this.ctx) return;
    this.burst(0.03, 4000, "highpass", 0.08);
  }

  /** Заглушить звуки езды (меню/пауза/скрытая вкладка). Радио не трогает. */
  silence(): void {
    if (!this.ctx) return;
    this.update({ rpm: this.idle, throttle: 0, slip: 0, boost: 0, speed: 0, rain: false, active: false });
    this.lastGear = null;
  }

  /** Полная пауза контекста (скрытая вкладка) и возврат. */
  suspend(): void {
    const c = this.ctx as AudioContext | null;
    if (c && typeof c.suspend === "function" && c.state === "running") void c.suspend();
  }

  resume(): void {
    const c = this.ctx as AudioContext | null;
    if (c && typeof c.resume === "function" && c.state === "suspended") void c.resume();
  }
}

function drive(k: number): Float32Array<ArrayBuffer> {
  const n = 1024;
  const curve = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = ((i * 2) / n - 1) * k;
    curve[i] = (x > 0 ? x / (1 + x) : x / (1 - 0.6 * x)) / (k / (1 + k));
  }
  return curve;
}

/** Линейно до 0.7, дальше мягкое насыщение к ~0.92: выход никогда не клиппует. */
const SOFT_CLIP: Float32Array<ArrayBuffer> = (() => {
  const n = 4096;
  const c = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / (n - 1) - 1;
    const a = Math.abs(x);
    const y = a <= 0.7 ? a : 0.7 + 0.28 * Math.tanh((a - 0.7) / 0.28);
    c[i] = Math.sign(x) * y;
  }
  return c;
})();
