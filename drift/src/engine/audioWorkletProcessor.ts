// @ts-nocheck — файл намеренно на чистом JS: он же уходит строкой (?raw) в Blob URL
// и собирается Vite отдельным ассетом (?worker&url) для песочниц, где разрешены только свои файлы.
/* global AudioWorkletProcessor, registerProcessor, sampleRate */
/**
 * AudioWorklet-процессор мотора: импульсы сгорания по порядку работы цилиндров,
 * труба (гребенчатый фильтр с отражением открытого конца), «рашпиль», прострелы на сбросе,
 * второй выход — впуск и механика (клапаны, шестерни).
 */
class SSEngine extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      { name: "rpm", defaultValue: 900, minValue: 0, maxValue: 20000, automationRate: "k-rate" },
      { name: "throttle", defaultValue: 0, minValue: 0, maxValue: 1, automationRate: "k-rate" },
      { name: "cut", defaultValue: 0, minValue: 0, maxValue: 1, automationRate: "k-rate" },
      { name: "limiter", defaultValue: 0, minValue: 0, maxValue: 1, automationRate: "k-rate" },
      { name: "boost", defaultValue: 0, minValue: 0, maxValue: 2, automationRate: "k-rate" },
    ];
  }
  constructor() {
    super();
    this.sr = sampleRate;
    this.theta = 0;
    this.seed = 0x2545f491;
    this.cfg({
      cycleDeg: 720, sharp: 0.3, noise: 0.2, lope: 0.06, banks: 1, redline: 7000, idle: 900,
      pulses: [{ angle: 0, amp: 1, bank: 0 }, { angle: 180, amp: 1, bank: 0 }, { angle: 360, amp: 1, bank: 0 }, { angle: 540, amp: 1, bank: 0 }],
      ex: { combMs: 6, combG: 0.5, damp: 0.5, drive: 2, rasp: 0.2, pops: 0 },
    });
    this.rpmS = 900; this.thrS = 0; this.cutS = 0; this.boostS = 0;
    this.limPh = 0; this.liftT = 9; this.ivSmooth = 0;
    // буферы труб (по банку)
    this.buf = [new Float32Array(4096), new Float32Array(4096)];
    this.w = 0; this.lp = [0, 0];
    this.dcx = [0, 0]; this.dcy = [0, 0];
    this.inLp = 0; this.inLp2 = 0; this.env = 0; this.flow = 0;
    this.r1 = 0; this.r2 = 0; this.whPh = 0;
    // прострелы: до 6 одновременных
    this.ca = new Float32Array(6); this.cd = new Float32Array(6); this.cl = new Float32Array(6); this.cs = new Float32Array(6); this.ct = new Float32Array(6); this.ctp = new Float32Array(6);
    this.port.onmessage = (e) => {
      const m = e.data;
      if (m.type === "config") this.cfg(m);
      else if (m.type === "bang") this.crackle(Math.min(2, m.amount || 1), true);
      else if (m.type === "sleep") this.sleeping = !!m.on;
    };
  }
  cfg(m) {
    this.cycleDeg = m.cycleDeg; this.sharp = m.sharp; this.noiseAmt = m.noise; this.lope = m.lope;
    this.redline = m.redline || 7000; this.idle = m.idle || 900; this.banksN = m.banks || 1;
    const n = m.pulses.length;
    this.np = n;
    this.pa = new Float32Array(n); this.pamp = new Float32Array(n); this.pb = new Uint8Array(n);
    for (let i = 0; i < n; i++) { this.pa[i] = m.pulses[i].angle; this.pamp[i] = m.pulses[i].amp; this.pb[i] = m.pulses[i].bank; }
    this.e1 = new Float32Array(n); this.e2 = new Float32Array(n); this.d1 = new Float32Array(n); this.d2 = new Float32Array(n);
    this.ex = m.ex;
    const ms = Math.max(1, m.ex.combMs);
    this.D = [Math.min(4000, Math.round(ms * this.sr / 1000)), Math.min(4000, Math.round(ms * 1.17 * this.sr / 1000))];
  }
  rnd() {
    let x = this.seed | 0;
    x ^= x << 13; x ^= x >>> 17; x ^= x << 5;
    this.seed = x;
    return (x >>> 0) / 4294967296;
  }
  crackle(a, big) {
    let k = 0, mn = 1e9;
    for (let i = 0; i < 6; i++) if (this.ca[i] < mn) { mn = this.ca[i]; k = i; }
    const dur = big ? 0.03 + this.rnd() * 0.03 : 0.004 + this.rnd() * 0.014;
    this.ca[k] = a;
    this.cd[k] = Math.exp(-1 / (dur * this.sr));
    this.cl[k] = 0.25 + this.rnd() * 0.55;
    this.cs[k] = 0;
    // «бум»: низкий удар у крупных хлопков
    this.ct[k] = big ? a * 0.8 : a * 0.25;
    this.ctp[k] = 0;
  }
  trigger(i, rpm, thr, cutting) {
    const iv = (this.cycleDeg / this.np) / (6 * Math.max(60, rpm));
    const tau = Math.min(0.0016, Math.max(0.0003, this.sharp * iv * 0.7));
    this.d2[i] = Math.exp(-1 / (tau * this.sr));
    this.d1[i] = Math.exp(-1 / (tau * 0.3 * this.sr));
    const idleK = Math.max(0, Math.min(1, 1 - (rpm - this.idle) / 1400));
    const load = cutting ? 0.13 : 0.42 + 0.58 * thr;
    const jit = 1 + (this.rnd() * 2 - 1) * (0.035 + this.lope * idleK);
    const a = this.pamp[i] * load * jit * (1 + 0.5 * this.boostS * thr);
    this.e1[i] = a; this.e2[i] = a;
    // механика: удар клапанов возбуждает резонатор
    this.r1 += 0.07 + 0.3 * (rpm / this.redline) * (rpm / this.redline);
    // прострелы на сбросе/отсечке: несгоревшее топливо догорает в трубе — синхронно с выпуском
    const pops = this.ex.pops;
    if (pops > 0) {
      const rn = rpm / this.redline;
      const hot = Math.max(0, Math.min(1, (rn - 0.42) / 0.3));
      let ch = 0;
      if (cutting) ch = 0.35 * pops * (0.4 + 0.6 * hot);
      else if (thr < 0.12) ch = 0.13 * pops * hot * Math.exp(-this.liftT / 1.6);
      if (ch > 0 && this.rnd() < ch) this.crackle(0.5 + this.rnd() * 0.8 * pops, this.rnd() < 0.12 * pops);
    }
  }
  process(inputs, outputs, params) {
    const o0 = outputs[0][0];
    const o1 = outputs[1] ? outputs[1][0] : null;
    if (!o0) return true;
    // играют записи мотора: синтез спит (выходы уже нулевые), CPU телефона не тратится
    if (this.sleeping) return true;
    const N = o0.length, sr = this.sr;
    const tgtRpm = params.rpm[0], tgtThr = params.throttle[0], tgtCut = params.cut[0], lim = params.limiter[0];
    this.boostS += (params.boost[0] - this.boostS) * 0.05;
    const kS = 1 - Math.exp(-1 / (0.004 * sr));
    const ex = this.ex, g = ex.combG, damp = ex.damp, drive = ex.drive, rasp = ex.rasp + this.noiseAmt * 0.5;
    const dnorm = 1 / (drive / (1 + drive));
    const buf0 = this.buf[0], buf1 = this.buf[1];
    const D0 = this.D[0], D1 = this.D[1];
    const np = this.np, pa = this.pa, pb = this.pb, e1 = this.e1, e2 = this.e2, d1 = this.d1, d2 = this.d2;
    const redline = this.redline;
    // резонатор механики ~3.1 кГц
    const wr = 2 * Math.PI * 3100 / sr, rr = 0.985, c1 = 2 * rr * Math.cos(wr), c2 = -rr * rr;
    if (tgtThr > 0.25) this.liftT = 0; else this.liftT += N / sr;
    for (let s = 0; s < N; s++) {
      this.rpmS += (tgtRpm - this.rpmS) * kS;
      this.thrS += (tgtThr - this.thrS) * kS;
      this.cutS += (tgtCut - this.cutS) * 0.02;
      let rpm = this.rpmS;
      let cutting = this.cutS > 0.5;
      if (lim > 0.5) {
        // отсечка: зажигание рубится ~17 раз в секунду, обороты прыгают у красной зоны
        this.limPh += 17 / sr;
        if (this.limPh >= 1) this.limPh -= 1;
        if (this.limPh < 0.42) cutting = true;
        rpm *= 1 - 0.035 * this.limPh;
      }
      const thr = this.thrS;
      const prev = this.theta;
      let th = prev + 6 * rpm / sr;
      const wrap = th >= this.cycleDeg;
      if (wrap) th -= this.cycleDeg;
      this.theta = th;
      for (let i = 0; i < np; i++) {
        const a = pa[i];
        if (wrap ? (a > prev || a <= th) : (a > prev && a <= th)) this.trigger(i, rpm, thr, cutting);
      }
      // сумма импульсов по банкам
      let x0 = 0, x1 = 0, sum = 0;
      for (let i = 0; i < np; i++) {
        if (e2[i] !== 0) {
          const v = e2[i] - e1[i];
          e1[i] *= d1[i]; e2[i] *= d2[i];
          if (e2[i] < 1e-5) { e1[i] = 0; e2[i] = 0; }
          if (pb[i]) x1 += v; else x0 += v;
          sum += v;
        }
      }
      const nz = this.rnd() * 2 - 1;
      const nmod = 1 + rasp * nz;
      x0 *= nmod; x1 *= nmod;
      // поток газа: тихий непрерывный шум между вспышками (мотор никогда не «пропадает»)
      this.flow += 0.08 * (nz - this.flow);
      x0 += this.flow * (0.012 + 0.03 * thr) * (0.4 + rpm / redline);
      // прострелы
      let cr = 0;
      for (let k = 0; k < 6; k++) {
        if (this.ca[k] > 1e-4) {
          const n2 = this.rnd() * 2 - 1;
          this.cs[k] += this.cl[k] * (n2 * n2 * n2 * 3 - this.cs[k]);
          cr += this.cs[k] * this.ca[k];
          this.ca[k] *= this.cd[k];
        }
        if (this.ct[k] > 1e-4) {
          this.ctp[k] += 2 * Math.PI * 70 / sr;
          cr += Math.sin(this.ctp[k]) * this.ct[k];
          this.ct[k] *= 0.9985;
        }
      }
      x0 += cr;
      // труба: отражение от открытого конца с инверсией + демпфирование
      const w = this.w;
      const r0 = buf0[(w - D0) & 4095];
      this.lp[0] += damp * (r0 - this.lp[0]);
      const y0 = x0 - g * this.lp[0];
      buf0[w] = y0;
      let y = y0;
      if (this.banksN !== 1) {
        const r1 = buf1[(w - D1) & 4095];
        this.lp[1] += damp * (r1 - this.lp[1]);
        const y1 = x1 - g * this.lp[1];
        buf1[w] = y1;
        y += y1;
      }
      this.w = (w + 1) & 4095;
      // асимметричный перегруз — «рашпиль» прямотока
      const z = y * drive;
      let sh = z > 0 ? z / (1 + z) : z / (1 - 0.6 * z);
      sh *= dnorm;
      // DC-блок
      const dc = sh - this.dcx[0] + 0.995 * this.dcy[0];
      this.dcx[0] = sh; this.dcy[0] = dc;
      o0[s] = Number.isFinite(dc) ? dc * 0.5 : 0;
      if (!Number.isFinite(dc)) { this.dcx[0] = 0; this.dcy[0] = 0; this.lp[0] = 0; this.lp[1] = 0; buf0.fill(0); buf1.fill(0); }
      if (o1) {
        // впуск: пульсации + шум воздуха на газу, механика на высоких
        const rn = rpm / redline;
        this.env += (Math.abs(sum) - this.env) * 0.01;
        this.inLp += 0.12 * (sum - this.inLp);
        this.inLp2 += 0.12 * (this.inLp - this.inLp2);
        const roar = nz * (0.05 + thr) * (0.2 + rn * rn) * (0.5 + 3 * this.env);
        const rv = c1 * this.r1 + c2 * this.r2 + nz * 0.0015 * rn;
        this.r2 = this.r1; this.r1 = rv;
        this.whPh += 2 * Math.PI * (rpm / 60) * 19 / sr;
        if (this.whPh > 6.283185307) this.whPh -= 6.283185307;
        const whine = Math.sin(this.whPh) * 0.035 * rn * (0.3 + 0.7 * thr);
        const v1 = this.inLp2 * 0.6 + roar * 1.1 + rv * 0.2 + whine;
        const dc1 = v1 - this.dcx[1] + 0.995 * this.dcy[1];
        this.dcx[1] = v1; this.dcy[1] = dc1;
        o1[s] = Number.isFinite(dc1) ? Math.max(-1, Math.min(1, dc1)) : 0;
        if (!Number.isFinite(dc1)) { this.dcx[1] = 0; this.dcy[1] = 0; this.r1 = 0; this.r2 = 0; this.inLp = 0; this.inLp2 = 0; }
      }
    }
    return true;
  }
}
registerProcessor("ss-engine", SSEngine);
