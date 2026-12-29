/**
 * Процедурное «радио»: оригинальные генеративные треки (никаких сэмплов и чужих мелодий).
 * Жанры: тёмный фонк-дрифт, синтвейв ночной трассы, лоу-фай для гаража.
 * Генерация паттернов — чистая и детерминированная по seed (тестируется в node),
 * воспроизведение — дешёвые осцилляторы с планировщиком на опережение.
 */

export type Genre = "phonk" | "synthwave" | "lofi";

export const GENRES: { id: Genre; name: string; desc: string }[] = [
  { id: "phonk", name: "Drift Phonk", desc: "Тёмный бит, ковбелл, 808" },
  { id: "synthwave", name: "Night Drive", desc: "Синтвейв для ночной трассы" },
  { id: "lofi", name: "Garage Lo-Fi", desc: "Спокойно, для гаража" },
];

export interface NoteEv {
  step: number;
  /** MIDI-ноты (аккорд) — у одиночных частей одна. */
  notes: number[];
  /** Длительность в шагах (1/16). */
  len: number;
  vel: number;
  /** Глайд 808 к следующей ноте. */
  slide?: boolean;
}

export interface Pattern {
  kick: number[];
  snare: number[];
  hat: number[];
  ohat: number[];
  /** Ковбелл (фонк) / римшот (лоу-фай) / тамбурин (синтвейв) — тембр по жанру. */
  perc: number[];
  bass: NoteEv[];
  lead: NoteEv[];
  chords: NoteEv[];
  arp: NoteEv[];
}

export type SectionKind = "intro" | "main" | "alt" | "break" | "outro";

export interface Track {
  genre: Genre;
  seed: number;
  name: string;
  bpm: number;
  /** Свинг: задержка нечётных 1/16 в долях шага. */
  swing: number;
  root: number;
  loopBars: number;
  A: Pattern;
  B: Pattern;
  sections: { kind: SectionKind; bars: number }[];
  totalBars: number;
}

/** mulberry32 — детерминированный ГСЧ. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const pick = <T>(r: () => number, a: readonly T[]): T => a[Math.floor(r() * a.length) % a.length];

const NAME_WORDS: Record<Genre, [readonly string[], readonly string[]]> = {
  phonk: [
    ["MIDNIGHT", "PHANTOM", "TOUGE", "SMOKE", "CHROME", "KAIDO", "GHOST", "REDLINE", "SIDEWAYS", "BURNOUT", "SHADOW", "VENOM", "COLD", "BLACKTOP", "HANDBRAKE"],
    ["PROTOCOL", "SYNDICATE", "RITUAL", "CURVE", "HUSTLE", "LEGACY", "PROPHECY", "OVERRUN", "CLUTCH KICK", "WARLORD", "MANEUVER", "CONTRACT", "OMEN", "SERPENT", "CIRCUIT"],
  ],
  synthwave: [
    ["NEON", "ELECTRIC", "PACIFIC", "SUNSET", "CHROME", "VHS", "OCEAN", "MIDNIGHT", "LASER", "CRYSTAL", "VELVET", "STATIC", "AFTERGLOW", "ULTRA", "POLAR"],
    ["HIGHWAY", "SKYLINE", "DREAMS", "CRUISE", "BOULEVARD", "HORIZON", "RUNNER", "SIGNAL", "ECHOES", "ARCADE", "INTERCHANGE", "OVERPASS", "TUNNELS", "MIRAGE", "LIGHTS"],
  ],
  lofi: [
    ["rainy", "late", "quiet", "warm", "slow", "soft", "sleepy", "dusty", "golden", "blue", "lazy", "foggy", "cozy", "sunday", "faded"],
    ["garage", "coffee", "streetlights", "toolbox", "window", "polaroid", "radio", "engine bay", "wrench", "notebook", "parking lot", "tea", "socket set", "evening", "carport"],
  ],
};

export function trackName(genre: Genre, seed: number): string {
  const r = rng((seed ^ 0x51ed270b) >>> 0);
  const [a, b] = NAME_WORDS[genre];
  return `${pick(r, a)} ${pick(r, b)}`;
}

const SCALES = {
  phrygian: [0, 1, 3, 5, 7, 8, 10],
  minor: [0, 2, 3, 5, 7, 8, 10],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  major: [0, 2, 4, 5, 7, 9, 11],
} as const;

function deg(scale: readonly number[], d: number): number {
  const n = scale.length;
  const o = Math.floor(d / n);
  return scale[((d % n) + n) % n] + 12 * o;
}

const zeros = (n: number) => new Array<number>(n).fill(0);

function emptyPattern(steps: number): Pattern {
  return { kick: zeros(steps), snare: zeros(steps), hat: zeros(steps), ohat: zeros(steps), perc: zeros(steps), bass: [], lead: [], chords: [], arp: [] };
}

// ---------------- фонк ----------------
const PHONK_KICKS = [
  [0, 10, 16, 22, 26],
  [0, 3, 10, 16, 19, 26],
  [0, 7, 10, 16, 23, 26, 30],
  [0, 10, 14, 16, 26, 29],
];
const PHONK_BELL_RHYTHMS = [
  [0, 3, 6, 8, 10, 12, 14],
  [0, 2, 3, 6, 8, 11, 14],
  [0, 3, 6, 9, 12, 14],
  [0, 1, 4, 6, 8, 10, 13, 14],
];

function phonkPattern(r: () => number, root: number, variant: boolean, motif: number[], bellRhythm: number[]): Pattern {
  const steps = 32;
  const p = emptyPattern(steps);
  const kicks = pick(r, PHONK_KICKS);
  for (const k of kicks) p.kick[k] = k % 16 === 0 ? 1 : 0.85;
  if (variant && r() < 0.6) p.kick[30] = 0.7;
  for (const s of [8, 24]) p.snare[s] = 1;
  if (r() < 0.5) p.snare[31] = 0.35;
  for (let s = 0; s < steps; s++) {
    if (s % 2 === 0) p.hat[s] = s % 4 === 0 ? 0.55 : 0.4;
    else if (variant || r() < 0.25) p.hat[s] = 0.25;
  }
  // роллы хэтов на конце фраз
  const roll = variant ? 28 : 14;
  for (let s = roll; s < roll + 4 && s < steps; s++) p.hat[s] = 0.35 + (s - roll) * 0.1;
  p.ohat[variant ? 22 : 6] = 0.4;
  // ковбелл-мелодия: мотив по фригийскому ладу
  const scale = SCALES.phrygian;
  for (let bar = 0; bar < 2; bar++) {
    bellRhythm.forEach((st, i) => {
      let d = motif[i % motif.length];
      if (bar === 1 && i >= bellRhythm.length - 2) d += variant ? 2 : -1;
      if (variant && bar === 0 && i === 2) d += 2;
      const step = bar * 16 + st;
      p.perc[step] = 1;
      p.lead.push({ step, notes: [root + 24 + deg(scale, d)], len: 2, vel: i === 0 ? 1 : 0.8 });
    });
  }
  // 808: по кикам, тон по прогрессии i → bII/bVI/bVII
  const prog = [0, pick(r, [1, 5, 6, 3])];
  for (const k of kicks) {
    const bar = Math.floor(k / 16);
    const tone = deg(scale, prog[bar]) + (k % 16 === 10 && r() < 0.3 ? 12 : 0);
    p.bass.push({ step: k, notes: [root - 12 + tone], len: 6, vel: 1, slide: r() < 0.25 });
  }
  p.bass.sort((a, b) => a.step - b.step);
  for (let i = 0; i < p.bass.length; i++) {
    const next = p.bass[i + 1]?.step ?? steps;
    p.bass[i].len = Math.max(2, Math.min(p.bass[i].len, next - p.bass[i].step));
  }
  // тёмный пэд-дрон в альтернативной части
  if (variant) p.chords.push({ step: 0, notes: [root + 12, root + 15, root + 19].map((n) => n + deg(scale, prog[0]) - deg(scale, 0)), len: 32, vel: 0.4 });
  return p;
}

// ---------------- синтвейв ----------------
const SW_PROGS = [[0, 5, 2, 6], [0, 5, 3, 4], [0, 3, 4, 4], [5, 3, 0, 4], [0, 6, 5, 6]];

function synthwavePattern(r: () => number, root: number, variant: boolean, prog: number[], leadMotif: { s: number; d: number; l: number }[]): Pattern {
  const steps = 64;
  const p = emptyPattern(steps);
  const scale = SCALES.minor;
  for (let bar = 0; bar < 4; bar++) {
    const b0 = bar * 16;
    for (const s of [0, 4, 8, 12]) p.kick[b0 + s] = s === 0 ? 1 : 0.85;
    p.snare[b0 + 4] = 1;
    p.snare[b0 + 12] = 1;
    for (let s = 0; s < 16; s++) {
      if (s % 4 === 2) p.hat[b0 + s] = 0.45;
      else if (variant && s % 2 === 1) p.hat[b0 + s] = 0.18;
    }
    if (bar === 3) p.perc[b0 + 14] = 0.6;
    const d = prog[bar];
    const triad = [d, d + 2, d + 4].map((x) => root + 12 + deg(scale, x));
    p.chords.push({ step: b0, notes: triad, len: 16, vel: 0.55 });
    // бас восьмыми, октавой
    for (let s = 0; s < 16; s += 2) p.bass.push({ step: b0 + s, notes: [root - 12 + deg(scale, d) + (s % 4 === 2 ? 12 : 0)], len: 2, vel: s === 0 ? 1 : 0.8 });
    if (variant) {
      const arpNotes = [triad[0], triad[1], triad[2], triad[1]].map((n) => (n < 64 ? n + 12 : n));
      for (let s = 0; s < 16; s++) p.arp.push({ step: b0 + s, notes: [arpNotes[s % 4] + (s >= 8 && r() < 0.15 ? 12 : 0)], len: 1, vel: 0.5 });
    }
  }
  for (const m of leadMotif) {
    const d = m.d + (variant && m.s >= 32 ? 2 : 0);
    p.lead.push({ step: m.s, notes: [root + 24 + deg(scale, d)], len: m.l, vel: 0.8 });
  }
  return p;
}

// ---------------- лоу-фай ----------------
const LOFI_PROGS = [[1, 4, 0, 5], [0, 5, 1, 4], [3, 2, 1, 0], [5, 1, 4, 0], [0, 3, 2, 5]];

function lofiPattern(r: () => number, root: number, variant: boolean, prog: number[]): Pattern {
  const steps = 64;
  const p = emptyPattern(steps);
  const scale = SCALES.major;
  const kickT = pick(r, [[0, 7, 10], [0, 10], [0, 3, 10]]);
  for (let bar = 0; bar < 4; bar++) {
    const b0 = bar * 16;
    for (const k of kickT) p.kick[b0 + k] = k === 0 ? 0.9 : 0.65;
    p.snare[b0 + 4] = 0.75;
    p.snare[b0 + 12] = 0.8;
    for (let s = 0; s < 16; s += 2) if (r() > 0.12) p.hat[b0 + s] = 0.25 + r() * 0.2;
    if (variant && r() < 0.5) p.perc[b0 + 15] = 0.4;
    const d = prog[bar];
    const chord = [d, d + 2, d + 4, d + 6].map((x) => root + deg(scale, x));
    if (variant && r() < 0.5) chord.push(root + 12 + deg(scale, d + 8));
    p.chords.push({ step: b0, notes: chord, len: 10, vel: 0.6 });
    p.chords.push({ step: b0 + 10, notes: chord.slice(1), len: 6, vel: 0.4 });
    p.bass.push({ step: b0, notes: [root - 24 + deg(scale, d) + 12], len: 6, vel: 0.9 });
    p.bass.push({ step: b0 + 10, notes: [root - 24 + deg(scale, d + 4) + 12], len: 4, vel: 0.7 });
    // редкая мелодия пентатоникой
    const pent = [0, 1, 2, 4, 5];
    for (const s of [2, 6, 9, 13]) {
      if (r() < (variant ? 0.55 : 0.3)) p.lead.push({ step: b0 + s, notes: [root + 12 + deg(scale, pick(r, pent) + (r() < 0.3 ? 7 : 0))], len: 3, vel: 0.5 });
    }
  }
  return p;
}

const GENRE_BPM: Record<Genre, [number, number]> = { phonk: [130, 145], synthwave: [92, 118], lofi: [70, 88] };

/** Детерминированно собирает трек жанра по seed. */
export function generateTrack(genre: Genre, seed: number): Track {
  const r = rng(seed * 2654435761 + (genre === "phonk" ? 11 : genre === "synthwave" ? 23 : 37));
  const [lo, hi] = GENRE_BPM[genre];
  const bpm = Math.round(lo + r() * (hi - lo));
  let root: number;
  let A: Pattern;
  let B: Pattern;
  let loopBars: number;
  let swing = 0;
  if (genre === "phonk") {
    root = pick(r, [49, 50, 51, 53, 54]);
    const motif = Array.from({ length: 8 }, () => pick(r, [0, 0, 1, 2, 3, 4, 5, -2, 7]));
    const bell = pick(r, PHONK_BELL_RHYTHMS);
    const seedA = Math.floor(r() * 2 ** 31);
    A = phonkPattern(rng(seedA), root, false, motif, bell);
    B = phonkPattern(rng(seedA), root, true, motif, bell);
    loopBars = 2;
    swing = 0.06;
  } else if (genre === "synthwave") {
    root = pick(r, [45, 46, 47, 48, 50, 52]);
    const prog = pick(r, SW_PROGS);
    const motif: { s: number; d: number; l: number }[] = [];
    for (let s = 0; s < 64; ) {
      const l = pick(r, [2, 4, 4, 6, 8]);
      if (r() < 0.7) motif.push({ s, d: pick(r, [0, 2, 4, 4, 5, 6, 7, 9]), l: Math.min(l, 64 - s) });
      s += l;
    }
    const sA = Math.floor(r() * 2 ** 31);
    A = synthwavePattern(rng(sA), root, false, prog, motif);
    B = synthwavePattern(rng(sA), root, true, prog, motif);
    loopBars = 4;
  } else {
    root = pick(r, [48, 50, 51, 53, 55]);
    const prog = pick(r, LOFI_PROGS);
    const sA = Math.floor(r() * 2 ** 31);
    A = lofiPattern(rng(sA), root, false, prog);
    B = lofiPattern(rng(sA + 1), root, true, prog);
    loopBars = 4;
    swing = 0.16 + r() * 0.1;
  }
  const sections: { kind: SectionKind; bars: number }[] = [
    { kind: "intro", bars: 4 },
    { kind: "main", bars: 8 },
    { kind: "alt", bars: 8 },
    { kind: "break", bars: 4 },
    { kind: "main", bars: 8 },
    { kind: "alt", bars: 8 },
    { kind: "outro", bars: 4 },
  ];
  return { genre, seed, name: trackName(genre, seed), bpm, swing, root, loopBars, A, B, sections, totalBars: sections.reduce((s, x) => s + x.bars, 0) };
}

/** Секция по номеру такта. */
export function sectionAt(t: Track, bar: number): SectionKind {
  let b = bar;
  for (const s of t.sections) {
    if (b < s.bars) return s.kind;
    b -= s.bars;
  }
  return "outro";
}

/** Какие партии звучат в секции. */
export function sectionMix(kind: SectionKind): { drums: number; bass: number; lead: number; chords: number; arp: number; perc: number } {
  switch (kind) {
    case "intro": return { drums: 0.35, bass: 0, lead: 1, chords: 1, arp: 0, perc: 1 };
    case "main": return { drums: 1, bass: 1, lead: 1, chords: 1, arp: 1, perc: 1 };
    case "alt": return { drums: 1, bass: 1, lead: 1, chords: 1, arp: 1, perc: 1 };
    case "break": return { drums: 0, bass: 1, lead: 0.8, chords: 1, arp: 0, perc: 0.7 };
    case "outro": return { drums: 0.6, bass: 0.6, lead: 0, chords: 1, arp: 0, perc: 0.5 };
  }
}

const GENRE_LEVEL: Record<Genre, number> = { phonk: 0.5, synthwave: 0.55, lofi: 1.9 };

const mtof = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

/**
 * Плеер радио. Привязывается к контексту GameAudio через attach() (после жеста пользователя),
 * до этого play() лишь запоминает желание и стартует при attach.
 */
export class MusicPlayer {
  private ctx: BaseAudioContext | null = null;
  private out!: GainNode;
  private duckG!: GainNode;
  private bus!: GainNode;
  private tone!: BiquadFilterNode;
  private delay!: DelayNode;
  private delayFb!: GainNode;
  private delaySend!: GainNode;
  private noise!: AudioBuffer;
  private crackleSrc: AudioBufferSourceNode | null = null;
  private crackleGain!: GainNode;
  private timer: ReturnType<typeof setInterval> | null = null;
  private sharedF = new Map<string, BiquadFilterNode>();
  private track: Track | null = null;
  private step = 0;
  private nextTime = 0;
  private wanted: Genre | null = null;
  private seeds: Record<Genre, number> = { phonk: 1, synthwave: 1, lofi: 1 };
  private volume = 0.55;
  genre: Genre = "phonk";
  playing = false;
  /** Только для OfflineAudioContext: на сколько секунд вперёд планировать при старте (по умолчанию — всё окно). */
  offlineAhead = Infinity;
  /** Вызывается при смене трека (для UI «сейчас играет»). */
  onTrack: ((name: string, genre: Genre) => void) | null = null;

  /** Название текущего трека (из seed) или пустая строка. */
  get current(): string {
    return this.track?.name ?? "";
  }

  get currentTrack(): Track | null {
    return this.track;
  }

  attach(ctx: BaseAudioContext, dest: AudioNode): void {
    if (this.ctx) return;
    this.ctx = ctx;
    this.out = ctx.createGain();
    this.out.gain.value = this.volume;
    this.duckG = ctx.createGain();
    this.bus = ctx.createGain();
    this.bus.gain.value = 0.5;
    this.tone = ctx.createBiquadFilter();
    this.tone.type = "lowpass";
    this.tone.frequency.value = 9000;
    this.delay = ctx.createDelay(1.5);
    this.delayFb = ctx.createGain();
    this.delayFb.gain.value = 0.3;
    const dl = ctx.createBiquadFilter();
    dl.type = "lowpass";
    dl.frequency.value = 2400;
    this.delaySend = ctx.createGain();
    this.delaySend.gain.value = 0.2;
    this.bus.connect(this.tone).connect(this.out);
    this.bus.connect(this.delaySend).connect(this.delay).connect(dl).connect(this.delayFb).connect(this.delay);
    dl.connect(this.out);
    this.out.connect(this.duckG).connect(dest);
    const len = Math.floor(ctx.sampleRate * 1.5);
    this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    const r = rng(77);
    for (let i = 0; i < len; i++) d[i] = r() * 2 - 1;
    this.crackleGain = ctx.createGain();
    this.crackleGain.gain.value = 0;
    this.crackleGain.connect(this.out);
    if (this.wanted) this.play(this.wanted);
  }

  /** Включить радио (жанр по умолчанию — текущий). Каждый вызов с новым жанром — новый трек. */
  play(genre?: Genre): void {
    const g = genre ?? this.wanted ?? this.genre;
    this.wanted = g;
    if (!this.ctx) return;
    const changed = g !== this.genre || !this.track;
    this.genre = g;
    if (changed || !this.playing) this.startTrack(generateTrack(g, this.seeds[g]));
  }

  /** Следующий трек того же жанра. */
  next(): void {
    this.advance();
  }

  private advance(at?: number): void {
    this.seeds[this.genre] = (this.seeds[this.genre] % 9973) + 1;
    if (!this.ctx) return;
    this.startTrack(generateTrack(this.genre, this.seeds[this.genre]), at);
  }

  /** Предыдущий трек жанра. */
  prev(): void {
    this.seeds[this.genre] = this.seeds[this.genre] > 1 ? this.seeds[this.genre] - 1 : 1;
    if (!this.ctx) return;
    this.startTrack(generateTrack(this.genre, this.seeds[this.genre]));
  }

  stop(): void {
    this.wanted = null;
    this.playing = false;
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.bus.gain.cancelScheduledValues(t);
    this.bus.gain.setTargetAtTime(0, t, 0.08);
    this.stopCrackle();
  }

  setVolume(v: number): void {
    this.volume = Math.max(0, Math.min(1, v));
    if (this.ctx) this.out.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.05);
  }

  /** Дакинг под мотор: 0 — тишина мотора, 1 — мотор орёт. */
  duck(level: number): void {
    if (!this.ctx) return;
    const g = 1 - 0.35 * Math.max(0, Math.min(1, level));
    this.duckG.gain.setTargetAtTime(g, this.ctx.currentTime, 0.25);
  }

  private startTrack(t: Track, at?: number): void {
    const ctx = this.ctx!;
    this.track = t;
    this.step = 0;
    this.playing = true;
    const now = ctx.currentTime;
    this.nextTime = Math.max(now + 0.05, at ?? now + 0.08);
    this.bus.gain.cancelScheduledValues(now);
    this.bus.gain.setValueAtTime(GENRE_LEVEL[t.genre], now);
    const sp = 60 / t.bpm / 4;
    this.delay.delayTime.setValueAtTime(sp * 3, now);
    const tone = { phonk: 8000, synthwave: 11000, lofi: 3600 }[t.genre];
    this.tone.frequency.setValueAtTime(tone, now);
    this.delaySend.gain.setValueAtTime({ phonk: 0.12, synthwave: 0.28, lofi: 0.1 }[t.genre], now);
    this.delayFb.gain.setValueAtTime({ phonk: 0.25, synthwave: 0.38, lofi: 0.2 }[t.genre], now);
    this.stopCrackle();
    if (t.genre === "lofi") this.startCrackle();
    this.onTrack?.(t.name, t.genre);
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    if (typeof AudioContext !== "undefined" && ctx instanceof AudioContext) {
      this.timer = setInterval(() => this.pump(), 50);
      this.pump();
    } else {
      // офлайн-рендер (тесты): планируем всё окно сразу
      const off = ctx as OfflineAudioContext;
      this.scheduleUntil(Math.min(off.length / off.sampleRate, this.nextTime + this.offlineAhead));
    }
  }

  private pump(): void {
    if (!this.ctx || !this.playing) return;
    this.scheduleUntil(this.ctx.currentTime + 0.3);
  }

  /** Планирует ноты до момента time (с). Публичен для офлайн-рендера. */
  scheduleUntil(time: number): void {
    const t = this.track;
    if (!t || !this.ctx) return;
    const sp = 60 / t.bpm / 4;
    // если вкладка спала — не догоняем пачкой, а перескакиваем
    if (this.nextTime < this.ctx.currentTime - 0.2) this.nextTime = this.ctx.currentTime + 0.05;
    while (this.nextTime < time) {
      const total = t.totalBars * 16;
      if (this.step >= total) {
        // трек кончился — радио ставит следующий без паузы
        this.advance(this.nextTime);
        return;
      }
      const sw = this.step % 2 === 1 ? t.swing * sp : 0;
      this.playStep(t, this.step, this.nextTime + sw, sp);
      this.step++;
      this.nextTime += sp;
    }
  }

  private playStep(t: Track, step: number, time: number, sp: number): void {
    const bar = Math.floor(step / 16);
    const kind = sectionAt(t, bar);
    const mix = sectionMix(kind);
    const pat = kind === "alt" ? t.B : t.A;
    const loopSteps = t.loopBars * 16;
    const ls = step % loopSteps;
    const g = t.genre;
    // аутро: плавное затухание
    const fade = kind === "outro" ? 1 - (bar - (t.totalBars - 4)) / 4 * 0.6 : 1;
    if (mix.drums > 0) {
      const d = mix.drums * fade;
      if (pat.kick[ls]) this.kick(time, pat.kick[ls] * d, g);
      if (pat.snare[ls]) this.snare(time, pat.snare[ls] * d, g);
      if (pat.hat[ls]) this.hat(time, pat.hat[ls] * d, false, g);
      if (pat.ohat[ls]) this.hat(time, pat.ohat[ls] * d, true, g);
    } else if (kind === "break" && g === "phonk" && pat.hat[ls] && ls % 4 === 0) this.hat(time, 0.2, false, g);
    if (pat.perc[ls] && mix.perc > 0 && g !== "phonk") this.perc(time, pat.perc[ls] * mix.perc * fade, g);
    for (const e of pat.bass) if (e.step === ls && mix.bass > 0) this.bass(time, e, sp, mix.bass * fade, g);
    for (const e of pat.lead) if (e.step === ls && mix.lead > 0) this.lead(time, e, sp, mix.lead * fade, g);
    for (const e of pat.chords) if (e.step === ls && mix.chords > 0) this.chord(time, e, sp, mix.chords * fade, g);
    for (const e of pat.arp) if (e.step === ls && mix.arp > 0) this.arp(time, e, sp, mix.arp * fade);
  }

  // ---------- инструменты (каждая нота — пара осцилляторов, всё само отключается) ----------
  private env(t: number, peak: number, a: number, d: number): GainNode {
    const g = this.ctx!.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
    return g;
  }

  private osc(type: OscillatorType, f: number, t: number, dur: number, dest: AudioNode): OscillatorNode {
    const o = this.ctx!.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f, t);
    o.connect(dest);
    o.start(t);
    o.stop(t + dur + 0.05);
    return o;
  }

  /** Шумовые удары (хэты, хлопки, снейры) идут через общие фильтры — один биквад на тембр, а не на ноту. */
  private noiseHit(t: number, dur: number, type: BiquadFilterType, f: number, q: number, peak: number): void {
    const ctx = this.ctx!;
    const key = `${type}:${f}:${q}`;
    let fl = this.sharedF.get(key);
    if (!fl) {
      fl = ctx.createBiquadFilter();
      fl.type = type;
      fl.frequency.value = f;
      fl.Q.value = q;
      fl.connect(this.bus);
      this.sharedF.set(key, fl);
    }
    const s = ctx.createBufferSource();
    s.buffer = this.noise;
    const e = this.env(t, peak, 0.002, dur);
    s.connect(e).connect(fl);
    s.start(t, (t * 7.31) % 1);
    s.stop(t + dur + 0.05);
  }

  private kick(t: number, v: number, g: Genre): void {
    const dur = g === "phonk" ? 0.32 : g === "synthwave" ? 0.3 : 0.22;
    const e = this.env(t, (g === "lofi" ? 0.55 : 0.8) * v, 0.003, dur);
    e.connect(this.bus);
    const o = this.osc("sine", g === "lofi" ? 110 : 150, t, dur, e);
    o.frequency.exponentialRampToValueAtTime(g === "lofi" ? 50 : 44, t + 0.09);
    if (g !== "lofi") this.noiseHit(t, 0.012, "highpass", 3000, 0.7, 0.12 * v);
  }

  private snare(t: number, v: number, g: Genre): void {
    if (g === "phonk") {
      // хлопок: три короткие вспышки
      for (let i = 0; i < 3; i++) this.noiseHit(t + i * 0.011, i === 2 ? 0.16 : 0.02, "bandpass", 1400, 1.2, 0.45 * v);
      return;
    }
    if (g === "synthwave") {
      this.noiseHit(t, 0.28, "bandpass", 1800, 0.6, 0.5 * v);
      const e = this.env(t, 0.25 * v, 0.002, 0.12);
      e.connect(this.bus);
      const o = this.osc("triangle", 200, t, 0.12, e);
      o.frequency.exponentialRampToValueAtTime(140, t + 0.1);
      return;
    }
    this.noiseHit(t, 0.12, "lowpass", 2600, 0.5, 0.32 * v);
    const e = this.env(t, 0.12 * v, 0.002, 0.05);
    e.connect(this.bus);
    this.osc("triangle", 330, t, 0.05, e);
  }

  private hat(t: number, v: number, open: boolean, g: Genre): void {
    const f = g === "lofi" ? 6000 : 8000;
    this.noiseHit(t, open ? 0.22 : g === "lofi" ? 0.035 : 0.03, "highpass", f, 0.8, (g === "lofi" ? 0.14 : 0.2) * v);
  }

  private perc(t: number, v: number, g: Genre): void {
    if (g === "lofi") this.noiseHit(t, 0.03, "bandpass", 2200, 3, 0.2 * v);
    else this.noiseHit(t, 0.15, "bandpass", 6500, 1.5, 0.12 * v);
  }

  private bass(t: number, e: NoteEv, sp: number, mix: number, g: Genre): void {
    const ctx = this.ctx!;
    const f = mtof(e.notes[0]);
    const dur = e.len * sp;
    if (g === "phonk") {
      // 808: синус + сатурация, чтобы бас слышался и на динамике телефона
      const sh = ctx.createWaveShaper();
      sh.curve = SAT_CURVE;
      const en = this.env(t, 0.3 * mix * e.vel, 0.004, dur + 0.15);
      sh.connect(en).connect(this.bus);
      const pre = ctx.createGain();
      pre.gain.value = 1.6;
      pre.connect(sh);
      const o = this.osc("sine", f * 1.5, t, dur + 0.2, pre);
      o.frequency.exponentialRampToValueAtTime(f, t + 0.04);
      if (e.slide) o.frequency.exponentialRampToValueAtTime(f * 0.75, t + dur);
      return;
    }
    if (g === "synthwave") {
      const fl = ctx.createBiquadFilter();
      fl.type = "lowpass";
      fl.frequency.setValueAtTime(1400, t);
      fl.frequency.exponentialRampToValueAtTime(300, t + dur);
      const en = this.env(t, 0.22 * mix * e.vel, 0.004, dur);
      fl.connect(en).connect(this.bus);
      this.osc("sawtooth", f, t, dur, fl);
      return;
    }
    const en = this.env(t, 0.3 * mix * e.vel, 0.01, dur);
    en.connect(this.bus);
    this.osc("triangle", f, t, dur, en);
  }

  private lead(t: number, e: NoteEv, sp: number, mix: number, g: Genre): void {
    const ctx = this.ctx!;
    const f = mtof(e.notes[0]);
    if (g === "phonk") {
      // «ковбелл»: два квадрата в соотношении ~1:1.48 через полосовой, короткий спад
      const bp = ctx.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.value = f * 1.25;
      bp.Q.value = 2.5;
      const en = this.env(t, 0.34 * mix * e.vel, 0.001, 0.22);
      bp.connect(en).connect(this.bus);
      this.osc("square", f, t, 0.25, bp);
      this.osc("square", f * 1.48, t, 0.25, bp);
      return;
    }
    if (g === "synthwave") {
      const dur = e.len * sp;
      const fl = ctx.createBiquadFilter();
      fl.type = "lowpass";
      fl.frequency.value = 2600;
      const en = ctx.createGain();
      en.gain.setValueAtTime(0.0001, t);
      en.gain.linearRampToValueAtTime(0.1 * mix * e.vel, t + 0.03);
      en.gain.setTargetAtTime(0.0001, t + dur, 0.12);
      fl.connect(en).connect(this.bus);
      const o1 = this.osc("sawtooth", f, t, dur + 0.6, fl);
      const o2 = this.osc("square", f * 1.003, t, dur + 0.6, fl);
      o1.detune.value = -6;
      o2.detune.value = 6;
      return;
    }
    // лоу-фай: мягкий «вибрафон»
    const en = this.env(t, 0.12 * mix * e.vel, 0.005, 0.9);
    en.connect(this.bus);
    this.osc("sine", f, t, 0.95, en);
  }

  private chord(t: number, e: NoteEv, sp: number, mix: number, g: Genre): void {
    const ctx = this.ctx!;
    const dur = e.len * sp;
    if (g === "lofi") {
      // «родес»: синус + слабая вторая гармоника, мягкий спад
      for (const [i, n] of e.notes.entries()) {
        const f = mtof(n);
        const en = this.env(t + i * 0.012, (0.075 * mix * e.vel) / Math.sqrt(e.notes.length / 3), 0.01, Math.max(0.6, dur));
        en.connect(this.bus);
        this.osc("sine", f, t + i * 0.012, dur + 0.1, en);
        const h = ctx.createGain();
        h.gain.value = 0.18;
        h.connect(en);
        this.osc("sine", f * 2.001, t + i * 0.012, dur * 0.6, h);
      }
      return;
    }
    // пэд: детюн-пила через фильтр, медленная атака
    const fl = ctx.createBiquadFilter();
    fl.type = "lowpass";
    fl.frequency.setValueAtTime(g === "phonk" ? 700 : 1500, t);
    fl.Q.value = 0.7;
    const en = ctx.createGain();
    const peak = (g === "phonk" ? 0.05 : 0.06) * mix * e.vel;
    en.gain.setValueAtTime(0.0001, t);
    en.gain.linearRampToValueAtTime(peak, t + Math.min(0.4, dur * 0.3));
    en.gain.setValueAtTime(peak, t + dur * 0.85);
    en.gain.linearRampToValueAtTime(0.0001, t + dur + 0.25);
    fl.connect(en).connect(this.bus);
    for (const n of e.notes) {
      const o = this.osc("sawtooth", mtof(n), t, dur + 0.3, fl);
      o.detune.value = n % 2 ? 7 : -7;
    }
  }

  private arp(t: number, e: NoteEv, sp: number, mix: number): void {
    const ctx = this.ctx!;
    const fl = ctx.createBiquadFilter();
    fl.type = "lowpass";
    fl.frequency.value = 3200;
    const en = this.env(t, 0.06 * mix * e.vel, 0.002, sp * 0.9);
    fl.connect(en).connect(this.bus);
    this.osc("square", mtof(e.notes[0]), t, sp, fl);
  }

  private startCrackle(): void {
    const ctx = this.ctx!;
    // винил: редкие щелчки + тихое шипение, зацикленный буфер
    const len = Math.floor(ctx.sampleRate * 2.3);
    const b = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = b.getChannelData(0);
    const r = rng(this.track?.seed ?? 5);
    for (let i = 0; i < len; i++) d[i] = (r() * 2 - 1) * 0.02;
    for (let k = 0; k < 40; k++) {
      const p = Math.floor(r() * (len - 40));
      const a = 0.2 + r() * 0.5;
      for (let j = 0; j < 30; j++) d[p + j] += a * Math.exp(-j / 5) * (j % 2 ? -1 : 1);
    }
    const s = ctx.createBufferSource();
    s.buffer = b;
    s.loop = true;
    s.connect(this.crackleGain);
    s.start(ctx.currentTime);
    this.crackleSrc = s;
    this.crackleGain.gain.setValueAtTime(0.25, ctx.currentTime);
  }

  private stopCrackle(): void {
    if (this.crackleSrc) {
      try {
        this.crackleSrc.stop();
      } catch {
        /* уже остановлен */
      }
      this.crackleSrc.disconnect();
      this.crackleSrc = null;
    }
    if (this.ctx) this.crackleGain.gain.setValueAtTime(0, this.ctx.currentTime);
  }
}

const SAT_CURVE: Float32Array<ArrayBuffer> = (() => {
  const n = 1024;
  const c = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / n - 1;
    c[i] = Math.tanh(x * 2.2) / Math.tanh(2.2);
  }
  return c;
})();
