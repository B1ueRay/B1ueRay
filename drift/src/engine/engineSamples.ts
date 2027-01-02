/**
 * Сэмпловый мотор: настоящие записи моторов (CC0, см. public/audio/LICENSES.md), нарезанные
 * в петли с постоянными оборотами (scripts/audio/build_engine_samples.py).
 *
 * На каждый кадр берутся две ближайшие по оборотам петли слоя «под нагрузкой» и две — слоя «сброс газа»,
 * высота подгоняется playbackRate = rpm / rpm петли (частота вспышек = rpm/60 × цилиндры/2 точно),
 * соседи и слои смешиваются равномощным кроссфейдом. Громкость от оборотов/нагрузки — здесь же.
 *
 * Чистые функции (архетип, веса) тестируются в node; класс трогает только переданный AudioContext.
 * Если файл не скачался/не декодировался — load() отклоняется, GameAudio остаётся на синтезе.
 */
import { ENGINE_SAMPLE_SETS, TYRE_SQUEAL_LOOP, type SampleLoop } from "./engineSampleManifest";

export type SampleArchetype = keyof typeof ENGINE_SAMPLE_SETS;
export type SampleLayer = SampleLoop["layer"];

/**
 * Какой набор записей подходит мотору (по существующим полям CarSpec: cylinders, rotary, engine).
 *  - I3/I4/B4 → "i4" (FA20-оппозит на диностенде + холостые EJ: ровный «четырёх-цилиндровый» звук);
 *  - I6/B6/V6 → "i6" (рядная шестёрка с турбиной на диностенде + холостые BMW M20);
 *  - V8 → "v8" (Mustang GT500 + верх — V8 с нагнетателем на стенде);
 *  - ротор, V10/V12 и всё экзотическое → null: остаётся синтез (честнее, чем чужой мотор).
 */
export function sampleArchetype(cylinders: number, rotary: boolean, engine = ""): SampleArchetype | null {
  // как detectLayout() в audioWorkletEngine (без импорта: чанк без зависимостей)
  if (rotary || /ротор|rotary|wankel/i.test(engine)) return null;
  const n = Math.round(cylinders);
  if (n >= 3 && n <= 4) return "i4";
  if (n >= 5 && n <= 6) return "i6";
  if (n === 8) return "v8";
  return null;
}

export interface LayerPoint {
  /** Индекс петли в наборе. */
  index: number;
  rpm: number;
}

/**
 * Петли слоя по возрастанию оборотов: холостые + свои + чужие за пределами своего диапазона
 * (чтобы слой не растягивал одну петлю в полтора раза там, где у другого слоя есть запись).
 */
export function layerPoints(loops: readonly SampleLoop[], layer: "on" | "off"): LayerPoint[] {
  const own = loops.map((l, i) => ({ index: i, rpm: l.rpm, layer: l.layer })).filter((l) => l.layer === layer);
  const lo = Math.min(...own.map((l) => l.rpm));
  const hi = Math.max(...own.map((l) => l.rpm));
  const pts: LayerPoint[] = [];
  loops.forEach((l, i) => {
    if (l.layer === "idle" || l.layer === layer || l.rpm < lo / 1.1 || l.rpm > hi * 1.1) pts.push({ index: i, rpm: l.rpm });
  });
  return pts.sort((a, b) => a.rpm - b.rpm);
}

/** Равномощный кроссфейд между двумя ближайшими петлями (в логарифме оборотов). */
export function neighbourGains(pts: readonly LayerPoint[], rpm: number): { index: number; gain: number }[] {
  if (rpm <= pts[0].rpm) return [{ index: pts[0].index, gain: 1 }];
  const last = pts[pts.length - 1];
  if (rpm >= last.rpm) return [{ index: last.index, gain: 1 }];
  let k = 0;
  while (pts[k + 1].rpm < rpm) k++;
  const a = pts[k];
  const b = pts[k + 1];
  const x = Math.log(rpm / a.rpm) / Math.log(b.rpm / a.rpm);
  return [
    { index: a.index, gain: Math.cos((x * Math.PI) / 2) },
    { index: b.index, gain: Math.sin((x * Math.PI) / 2) },
  ];
}

export interface VoiceMix {
  gain: number;
  rate: number;
}

export interface MixParams {
  rpm: number;
  /** Нагрузка 0..1 (газ). 0 — сброс/торможение мотором, 1 — полный газ. */
  load: number;
  idle: number;
  redline: number;
}

/** Громкость слоёв, дБ, от приведённых оборотов u = 0 (холостые) … 1 (отсечка). Петли в файле нормированы одинаково. */
export const LAYER_DB = {
  on: (u: number) => -9 + 9 * u,
  off: (u: number) => -13 + 4 * u,
};

/** Растяжение петли по высоте не больше этих пределов (дальше формантный сдвиг слышен как «бурундук»). */
export const RATE_MIN = 0.5;
export const RATE_MAX = 2;

/** Веса и скорости всех петель набора для текущих оборотов и нагрузки (чистая функция). */
export function mixVoices(loops: readonly SampleLoop[], p: MixParams, on = layerPoints(loops, "on"), off = layerPoints(loops, "off")): VoiceMix[] {
  const rpm = Math.max(200, p.rpm);
  const load = p.load < 0 ? 0 : p.load > 1 ? 1 : p.load;
  const span = Math.log(Math.max(p.redline, p.idle * 1.5) / p.idle);
  const u = Math.min(1.1, Math.max(0, Math.log(rpm / p.idle) / span));
  // на холостых сброса газа нет: мотор просто держит обороты
  const lo = Math.max(load, 1 - Math.min(1, Math.max(0, (rpm - p.idle) / (p.idle * 0.9))));
  const wOn = Math.sin((lo * Math.PI) / 2) * 10 ** (LAYER_DB.on(u) / 20);
  const wOff = Math.cos((lo * Math.PI) / 2) * 10 ** (LAYER_DB.off(u) / 20);
  const pow = new Float64Array(loops.length);
  for (const n of neighbourGains(on, rpm)) pow[n.index] += (n.gain * wOn) ** 2;
  for (const n of neighbourGains(off, rpm)) pow[n.index] += (n.gain * wOff) ** 2;
  return loops.map((l, i) => ({
    gain: Math.sqrt(pow[i]),
    rate: Math.min(RATE_MAX, Math.max(RATE_MIN, rpm / l.rpm)),
  }));
}

/** decodeAudioData: промис (современные браузеры) и колбэки (старый Safari). */
function decode(ctx: BaseAudioContext, data: ArrayBuffer): Promise<AudioBuffer> {
  return new Promise((resolve, reject) => {
    const p = ctx.decodeAudioData(data, resolve, reject) as Promise<AudioBuffer> | undefined;
    if (p && typeof p.then === "function") p.then(resolve, reject);
  });
}

const bufferCache = new WeakMap<BaseAudioContext, Map<string, Promise<AudioBuffer>>>();

/** Скачать и декодировать файл один раз на контекст. Держим не больше трёх файлов (~3 МБ PCM каждый). */
export function loadSampleBuffer(ctx: BaseAudioContext, url: string): Promise<AudioBuffer> {
  let m = bufferCache.get(ctx);
  if (!m) bufferCache.set(ctx, (m = new Map()));
  const hit = m.get(url);
  if (hit) {
    m.delete(url);
    m.set(url, hit); // LRU: в конец
    return hit;
  }
  const p = fetch(url)
    .then((r) => {
      if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
      return r.arrayBuffer();
    })
    .then((ab) => decode(ctx, ab));
  p.catch(() => m.delete(url));
  m.set(url, p);
  while (m.size > 4) m.delete(m.keys().next().value!);
  return p;
}

interface Voice {
  src: AudioBufferSourceNode;
  gain: GainNode;
}

/** Один набор петель, играющий в out. */
export class SampleEngine {
  readonly loops: readonly SampleLoop[];
  private readonly on: LayerPoint[];
  private readonly off: LayerPoint[];
  private readonly voices: Voice[] = [];
  private readonly out: GainNode;
  private stopped = false;

  constructor(readonly ctx: BaseAudioContext, readonly archetype: SampleArchetype, buffer: AudioBuffer, dest: AudioNode) {
    this.loops = ENGINE_SAMPLE_SETS[archetype];
    this.on = layerPoints(this.loops, "on");
    this.off = layerPoints(this.loops, "off");
    this.out = ctx.createGain();
    this.out.gain.value = 0;
    this.out.connect(dest);
    const t = ctx.currentTime;
    for (const l of this.loops) {
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;
      src.loopStart = l.start;
      src.loopEnd = l.start + l.dur;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      src.connect(gain).connect(this.out);
      // разные фазы петель — чтобы соседние петли не били синхронно на кроссфейде
      src.start(t, l.start + ((l.rpm * 0.618) % 1) * l.dur);
      this.voices.push({ src, gain });
    }
  }

  /** Плавно включить/выключить весь набор. */
  fade(on: boolean, tc = 0.06): void {
    this.out.gain.setTargetAtTime(on ? 1 : 0, this.ctx.currentTime, tc);
  }

  update(p: MixParams, rpmTc: number, gainTc = 0.03): VoiceMix[] {
    const mix = mixVoices(this.loops, p, this.on, this.off);
    const t = this.ctx.currentTime;
    for (let i = 0; i < mix.length; i++) {
      const v = this.voices[i];
      v.gain.gain.setTargetAtTime(mix[i].gain, t, gainTc);
      v.src.playbackRate.setTargetAtTime(mix[i].rate, t, rpmTc);
    }
    return mix;
  }

  /** Заглушить и через полсекунды остановить источники. */
  dispose(): void {
    if (this.stopped) return;
    this.stopped = true;
    const t = this.ctx.currentTime;
    this.out.gain.setTargetAtTime(0, t, 0.05);
    for (const v of this.voices) {
      try {
        v.src.stop(t + 0.5);
      } catch {
        /* уже остановлен */
      }
    }
    const out = this.out;
    setTimeout(() => out.disconnect(), 700);
  }
}

/** Петля визга резины (запись, CC0): играет всегда, громкость/высоту задаёт GameAudio. */
export function startTyreLoop(ctx: BaseAudioContext, buffer: AudioBuffer, dest: AudioNode): AudioBufferSourceNode {
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  src.loop = true;
  src.loopStart = TYRE_SQUEAL_LOOP.start;
  src.loopEnd = TYRE_SQUEAL_LOOP.start + TYRE_SQUEAL_LOOP.dur;
  src.connect(dest);
  src.start(ctx.currentTime, TYRE_SQUEAL_LOOP.start);
  return src;
}

/** Окраска записанного мотора выхлопом: низ, верх, перегруз (фильтры поверх записей вместо синтетического глушителя). */
export const SAMPLE_TONE: Record<string, { lowDb: number; highDb: number; drive: number }> = {
  stock: { lowDb: -1, highDb: -6, drive: 0 },
  sport: { lowDb: 2.5, highDb: -2, drive: 0.6 },
  straight: { lowDb: 4, highDb: 2.5, drive: 1.8 },
  popcorn: { lowDb: 3, highDb: 1.5, drive: 1.3 },
};

/** Подгонка громкости записей к синтезу (петли нормированы на −17 dBFS RMS). */
const SAMPLE_TRIM = 1.6;

function driveCurve(k: number): Float32Array<ArrayBuffer> {
  const c = new Float32Array(1024);
  for (let i = 0; i < 1024; i++) {
    const x = ((i * 2) / 1024 - 1) * k;
    c[i] = (x > 0 ? x / (1 + x) : x / (1 - 0.6 * x)) / (k / (1 + k));
  }
  return c;
}

/**
 * Всё, что нужно записям внутри GameAudio (живёт в ленивом чанке):
 * набор петель → перегруз/полки выхлопа → «рубилка» (переключение, отсечка) → dest (дрон/кузов/уровень GameAudio);
 * плюс петля визга резины.
 */
export class SampleVoice {
  engine: SampleEngine | null = null;
  tyre: AudioBufferSourceNode | null = null;
  private readonly bus: GainNode;
  private readonly shaper: WaveShaperNode;
  private readonly low: BiquadFilterNode;
  private readonly high: BiquadFilterNode;
  private readonly cut: GainNode;
  private readonly limDepth: GainNode;
  private readonly tyreF: BiquadFilterNode;
  private readonly tyreGain: GainNode;
  private load = 0;
  private lim = false;

  constructor(readonly ctx: BaseAudioContext, dest: AudioNode, tyreDest: AudioNode) {
    const c = ctx;
    this.bus = c.createGain();
    this.bus.gain.value = SAMPLE_TRIM;
    this.shaper = c.createWaveShaper();
    this.shaper.oversample = "2x";
    this.low = c.createBiquadFilter();
    this.low.type = "lowshelf";
    this.low.frequency.value = 160;
    this.high = c.createBiquadFilter();
    this.high.type = "highshelf";
    this.high.frequency.value = 2800;
    this.cut = c.createGain();
    this.bus.connect(this.shaper).connect(this.low).connect(this.high).connect(this.cut).connect(dest);
    // отсечка: квадратный LFO рубит записи ~17 раз в секунду
    const lfo = c.createOscillator();
    lfo.type = "square";
    lfo.frequency.value = 17;
    this.limDepth = c.createGain();
    this.limDepth.gain.value = 0;
    lfo.connect(this.limDepth).connect(this.cut.gain);
    lfo.start();
    // визг: полоса подстраивается под покрытие
    this.tyreF = c.createBiquadFilter();
    this.tyreF.type = "peaking";
    this.tyreF.frequency.value = 1100;
    this.tyreF.Q.value = 1.2;
    this.tyreGain = c.createGain();
    this.tyreGain.gain.value = 0;
    this.tyreF.connect(this.tyreGain).connect(tyreDest);
  }

  setTone(exhaust: string): void {
    const tone = SAMPLE_TONE[exhaust] ?? SAMPLE_TONE.stock;
    const t = this.ctx.currentTime;
    this.low.gain.setValueAtTime(tone.lowDb, t);
    this.high.gain.setValueAtTime(tone.highDb, t);
    this.shaper.curve = tone.drive > 0 ? driveCurve(tone.drive) : null;
  }

  /** Новый набор (или null — синтез). Старый гасится. */
  async setSet(arch: SampleArchetype | null, url: string, idle: number, redline: number, isCurrent: () => boolean): Promise<boolean> {
    if (arch && this.engine?.archetype === arch) return true;
    const buf = arch ? await loadSampleBuffer(this.ctx, url) : null;
    if (!isCurrent()) return !!this.engine;
    this.engine?.dispose();
    this.engine = buf && arch ? new SampleEngine(this.ctx, arch, buf, this.bus) : null;
    if (this.engine) {
      this.engine.update({ rpm: idle, load: 0, idle, redline }, 0.001, 0.001);
      this.engine.fade(true);
    }
    return !!this.engine;
  }

  loadTyres(url: string): void {
    loadSampleBuffer(this.ctx, url)
      .then((buf) => {
        if (!this.tyre) this.tyre = startTyreLoop(this.ctx, buf, this.tyreF);
      })
      .catch(() => {
        /* визг остаётся синтезом */
      });
  }

  /** Кадр мотора: нагрузка сглаживается (сброс тянется дольше — дроссель закрывается, разрежение растёт). */
  update(rpm: number, thr: number, active: boolean, idle: number, redline: number, dt: number, rpmTc: number): void {
    const k = 1 - Math.exp(-dt / (thr > this.load ? 0.04 : 0.09));
    this.load += (thr - this.load) * k;
    this.engine?.update({ rpm, load: active ? this.load : 0, idle, redline }, rpmTc);
  }

  limiter(on: boolean): void {
    this.lim = on;
    const t = this.ctx.currentTime;
    this.limDepth.gain.setTargetAtTime(on ? 0.42 : 0, t, 0.005);
    this.cut.gain.setTargetAtTime(on ? 0.58 : 1, t, 0.005);
  }

  /** Переключение: зажигание рубится на время сцепления. */
  shift(up: boolean, cut: number): void {
    const g = this.cut.gain;
    const t = this.ctx.currentTime;
    g.cancelScheduledValues(t);
    g.setValueAtTime(up ? 0.32 : 0.5, t);
    g.setTargetAtTime(this.lim ? 0.58 : 1, t + cut, 0.03);
  }

  /** Визг-запись: высота от угла и скорости, «дрожь» пятна контакта, полоса — как у синтетического визга. */
  tyres(level: number, sa: number, speed: number, wob: number, f: number, concrete: boolean): void {
    if (!this.tyre) return;
    const t = this.ctx.currentTime;
    this.tyre.playbackRate.setTargetAtTime((0.86 + 0.22 * sa + Math.min(0.12, speed * 0.003)) * wob, t, 0.05);
    this.tyreF.frequency.setTargetAtTime(f, t, 0.05);
    this.tyreF.gain.setTargetAtTime(concrete ? 5 : 3, t, 0.2);
    this.tyreGain.gain.setTargetAtTime(level * 0.42, t, 0.04);
  }
}
