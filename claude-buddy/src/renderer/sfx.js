// Мультяшные звуки, синтезированные на лету (WebAudio) — никаких файлов.
// Тихие (общая громкость ~0.2), выключаются вместе с «Без звука».

const PENTA = [523.25, 587.33, 659.25, 783.99, 880, 1046.5];

export class Sfx {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.muted = false;
    this.volume = 0.22;
  }

  setMuted(m) {
    this.muted = Boolean(m);
    this.forced = false; // переключили сами — будильник глушилку не вернёт
    clearTimeout(this.forceT);
    // глушим и то, что уже звучит (например, вжух джетпака)
    if (this.ctx && this.master) this.master.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.02);
  }

  ready() {
    if (this.muted) return false;
    try {
      if (!this.ctx) {
        this.ctx = new AudioContext();
        this.master = this.ctx.createGain();
        this.master.gain.value = this.volume;
        this.master.connect(this.ctx.destination);
      }
      if (this.ctx.state !== 'running') {
        // приостановлен/прерван: будим, но звуки сейчас не ставим — иначе все грянут разом при возобновлении
        this.ctx.resume().catch(() => {});
        return false;
      }
      return true;
    } catch {
      return false;
    }
  }

  // тон с огибающей: freqs — точки [время, частота]
  tone(type, freqs, dur, peak = 0.3) {
    if (!this.ready()) return;
    const t0 = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqs[0][1], t0);
    for (const [t, f] of freqs.slice(1)) osc.frequency.exponentialRampToValueAtTime(f, t0 + t);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(peak, t0 + Math.min(0.02, dur / 4));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g).connect(this.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  // [НГ] залп салюта — негромкий «пух» и треск искр (тот же шум, что у джетпака); тише хлопушки: ночь, рядом могут спать
  bang() {
    this.breath(320, 0.9, 0.35, 0.09);
    for (let i = 0; i < 4; i += 1) setTimeout(() => this.breath(2600 + Math.random() * 1800, 6, 0.05, 0.035), 140 + i * 70 + Math.random() * 40);
  }

  boing() {
    this.tone('sine', [[0, 140], [0.08, 420], [0.33, 220]], 0.36, 0.32);
  }

  pop(pitch = 1) {
    this.tone('sine', [[0, 500 * pitch], [0.06, 1100 * pitch]], 0.09, 0.25);
  }

  tink() {
    this.tone('triangle', [[0, 2200], [0.04, 2100]], 0.06, 0.15);
  }

  squeak() {
    this.tone('square', [[0, 900], [0.05, 1500], [0.12, 1100]], 0.13, 0.08);
  }

  blip() {
    const f = PENTA[Math.floor(Math.random() * PENTA.length)];
    this.tone('triangle', [[0, f], [0.15, f * 0.99]], 0.18, 0.14);
  }

  // [напоминания] колокольчик: тон + «металлический» обертон ×2.76, быстрая атака, долгий хвост
  bell(f, at = 0, dur = 0.9, peak = 0.26) {
    if (!this.ready()) return;
    const t0 = this.ctx.currentTime + at;
    for (const [mul, k, len] of [[1, 1, 1], [2.76, 0.22, 0.45]]) {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f * mul, t0);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(peak * k, t0 + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur * len);
      osc.connect(g).connect(this.master);
      osc.start(t0);
      osc.stop(t0 + dur * len + 0.03);
    }
  }

  // напоминание — три ноты вверх
  chime() {
    this.bell(784, 0, 0.7);
    this.bell(988, 0.14, 0.7);
    this.bell(1318.5, 0.28, 1.2, 0.3);
  }

  // таймер — короткое «динь-динь»
  ding() {
    this.bell(1318.5, 0, 0.8, 0.3);
    this.bell(1760, 0.17, 1, 0.26);
  }

  // будильник ставили ради звука — звенит и при «Без звука» (на 3,5 с снимаем глушилку, потом возвращаем)
  force(name) {
    if (!this.muted && !this.forced) return this[name]?.();
    this.muted = false; // второй будильник в эти 3,5 с — продлеваем окно, а не обрываем его звон
    this.forced = true;
    if (this.ctx && this.master) {
      this.master.gain.cancelScheduledValues(this.ctx.currentTime);
      this.master.gain.setValueAtTime(this.volume, this.ctx.currentTime);
    }
    this[name]?.();
    clearTimeout(this.forceT);
    this.forceT = setTimeout(() => this.forced && this.setMuted(true), 3500);
  }

  // ребёнку ночью — один тихий звоночек
  softBell() {
    this.bell(880, 0, 1.2, 0.07);
  }

  // будильник — трижды «дзынь-дзынь»
  alarmBell() {
    for (let i = 0; i < 3; i += 1) {
      this.bell(1568, i * 0.42, 0.32, 0.26);
      this.bell(1318.5, i * 0.42 + 0.14, 0.32, 0.26);
    }
  }

  // короткий шумовой "выдох" (пф, ах) — тот же кольцевой буфер, что и у джетпака
  breath(freq, q, dur, peak) {
    if (!this.ready()) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime;
    this.ensureNoise();
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = q;
    bp.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(peak, t0 + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(bp).connect(g).connect(this.master);
    src.start(t0);
    src.stop(t0 + dur + 0.05);
  }

  ensureNoise() {
    if (this.noise) return;
    this.noise = this.ctx.createBuffer(1, this.ctx.sampleRate, this.ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < d.length; i += 1) d[i] = Math.random() * 2 - 1;
  }

  // ---- междометия к смене эмоции ----
  giggle() {
    [[900, 1150], [1000, 1250], [950, 1200]].forEach(([a, b], i) => {
      setTimeout(() => this.tone('triangle', [[0, a], [0.07, b]], 0.08, 0.14), i * 110);
    });
  }

  gasp() {
    this.breath(1800, 1.2, 0.16, 0.1);
    this.tone('sine', [[0, 400], [0.12, 900]], 0.14, 0.06);
  }

  hmm() {
    this.tone('sine', [[0, 262], [0.17, 250], [0.35, 238]], 0.38, 0.09);
  }

  aww(kind) {
    if (kind === 'love') this.tone('sine', [[0, 660], [0.3, 880]], 0.32, 0.09);
    else this.tone('sine', [[0, 700], [0.4, 450]], 0.42, 0.09);
  }

  huff() {
    this.breath(600, 0.9, 0.14, 0.13);
  }

  eep() {
    this.tone('square', [[0, 1200], [0.1, 900]], 0.11, 0.05);
  }

  heh() {
    this.tone('triangle', [[0, 700], [0.06, 690]], 0.07, 0.1);
    setTimeout(() => this.tone('triangle', [[0, 600], [0.06, 590]], 0.07, 0.1), 110);
  }

  // шипение джетпака: шум через полосовой фильтр с "проходом" частоты
  whoosh(sec = 1) {
    if (!this.ready()) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime;
    this.ensureNoise(); // один секундный буфер шума на всё время, крутится по кругу
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 0.8;
    bp.frequency.setValueAtTime(400, t0);
    bp.frequency.exponentialRampToValueAtTime(1600, t0 + sec * 0.3);
    bp.frequency.exponentialRampToValueAtTime(500, t0 + sec);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(0.15, t0 + 0.15);
    g.gain.setValueAtTime(0.15, t0 + sec * 0.85);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + sec);
    src.connect(bp).connect(g).connect(this.master);
    src.start(t0);
    src.stop(t0 + sec + 0.05);
  }

  // один слог «бла-бла»: мягкий писк с лёгким подъёмом высоты в начале — мультяшно, не робот
  blipVoice(freq, dur, offset = 0, vol = 1) {
    if (!this.ready()) return false;
    const ctx = this.ctx;
    const t = ctx.currentTime + offset;
    const end = t + dur;
    const o1 = ctx.createOscillator();
    const o2 = ctx.createOscillator();
    o1.type = 'triangle';
    o2.type = 'square';
    o1.frequency.setValueAtTime(freq * 1.08, t);
    o1.frequency.exponentialRampToValueAtTime(freq, t + dur * 0.5);
    o2.frequency.setValueAtTime(freq * 1.08, t);
    o2.frequency.exponentialRampToValueAtTime(freq, t + dur * 0.5);
    const mix = ctx.createGain();
    mix.gain.value = 0.25; // чуть «квадрата» для разборчивости
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = Math.min(6000, freq * 5);
    const env = ctx.createGain();
    const peak = 0.16 * vol;
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(peak, t + 0.008);
    env.gain.setValueAtTime(peak, t + dur * 0.55);
    env.gain.exponentialRampToValueAtTime(0.0001, end);
    o1.connect(lp);
    o2.connect(mix).connect(lp);
    // свой мини-канал: hushVoice() рвёт его, и уже запланированные слоги не доигрывают после «стоп»
    if (!this.voiceBus) {
      this.voiceBus = ctx.createGain();
      this.voiceBus.connect(this.master);
    }
    lp.connect(env).connect(this.voiceBus);
    o1.start(t);
    o2.start(t);
    o1.stop(end + 0.02);
    o2.stop(end + 0.02);
    return true;
  }

  hushVoice() {
    if (!this.voiceBus) return;
    try {
      this.voiceBus.gain.setValueAtTime(0, this.ctx.currentTime);
      this.voiceBus.disconnect();
    } catch {
      /* контекст уже закрыт */
    }
    this.voiceBus = null;
  }
}
