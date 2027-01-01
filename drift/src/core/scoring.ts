export interface ScoreEvent {
  text: string;
  points: number;
  kind: "good" | "bad" | "info";
}

export interface ScoreState {
  total: number;
  combo: number; // очки в текущей связке (ещё не в банке)
  mult: number;
  comboTime: number;
  grace: number;
  drifting: boolean;
  lastSign: number;
  bestCombo: number;
  /** Макс. угол среди ЗАСЧИТАННЫХ связок (для контрактов). Разворот/удар связку сжигают — их угол не считается. */
  maxAngle: number;
  /** Макс. угол текущей, ещё не забанкованной связки. */
  comboMaxAngle: number;
  events: ScoreEvent[];
  clipCooldown: Map<number, number>;
  /** длина текущей связки, м; лучшая длина за заезд */
  comboDist: number;
  bestDist: number;
  /** следующая отметка длины для бонуса, м */
  nextMilestone: number;
  /** бампер сейчас у стены (для HUD) и накопленное время «у стены» в связке */
  proxHot: boolean;
  proxTime: number;
  proxCooldown: number;
  /** время на большом угле в текущей связке (для «ЖЕСТЬ») */
  deepTime: number;
  deepShown: boolean;
  /** последнее повышение множителя (для звука/анимации): номер ступени */
  multStep: number;
}

export function createScore(): ScoreState {
  return {
    total: 0, combo: 0, mult: 1, comboTime: 0, grace: 0, drifting: false, lastSign: 0,
    bestCombo: 0, maxAngle: 0, comboMaxAngle: 0, events: [], clipCooldown: new Map(),
    comboDist: 0, bestDist: 0, nextMilestone: MILESTONE, proxHot: false, proxTime: 0, proxCooldown: 0, deepTime: 0, deepShown: false, multStep: 0,
  };
}

export const DRIFT_MIN_ANGLE = 10;
export const DRIFT_MIN_SPEED = 20; // км/ч
export const SPIN_ANGLE = 115;
const GRACE = 1.3;
/** Стена ближе этого (м) к заднему бамперу в заносе — бонус «у стены», до ×2 вплотную. */
export const PROX_RANGE = 1.6;
/** Каждые MILESTONE метров одной связки — бонус за длину. */
export const MILESTONE = 100;
/** Угол «ЖЕСТЬ» — держишь дольше DEEP_HOLD секунд. */
export const DEEP_ANGLE = 55;
const DEEP_HOLD = 0.8;

export interface ScoreFrame {
  dt: number;
  angle: number; // град, абсолютный угол скольжения
  signedLat: number; // знак бокового скольжения
  speedKmh: number;
  zoneMul: number;
  weatherMul: number;
  impact: number; // м/с удара в этом кадре
  /** расстояние от заднего бампера до ближайшей стены, м (Infinity — стен рядом нет) */
  proximity?: number;
}

export function bank(s: ScoreState): number {
  const gained = Math.round(s.combo * s.mult);
  if (gained > 0) {
    s.total += gained;
    s.bestCombo = Math.max(s.bestCombo, gained);
    s.events.push({ text: `+${gained.toLocaleString("ru-RU")}`, points: gained, kind: "good" });
  }
  s.maxAngle = Math.max(s.maxAngle, s.comboMaxAngle);
  s.bestDist = Math.max(s.bestDist, s.comboDist);
  resetCombo(s);
  return gained;
}

function resetCombo(s: ScoreState): void {
  s.comboMaxAngle = 0;
  s.combo = 0;
  s.mult = 1;
  s.comboTime = 0;
  s.comboDist = 0;
  s.nextMilestone = MILESTONE;
  s.proxTime = 0;
  s.deepTime = 0;
  s.deepShown = false;
  s.multStep = 0;
}

function lose(s: ScoreState, reason: string): void {
  if (s.combo > 0) s.events.push({ text: reason, points: -Math.round(s.combo * s.mult), kind: "bad" });
  resetCombo(s);
  s.grace = 0;
  s.drifting = false;
  s.proxHot = false;
}

export function updateScore(s: ScoreState, f: ScoreFrame): void {
  if (f.impact > 4 && (s.combo > 0 || s.drifting)) {
    lose(s, "ВРЕЗАЛСЯ — связка сгорела");
    return;
  }
  if (f.angle > SPIN_ANGLE && f.speedKmh > 10) {
    if (s.combo > 0) lose(s, "РАЗВОРОТ");
    // угол разворота (и всей сгоревшей связки до него) в «макс. угол» не идёт: 60°+ «Угол-Про» не берётся кручением
    s.comboMaxAngle = 0;
    return;
  }
  const drifting = f.angle >= DRIFT_MIN_ANGLE && f.speedKmh >= DRIFT_MIN_SPEED;
  if (drifting) {
    s.comboMaxAngle = Math.max(s.comboMaxAngle, f.angle);
    const sign = Math.sign(f.signedLat);
    if (s.drifting && s.lastSign !== 0 && sign !== s.lastSign && s.combo > 200) {
      s.combo += 350;
      s.events.push({ text: "ПЕРЕКЛАДКА +350", points: 350, kind: "info" });
    }
    // перекладка через прямую — тоже только из настоящей связки (BUG-03: иначе «виляние» фармит +350 за взмах)
    if (!s.drifting && s.grace > 0 && sign !== s.lastSign && s.lastSign !== 0 && s.combo > 200) {
      s.combo += 350;
      s.events.push({ text: "ПЕРЕКЛАДКА +350", points: 350, kind: "info" });
    }
    s.lastSign = sign;
    s.drifting = true;
    s.grace = GRACE;
    s.comboTime += f.dt;
    s.comboDist += (f.speedKmh / 3.6) * f.dt;
    const angleF = Math.min(Math.max(f.angle, DRIFT_MIN_ANGLE), 75) / 30;
    const speedF = Math.min(f.speedKmh, 160) / 60;
    // у стены: чем ближе задний бампер, тем жирнее (вплотную — ×2)
    const prox = f.proximity ?? Infinity;
    const proxK = prox < PROX_RANGE ? 1 + (PROX_RANGE - Math.max(0, prox)) / PROX_RANGE : 1;
    s.proxCooldown -= f.dt;
    if (proxK > 1) {
      s.proxTime += f.dt;
      if (!s.proxHot && s.proxCooldown <= 0) {
        s.events.push({ text: prox < 0.6 ? "ВПРИТИРКУ К СТЕНЕ!" : "У СТЕНЫ ×2", points: 0, kind: "info" });
        s.proxCooldown = 2.5;
      }
    }
    s.proxHot = proxK > 1;
    s.combo += 120 * angleF * speedF * proxK * f.zoneMul * f.weatherMul * f.dt;
    // большой угол, удержанный дольше DEEP_HOLD
    if (f.angle >= DEEP_ANGLE) {
      s.deepTime += f.dt;
      if (!s.deepShown && s.deepTime >= DEEP_HOLD) {
        s.deepShown = true;
        const pts = Math.round(400 * f.weatherMul);
        s.combo += pts;
        s.events.push({ text: `ЖЕСТЬ ${Math.round(f.angle)}° +${pts}`, points: pts, kind: "info" });
      }
    }
    // длина связки: каждые 100 м — бонус, растущий с каждой отметкой
    if (s.comboDist >= s.nextMilestone) {
      const k = s.nextMilestone / MILESTONE;
      const pts = Math.round(150 * k * f.weatherMul);
      s.combo += pts;
      s.events.push({ text: `${s.nextMilestone} м! +${pts}`, points: pts, kind: "info" });
      s.nextMilestone += MILESTONE;
    }
    s.mult = Math.min(5, 1 + Math.floor(s.comboTime / 2.5) * 0.5);
    s.multStep = Math.round((s.mult - 1) * 2);
  } else {
    s.drifting = false;
    s.proxHot = false;
    if (s.combo > 0) {
      s.grace -= f.dt;
      if (s.grace <= 0) bank(s);
    }
  }
}

export function clipBonus(s: ScoreState, id: number, now: number, weatherMul: number): void {
  const last = s.clipCooldown.get(id) ?? -100;
  if (now - last < 6 || !s.drifting) return;
  s.clipCooldown.set(id, now);
  const pts = Math.round(500 * weatherMul);
  s.combo += pts;
  s.events.push({ text: `КЛИППИНГ +${pts}`, points: pts, kind: "info" });
}

export function grade(score: number): string {
  if (score >= 120000) return "SSS";
  if (score >= 80000) return "SS";
  if (score >= 50000) return "S";
  if (score >= 30000) return "A";
  if (score >= 15000) return "B";
  if (score >= 6000) return "C";
  return "D";
}
