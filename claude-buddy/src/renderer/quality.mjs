// [perf] адаптивное качество для компа: pixelRatio ступеньками (2 → 1.5 → 1.25 → 1) под фактический шаг кадра.
// Механизм — с телефона (mobile/app.js, quality), плюс то, чего на компе без этого нельзя:
//  - «нормальный» шаг кадра берём с экрана: на 100 Гц при потолке 60 к/с кадр идёт через vsync — 20 мс, а не 16.7;
//    без поправки 100-герцовый монитор выглядел бы «медленным» и терял бы качество зря. Норма — 20-й перцентиль
//    судимых шагов (окно 64 кадра), минимум за сессию, но не выше 21 мс: 30-Гц экран — не норма, его ловит проверка ниже;
//  - медленно: сглаженный шаг > max(22, 1.3 × нормы) 2.5 с подряд — ступенька вниз (двухсекундный рывок чужого процесса
//    качество не роняет); быстро: < max(18.5, 1.12 × нормы) дольше wait (8 с) — ступенька вверх. Гистерезис: если после шага
//    вверх за 5 с снова стало медленно — wait ×3 (до 10 мин), продержался 30 с — wait снова 8 с. Так слабое железо не «мигает»
//    резкостью каждые 16 с, а случайный рывок не запирает качество внизу навсегда (на телефоне wait только растёт);
//  - помогло ли: через 2 с после шага вниз шаг кадра должен стать лучше хотя бы на 12 %. Не стал — упираемся не в пиксели
//    (процессор, 30-Гц экран, чужая нагрузка): возвращаем как было и не трогаем 1, потом 2, 4 мин; три промаха — больше не пробуем.
// Чистая логика без DOM: шаг кадра даёт вызывающий (и сам решает, какие кадры судить).
export const QUALITY = { slowMs: 22, fastMs: 18.5, slowK: 1.3, fastK: 1.12, slowFor: 2500, waitMs: 8000, waitMax: 600000, upProbeMs: 5000, upOkMs: 30000, probeMs: 2000, helpK: 0.88, freezeMs: 60000, fails: 3, win: 64, baseMax: 21 };

export const qualitySteps = (dpr, cap = 2) => {
  const max = Math.min(dpr || 1, cap);
  return [max, ...[1.5, 1.25, 1].filter((s) => s < max - 0.01)];
};

export function makeQuality(dpr = 1, Q = QUALITY) {
  const q = { steps: qualitySteps(dpr), i: 0, ema: 0, base: 0, slow: 0, fast: 0, wait: Q.waitMs, frozen: 0, fails: 0, probe: null, upAt: -Infinity, buf: [], judged: 0, log: [] };
  const norm = () => q.base || 16.7;
  q.pr = () => q.steps[q.i];
  q.limits = () => ({ slow: Math.max(Q.slowMs, Q.slowK * norm()), fast: Math.max(Q.fastMs, Q.fastK * norm()) });
  q.reset = (d) => {
    Object.assign(q, { steps: qualitySteps(d), i: 0, ema: 0, slow: 0, fast: 0, wait: Q.waitMs, frozen: 0, fails: 0, probe: null, upAt: -Infinity });
    return q.pr();
  };
  const step = (di, why, now) => {
    q.log.push({ at: Math.round(now), from: q.pr(), to: q.steps[q.i + di], why, ema: +q.ema.toFixed(1), base: +norm().toFixed(1) });
    if (q.log.length > 20) q.log.shift();
    q.i += di;
    q.slow = q.fast = 0;
    q.ema = 0; // новая ступенька — меряем с чистого листа
    return q.pr();
  };
  // gap — шаг кадра (мс), который стоит судить; now — часы (мс). Вернёт новый pixelRatio или 0 (без изменений)
  q.tick = (gap, now) => {
    q.judged += 1;
    q.ema = q.ema ? q.ema + (gap - q.ema) * 0.15 : gap;
    q.buf.push(gap);
    if (q.buf.length >= Q.win) {
      const p20 = [...q.buf].sort((a, b) => a - b)[Math.floor(Q.win * 0.2)];
      q.base = Math.min(q.base || Infinity, Math.max(6, Math.min(Q.baseMax, p20)));
      q.buf.length = 0;
    }
    // проверка «помогло ли»
    if (q.probe && now - q.probe.at > Q.probeMs) {
      const before = q.probe.ema;
      q.probe = null;
      if (q.ema > before * Q.helpK) {
        q.fails += 1;
        q.frozen = q.fails >= Q.fails ? Infinity : now + Q.freezeMs * 2 ** (q.fails - 1);
        return step(-1, 'не помогло', now);
      }
    }
    const { slow, fast } = q.limits();
    if (q.ema > slow) {
      q.slow += gap;
      q.fast = 0;
    } else {
      q.slow = 0; // «медленно 2,5 с подряд» — подряд: редкие рывки между порогами не копятся
      if (q.ema < fast) q.fast += gap;
    }
    if (q.upAt > -Infinity && now - q.upAt > Q.upOkMs) {
      q.wait = Q.waitMs; // шаг вверх прижился — в следующий раз снова пробуем быстро
      q.upAt = -Infinity;
    }
    if (q.slow > Q.slowFor && q.i < q.steps.length - 1 && now >= q.frozen && !q.probe) {
      if (now - q.upAt < Q.upProbeMs + Q.slowFor) q.wait = Math.min(Q.waitMax, q.wait * 3); // только что поднимали — рано было
      q.upAt = -Infinity;
      q.probe = { at: now, ema: q.ema };
      return step(1, 'медленно', now);
    }
    if (q.fast > q.wait && q.i > 0) {
      q.upAt = now;
      return step(-1, 'быстро', now);
    }
    return 0;
  };
  return q;
}
