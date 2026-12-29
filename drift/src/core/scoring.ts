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
}

export function createScore(): ScoreState {
  return {
    total: 0, combo: 0, mult: 1, comboTime: 0, grace: 0, drifting: false, lastSign: 0,
    bestCombo: 0, maxAngle: 0, comboMaxAngle: 0, events: [], clipCooldown: new Map(),
  };
}

export const DRIFT_MIN_ANGLE = 10;
export const DRIFT_MIN_SPEED = 20; // км/ч
export const SPIN_ANGLE = 115;
const GRACE = 1.3;

export interface ScoreFrame {
  dt: number;
  angle: number; // град, абсолютный угол скольжения
  signedLat: number; // знак бокового скольжения
  speedKmh: number;
  zoneMul: number;
  weatherMul: number;
  impact: number; // м/с удара в этом кадре
}

export function bank(s: ScoreState): number {
  const gained = Math.round(s.combo * s.mult);
  if (gained > 0) {
    s.total += gained;
    s.bestCombo = Math.max(s.bestCombo, gained);
    s.events.push({ text: `+${gained.toLocaleString("ru-RU")}`, points: gained, kind: "good" });
  }
  s.maxAngle = Math.max(s.maxAngle, s.comboMaxAngle);
  s.comboMaxAngle = 0;
  s.combo = 0;
  s.mult = 1;
  s.comboTime = 0;
  return gained;
}

function lose(s: ScoreState, reason: string): void {
  if (s.combo > 0) s.events.push({ text: reason, points: -Math.round(s.combo * s.mult), kind: "bad" });
  s.combo = 0;
  s.comboMaxAngle = 0;
  s.mult = 1;
  s.comboTime = 0;
  s.grace = 0;
  s.drifting = false;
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
    const angleF = Math.min(Math.max(f.angle, DRIFT_MIN_ANGLE), 75) / 30;
    const speedF = Math.min(f.speedKmh, 160) / 60;
    s.combo += 120 * angleF * speedF * f.zoneMul * f.weatherMul * f.dt;
    s.mult = Math.min(5, 1 + Math.floor(s.comboTime / 2.5) * 0.5);
  } else {
    s.drifting = false;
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
