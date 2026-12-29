/**
 * Динамическое разрешение: держит 60 к/с, двигая масштаб рендера в [min, max].
 * Меряем интервал между кадрами (rAF) — на 60-Гц экране он упирается в vsync,
 * поэтому повышаем масштаб только когда кадры стабильно укладываются в бюджет,
 * а понижаем быстро при просадке. Шаг квантован (0.05), смена не чаще раза в 0.75 с —
 * пересоздание буферов не дёргается каждый кадр.
 */
export class DynamicResolution {
  scale = 1;
  enabled = true;
  /** Целевой бюджет кадра, мс (60 к/с). */
  targetMs = 1000 / 60;
  private ema = 16.7;
  private sinceChange = 0;
  private goodTime = 0;
  private last = 0;

  constructor(public min = 0.7, public max = 1) {
    this.scale = max;
  }

  setRange(min: number, max: number): void {
    this.min = min;
    this.max = max;
    this.scale = Math.min(max, Math.max(min, this.scale));
  }

  /** Вызывать раз в кадр с performance.now(). Возвращает true, если масштаб изменился. */
  frame(now: number): boolean {
    if (!this.last) {
      this.last = now;
      return false;
    }
    const dt = Math.min(250, now - this.last);
    this.last = now;
    if (!this.enabled || document.hidden) return false;
    this.ema += (dt - this.ema) * 0.08;
    this.sinceChange += dt;
    // запас: 60 Гц-кадр с джиттером vsync = 16.7±1 мс — считаем «хорошим»
    if (this.ema < this.targetMs * 1.06) this.goodTime += dt;
    else this.goodTime = 0;
    if (this.sinceChange < 750) return false;
    let next = this.scale;
    if (this.ema > this.targetMs * 1.2) next = this.scale - (this.ema > this.targetMs * 1.6 ? 0.1 : 0.05);
    else if (this.goodTime > 2000) next = this.scale + 0.05;
    next = Math.round(Math.min(this.max, Math.max(this.min, next)) * 20) / 20;
    if (next === this.scale) return false;
    this.scale = next;
    this.sinceChange = 0;
    this.goodTime = 0;
    return true;
  }

  get frameMs(): number {
    return this.ema;
  }
}
