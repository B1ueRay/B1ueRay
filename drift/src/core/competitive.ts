/**
 * Соревновательные режимы в духе Rocket League: обычный подбор, рейтинг 1×1 и 2×2,
 * командный трейн 3×3, турниры, сезоны и таблицы лидеров по трассам.
 *
 * Это ОФЛАЙН-прототип: соперники — боты, чья сила выводится из рейтинга
 * (абсолютная шкала, не подстраивается под игрока). Онлайн-версия
 * (тандемы, сервера, анти-чит) описана в docs/MULTIPLAYER.md.
 */
import type { PiClass } from "./events";
import type { WeatherId } from "../data/world";
import { mulberry32, parseSeed, periodSeed } from "../data/mapGen";

export type PlaylistId = "casual" | "duel" | "doubles" | "train" | "cup";

export interface Playlist {
  id: PlaylistId;
  name: string;
  short: string;
  desc: string;
  ranked: boolean;
  teamSize: 1 | 2 | 3;
  teams: number; // команд в матче (для лобби — участников)
  duration: number; // секунд на заезд
  map: "random" | "weekly";
  weatherPool: WeatherId[];
}

export const PLAYLISTS: Playlist[] = [
  { id: "casual", name: "Обычный подбор", short: "Лобби до 8", desc: "Без рейтинга. Восемь водил, случайный район, кто больше набьёт за 2 минуты. Разогрев и тест тюна.", ranked: false, teamSize: 1, teams: 8, duration: 120, map: "random", weatherPool: ["clear", "overcast", "night", "rain", "fog"] },
  { id: "duel", name: "Рейтинг 1×1 · Дуэль", short: "1×1", desc: "Один на один, одна карта недели, одинаковая погода. Онлайн это будет тандем лид/чейз; в прототипе — дуэль по очкам против призрака.", ranked: true, teamSize: 1, teams: 2, duration: 90, map: "weekly", weatherPool: ["clear", "overcast", "night"] },
  { id: "doubles", name: "Рейтинг 2×2 · Пары", short: "2×2", desc: "Очки команды складываются. Твой напарник — бот твоего уровня. Слабое звено тянет всех: катай чисто.", ranked: true, teamSize: 2, teams: 2, duration: 90, map: "weekly", weatherPool: ["clear", "overcast", "rain", "night"] },
  { id: "train", name: "Трейн 3×3", short: "3×3", desc: "Командный режим без рейтинга: три на три, сумма очков. Онлайн — паровозик в одном заезде с бонусом за близость.", ranked: false, teamSize: 3, teams: 2, duration: 90, map: "random", weatherPool: ["clear", "night", "nightRain", "snow"] },
  { id: "cup", name: "Турнир выходного дня", short: "Кубок 8", desc: "Сетка на 8: четвертьфинал, полуфинал, финал. Вылетел — всё. Победителю титул сезона и приз.", ranked: false, teamSize: 1, teams: 8, duration: 90, map: "weekly", weatherPool: ["clear", "overcast", "night"] },
];

export const playlistById = (id: PlaylistId): Playlist => PLAYLISTS.find((p) => p.id === id)!;

// ---------------- Ранги ----------------
export const TIERS = ["Сток", "Ручник", "Перекладка", "Клиппер", "Дымарь", "Фулл-лок", "Мастер тандема"] as const;
export const TIER_COLORS = ["#9c7a5b", "#a9b4c2", "#e0b000", "#3dd6ff", "#7a5cff", "#ff3d8b", "#ff7a1a"];
const RANK_FLOOR = 810;
const RANK_STEP = 55; // одна ступень (дивизион); «Легенда» с 1965 — см. docs/MULTIPLAYER.md
export const PLACEMENT_GAMES = 5;

export function rankOf(rating: number, games: number): { label: string; tier: number; div: number; color: string; progress: number } {
  if (games < PLACEMENT_GAMES) return { label: `Калибровка ${games}/${PLACEMENT_GAMES}`, tier: -1, div: 0, color: "#8a8f98", progress: games / PLACEMENT_GAMES };
  const steps = TIERS.length * 3;
  const x = (rating - RANK_FLOOR) / RANK_STEP;
  if (x >= steps) return { label: "Легенда Синдиката", tier: TIERS.length, div: 0, color: "#ffd84a", progress: 1 };
  const idx = Math.max(0, Math.floor(x));
  const tier = Math.floor(idx / 3);
  const div = (idx % 3) + 1;
  return { label: `${TIERS[tier]} ${"I".repeat(div)}`, tier, div, color: TIER_COLORS[tier], progress: Math.max(0, x - idx) };
}

// ---------------- Glicko-2 (Glickman, 2012) ----------------
export interface Rating {
  r: number; // рейтинг (шкала Glicko, 1500 — средний)
  rd: number; // неопределённость
  vol: number; // волатильность
  games: number;
  wins: number;
  peak: number;
}
export const newRating = (): Rating => ({ r: 1500, rd: 350, vol: 0.06, games: 0, wins: 0, peak: 1500 });

const SCALE = 173.7178;
const TAU = 0.5;
const g = (phi: number) => 1 / Math.sqrt(1 + (3 * phi * phi) / (Math.PI * Math.PI));
const E = (mu: number, muj: number, phij: number) => 1 / (1 + Math.exp(-g(phij) * (mu - muj)));

/** Один рейтинговый период: результаты против нескольких соперников (s: 1 победа, 0.5 ничья, 0 поражение). */
export function glicko2(p: Rating, results: { r: number; rd: number; s: number }[]): Rating {
  const mu = (p.r - 1500) / SCALE;
  const phi = p.rd / SCALE;
  if (!results.length) {
    const phiStar = Math.sqrt(phi * phi + p.vol * p.vol);
    return { ...p, rd: Math.min(350, phiStar * SCALE) };
  }
  let vInv = 0;
  let dSum = 0;
  for (const o of results) {
    const muj = (o.r - 1500) / SCALE;
    const phij = o.rd / SCALE;
    const e = E(mu, muj, phij);
    vInv += g(phij) ** 2 * e * (1 - e);
    dSum += g(phij) * (o.s - e);
  }
  const v = 1 / vInv;
  const delta = v * dSum;
  // новая волатильность (метод Иллинойса)
  const a = Math.log(p.vol * p.vol);
  const f = (x: number) => (Math.exp(x) * (delta * delta - phi * phi - v - Math.exp(x))) / (2 * (phi * phi + v + Math.exp(x)) ** 2) - (x - a) / (TAU * TAU);
  let A = a;
  let B: number;
  if (delta * delta > phi * phi + v) B = Math.log(delta * delta - phi * phi - v);
  else {
    let k = 1;
    while (f(a - k * TAU) < 0) k++;
    B = a - k * TAU;
  }
  let fA = f(A);
  let fB = f(B);
  for (let i = 0; i < 100 && Math.abs(B - A) > 1e-6; i++) {
    const C = A + ((A - B) * fA) / (fB - fA);
    const fC = f(C);
    if (fC * fB <= 0) { A = B; fA = fB; } else fA /= 2;
    B = C;
    fB = fC;
  }
  const vol = Math.exp(A / 2);
  const phiStar = Math.sqrt(phi * phi + vol * vol);
  const phiNew = 1 / Math.sqrt(1 / (phiStar * phiStar) + 1 / v);
  const muNew = mu + phiNew * phiNew * dSum;
  const r = muNew * SCALE + 1500;
  return { ...p, r, rd: Math.max(30, phiNew * SCALE), vol, peak: Math.max(p.peak, r) };
}

/** Вероятность победы A над B (для симуляции чужих матчей в сетке). */
export function winProb(a: { r: number; rd: number }, b: { r: number; rd: number }): number {
  const phi = Math.sqrt(a.rd ** 2 + b.rd ** 2) / SCALE;
  return E((a.r - 1500) / SCALE, (b.r - 1500) / SCALE, phi);
}

// ---------------- Боты ----------------
const FIRST = ["Jake", "Tomasz", "Lena", "Marco", "Sven", "Chloe", "Diego", "Aiko", "Liam", "Nina", "Kuba", "Ravi", "Elsa", "Matteo", "Owen", "Zoe", "Lukas", "Iris", "Mateo", "Freya"];
const TAG = ["Smokey", "Clutch", "Apex", "Wingman", "Ratchet", "Sideways", "Ghost", "Brakeless", "Boost", "Kerb", "Tandem", "Feint", "Lockout", "Torque", "Shifty"];
const CITY = ["Long Beach", "Warsaw", "Riga", "Turin", "Gothenburg", "Lyon", "Phoenix", "Leeds", "Austin", "Prague", "Munich", "Dublin", "Orlando", "Rotterdam", "Seattle"];

export interface Bot {
  name: string;
  city: string;
  r: number;
  rd: number;
  bot: true;
}

export function makeBots(seed: number, n: number, around: number, spread = 120): Bot[] {
  const rnd = mulberry32(seed);
  const out: Bot[] = [];
  const names = new Set<string>();
  while (out.length < n) {
    const name = `${FIRST[Math.floor(rnd() * FIRST.length)]} «${TAG[Math.floor(rnd() * TAG.length)]}»`;
    if (names.has(name)) continue;
    names.add(name);
    // сумма трёх равномерных ≈ нормальное
    const z = (rnd() + rnd() + rnd() - 1.5) * 2;
    out.push({ name, city: CITY[Math.floor(rnd() * CITY.length)], r: Math.round(around + z * spread), rd: 60 + rnd() * 40, bot: true });
  }
  return out;
}

/** Очки в секунду на рейтинге 1500 (средний водила) для класса. Абсолютная шкала. */
/**
 * Калибровка по симуляции scoring.ts (QA): из-за множителя связок ×5 очки растут
 * экспоненциально от мастерства. Новичок с одиночными заносами ≈ 3k за 90 с,
 * связки в окне грейса ≈ 60–80k. Поэтому шкала экспоненциальная: ×2.2 каждые 200 рейтинга.
 * Рейтинг 1500 в классе D ≈ 20k за 90 с; 1200 ≈ 6k; «Легенда» (1965) ≈ 125k.
 * TODO: перекалибровать по телеметрии плейтестов.
 */
export const BASE_SPS = 220;
export const SCORE_GROWTH = 2.2;
export const CLASS_MUL: Record<PiClass, number> = { D: 1, C: 1.15, B: 1.3, A: 1.45, S: 1.6 };

export function botScore(bot: { r: number }, cls: PiClass, duration: number, weatherMul: number, rnd: () => number): number {
  const base = BASE_SPS * CLASS_MUL[cls] * duration * weatherMul * Math.pow(SCORE_GROWTH, (bot.r - 1500) / 200);
  const noise = 1 + (rnd() + rnd() + rnd() - 1.5) * 0.18;
  const crash = rnd() < 0.07 ? 0.55 : 1; // иногда и боты бьются
  return Math.max(0, Math.round(base * noise * crash));
}

/** Обратная функция: какой рейтинг «показал» игрок своим результатом (для подсказок). */
export function performanceRating(score: number, cls: PiClass, duration: number, weatherMul: number): number {
  const base = BASE_SPS * CLASS_MUL[cls] * duration * weatherMul;
  return Math.round(1500 + (200 * Math.log(Math.max(1, score) / base)) / Math.log(SCORE_GROWTH));
}

// ---------------- Состояние игрока ----------------
export interface CupState {
  id: string;
  seed: number;
  round: number; // 0 — четвертьфинал, 1 — полуфинал, 2 — финал
  bracket: { name: string; r: number; rd: number; bot: boolean }[]; // 8 участников в порядке сетки
  alive: boolean[];
  history: { round: number; a: string; b: string; sa: number; sb: number; winner: string }[];
  done: boolean;
  place?: number;
  /** Призовой ли турнир (один на игровую неделю). undefined — турнир из старого сейва, считаем призовым. */
  paid?: boolean;
}

export interface LbEntry {
  name: string;
  value: number; // очки или время
  car: string;
  date: string;
  me?: boolean;
}

export interface CompState {
  season: number;
  ratings: Partial<Record<PlaylistId, Rating>>;
  history: { pl: PlaylistId; date: string; result: string; delta: number; score: number }[];
  cup: CupState | null;
  titles: string[];
  boards: Record<string, LbEntry[]>; // ключ трассы → личные результаты
  /** Игровая неделя (`cupWeek`), в которую уже стартовал призовой турнир. */
  paidCupWeek?: number;
}

export const newComp = (): CompState => ({ season: seasonOf(new Date()), ratings: {}, history: [], cup: null, titles: [], boards: {} });

/** Сезоны по 10 недель: мягкий сброс рейтинга к среднему, без FOMO-наград за ежедневные входы. */
export function seasonOf(d: Date): number {
  const week = Math.floor((Math.floor(d.getTime() / 86400000) + 3) / 7);
  return Math.floor(week / 10) - 290;
}

export function ratingFor(c: CompState, pl: PlaylistId): Rating {
  return (c.ratings[pl] ??= newRating());
}

/** Начало нового сезона: рейтинг сжимается к 1500 на 30%, неопределённость растёт. */
export function rolloverSeason(c: CompState, now: Date): boolean {
  const s = seasonOf(now);
  if (s === c.season) return false;
  for (const k of Object.keys(c.ratings) as PlaylistId[]) {
    const r = c.ratings[k]!;
    c.ratings[k] = { ...r, r: 1500 + (r.r - 1500) * 0.7, rd: Math.max(r.rd, 120), games: Math.min(r.games, PLACEMENT_GAMES - 2) };
  }
  c.season = s;
  return true;
}

// ---------------- Матч ----------------
export interface MatchSetup {
  playlist: PlaylistId;
  seed: number; // сид карты
  weather: WeatherId;
  matchSeed: number;
  teammates: Bot[];
  opponents: Bot[][]; // команды соперников (в лобби — по одному)
}

export function mapSeedFor(pl: Playlist, now: Date): number {
  return pl.map === "weekly" ? periodSeed("week", now) : Math.floor(Math.random() * 2176782336);
}

export function setupMatch(c: CompState, plId: PlaylistId, now: Date, rnd = Math.random): MatchSetup {
  const pl = playlistById(plId);
  const me = ratingFor(c, plId);
  const matchSeed = Math.floor(rnd() * 2 ** 31);
  // на калибровке соперники мягче: новичок не должен слить все 5 игр подряд
  const around = me.games < PLACEMENT_GAMES ? Math.min(me.r, 1200 + me.games * 60) : me.r;
  const pool = makeBots(matchSeed, pl.teamSize * pl.teams, around, plId === "casual" ? 220 : 90);
  const teammates = pool.splice(0, pl.teamSize - 1);
  const opponents: Bot[][] = [];
  while (pool.length >= pl.teamSize && opponents.length < pl.teams - 1) opponents.push(pool.splice(0, pl.teamSize));
  const wr = mulberry32(matchSeed ^ 0x5bd1e995);
  return { playlist: plId, seed: mapSeedFor(pl, now), weather: pl.weatherPool[Math.floor(wr() * pl.weatherPool.length)], matchSeed, teammates, opponents };
}

export interface MatchOutcome {
  title: string;
  win: boolean;
  place: number;
  delta: number;
  before: Rating;
  after: Rating;
  table: { team: number; name: string; score: number; me?: boolean; bot?: boolean }[];
  teamScores: number[];
  cash: number;
  rep: number;
}

/** forfeit — игрок вышел до конца заезда: поражение без награды. */
export function resolveMatch(c: CompState, m: MatchSetup, myScore: number, cls: PiClass, weatherMul: number, now: Date, forfeit = false): MatchOutcome {
  const pl = playlistById(m.playlist);
  const rnd = mulberry32(m.matchSeed ^ 0x2545f491);
  const table: MatchOutcome["table"] = [{ team: 0, name: "Ты", score: Math.round(myScore), me: true }];
  for (const b of m.teammates) table.push({ team: 0, name: b.name, score: botScore(b, cls, pl.duration, weatherMul, rnd), bot: true });
  m.opponents.forEach((team, i) => team.forEach((b) => table.push({ team: i + 1, name: b.name, score: botScore(b, cls, pl.duration, weatherMul, rnd), bot: true })));
  const teamScores = Array.from({ length: m.opponents.length + 1 }, (_, t) => table.filter((x) => x.team === t).reduce((s, x) => s + x.score, 0));
  const place = forfeit ? m.opponents.length + 1 : 1 + teamScores.slice(1).filter((s) => s > teamScores[0]).length;
  const win = !forfeit && place === 1;
  const before = { ...ratingFor(c, m.playlist) };
  let results: { r: number; rd: number; s: number }[];
  if (pl.teams > 2) {
    // лобби: попарно против каждого
    results = m.opponents.map((t, i) => ({ r: t[0].r, rd: t[0].rd, s: forfeit ? 0 : teamScores[0] > teamScores[i + 1] ? 1 : teamScores[0] === teamScores[i + 1] ? 0.5 : 0 }));
  } else {
    // команды: против «составного» соперника (средний рейтинг команды)
    const t = m.opponents[0];
    const r = t.reduce((s, b) => s + b.r, 0) / t.length;
    const rd = Math.sqrt(t.reduce((s, b) => s + b.rd ** 2, 0) / t.length);
    results = [{ r, rd, s: win ? 1 : !forfeit && teamScores[0] === teamScores[1] ? 0.5 : 0 }];
  }
  let after = glicko2(before, results);
  after = { ...after, games: before.games + 1, wins: before.wins + (win ? 1 : 0) };
  c.ratings[m.playlist] = after;
  const delta = Math.round(after.r - before.r);
  // награда привязана к результату (как обычный заезд: score/35) плюс бонус за победу — без «зарплаты за вход»
  const cash = forfeit ? 0 : Math.round(myScore / 35 + (win ? 600 : 0) + (pl.ranked && win ? 200 : 0));
  const rep = forfeit ? 0 : Math.round(myScore / 180 + (win ? 40 : 0) * (pl.ranked ? 1.5 : 1));
  const title = forfeit ? "Сдался — поражение" : pl.teams > 2 ? `${place} место из ${pl.teams}` : win ? "Победа" : teamScores[0] === teamScores[1] ? "Ничья" : "Поражение";
  c.history.unshift({ pl: m.playlist, date: now.toISOString(), result: title, delta: pl.ranked ? delta : 0, score: Math.round(myScore) });
  c.history.length = Math.min(c.history.length, 30);
  table.sort((a, b) => b.score - a.score);
  return { title, win, place, delta, before, after, table, teamScores, cash, rep };
}

export type MatchCtx =
  | { kind: "match"; setup: MatchSetup }
  | { kind: "cup" }
  | { kind: "board"; track: Track; key: string };

// ---------------- Турнир ----------------
/** Игровая неделя для лимита призовых турниров: 7 игровых дней (`gameDay`, день сменяется по действиям, не по реальному времени). */
export const CUP_WEEK_DAYS = 7;
export const cupWeek = (gameDay: number): number => Math.floor((Math.max(1, gameDay) - 1) / CUP_WEEK_DAYS);

/** Можно ли в игровой день `gameDay` начать призовой турнир. */
export function paidCupAvailable(c: CompState, gameDay: number): boolean {
  return c.paidCupWeek === undefined || c.paidCupWeek < cupWeek(gameDay);
}

/** Первый игровой день, когда снова будет призовой турнир. */
export function nextPaidCupDay(c: CompState, gameDay: number): number {
  return paidCupAvailable(c, gameDay) ? gameDay : (cupWeek(gameDay) + 1) * CUP_WEEK_DAYS + 1;
}

/**
 * Новый турнир. Призовой — только первый за игровую неделю (`gameDay` — игровой календарь сейва):
 * остальные идут в рейтинг кубка, но без денег и REP (анти-фарм).
 */
export function startCup(c: CompState, now: Date, gameDay: number): CupState {
  const paid = paidCupAvailable(c, gameDay);
  if (paid) c.paidCupWeek = cupWeek(gameDay);
  const own = ratingFor(c, "cup");
  const duel = ratingFor(c, "duel");
  const me = own.games >= 3 ? own : duel.games >= PLACEMENT_GAMES ? duel : { ...own, r: Math.min(own.r, 1250) };
  const seed = periodSeed("week", now) ^ Math.floor(Math.random() * 1e6);
  const bots = makeBots(seed, 7, me.r, 110).sort((a, b) => b.r - a.r);
  // классический посев: 1–8, 4–5, 3–6, 2–7; игрок — на месте по своему рейтингу
  const field = [...bots.map((b) => ({ name: b.name, r: b.r, rd: b.rd, bot: true })), { name: "Ты", r: me.r, rd: me.rd, bot: false }].sort((a, b) => b.r - a.r);
  const order = [0, 7, 3, 4, 2, 5, 1, 6].map((i) => field[i]);
  c.cup = { id: `cup-${seasonOf(now)}-${seed}`, seed, round: 0, bracket: order, alive: order.map(() => true), history: [], done: false, paid };
  return c.cup;
}

/** Пары текущего раунда: индексы в bracket. */
export function cupPairs(cup: CupState): [number, number][] {
  const alive = cup.bracket.map((_, i) => i).filter((i) => cup.alive[i]);
  const pairs: [number, number][] = [];
  for (let i = 0; i + 1 < alive.length; i += 2) pairs.push([alive[i], alive[i + 1]]);
  return pairs;
}

export function playCupRound(cup: CupState, myScore: number, cls: PiClass, weatherMul: number, duration: number): { won: boolean; opp: string; oppScore: number; oppR: number; oppRd: number } {
  const rnd = mulberry32(cup.seed + cup.round * 977);
  let mine = { won: false, opp: "", oppScore: 0, oppR: 1500, oppRd: 100 };
  for (const [a, b] of cupPairs(cup)) {
    const A = cup.bracket[a];
    const B = cup.bracket[b];
    const sa = A.bot ? botScore(A, cls, duration, weatherMul, rnd) : Math.round(myScore);
    const sb = B.bot ? botScore(B, cls, duration, weatherMul, rnd) : Math.round(myScore);
    const aWins = sa > sb || (sa === sb && rnd() < 0.5);
    cup.alive[aWins ? b : a] = false;
    cup.history.push({ round: cup.round, a: A.name, b: B.name, sa, sb, winner: aWins ? A.name : B.name });
    if (!A.bot || !B.bot) mine = { won: !A.bot ? aWins : !aWins, opp: !A.bot ? B.name : A.name, oppScore: !A.bot ? sb : sa, oppR: !A.bot ? B.r : A.r, oppRd: !A.bot ? B.rd : A.rd };
  }
  const meIdx = cup.bracket.findIndex((x) => !x.bot);
  if (!cup.alive[meIdx] && cup.place === undefined) cup.place = [5, 3, 2][cup.round];
  cup.round++;
  if (cup.round >= 3 || !cup.alive[meIdx]) {
    // добиваем сетку без игрока, чтобы показать чемпиона
    while (cup.round < 3) {
      const r2 = mulberry32(cup.seed + cup.round * 977);
      for (const [a, b] of cupPairs(cup)) {
        const pa = winProb(cup.bracket[a], cup.bracket[b]);
        const aWins = r2() < pa;
        cup.alive[aWins ? b : a] = false;
        cup.history.push({ round: cup.round, a: cup.bracket[a].name, b: cup.bracket[b].name, sa: 0, sb: 0, winner: aWins ? cup.bracket[a].name : cup.bracket[b].name });
      }
      cup.round++;
    }
    if (cup.place === undefined) cup.place = 1;
    cup.done = true;
  }
  return mine;
}

/** Призы призового турнира по месту. Вылет в четвертьфинале (5–8) — без приза: иначе проигрыш с 0 очков фармился бесконечно. */
export const CUP_PRIZES: Record<number, { cash: number; rep: number; title?: string }> = {
  1: { cash: 12000, rep: 600, title: "Чемпион кубка" },
  2: { cash: 6000, rep: 300 },
  3: { cash: 3000, rep: 160 },
  5: { cash: 0, rep: 0 },
};

/** Итоговый приз законченного турнира: сдался — ничего; непризовой турнир — только титул (рейтинг считается отдельно). */
export function cupPrize(cup: CupState, forfeit: boolean): { cash: number; rep: number; title?: string; paid: boolean } {
  const paid = cup.paid !== false;
  if (!cup.done || forfeit || cup.place === undefined) return { cash: 0, rep: 0, paid };
  const p = CUP_PRIZES[cup.place] ?? { cash: 0, rep: 0 };
  return paid ? { ...p, paid } : { cash: 0, rep: 0, title: p.title, paid };
}

// ---------------- Таблицы лидеров ----------------
export interface Track {
  id: string;
  name: string;
  kind: "weekly" | "daily" | "classic" | "irl";
  mode: "drift" | "timeAttack";
  seed?: number;
  /** Для IRL: файл запечённой геометрии (OSM highway=raceway) и пометка о лицензии. */
  file?: string;
  note?: string;
}

/** IRL-трассы: геометрия из OSM (ODbL), названия — «по мотивам» до подписания лицензий. */
export const IRL_TRACKS: Track[] = [
  { id: "irl_irwin", name: "Industry Bowl", kind: "irl", mode: "drift", file: "tracks/irwin.json", note: "Калифорния, США. Легендарная дрифт-«чаша» с банкингом; вымышленная площадка по мотивам классической дрифт-«чаши» Лос-Анджелеса." },
  { id: "irl_evergreen", name: "Cascade Speedbowl", kind: "irl", mode: "drift", file: "tracks/evergreen.json", note: "Вашингтон, США. Овал + инфилд." },
  { id: "irl_lb", name: "Harbor Street Course", kind: "irl", mode: "drift", file: "tracks/lb-street.json", note: "Уличная трасса у порта, Калифорния." },
  { id: "irl_lydden", name: "Kentish Downs Circuit", kind: "irl", mode: "timeAttack", file: "tracks/lydd.json", note: "Кент, Великобритания. Короткая и холмистая." },
  { id: "irl_teesside", name: "Northside Autodrome", kind: "irl", mode: "drift", file: "tracks/tees.json", note: "Северо-восток Англии, дрифт-площадка." },
  { id: "irl_bemowo", name: "Vistula Stadium Drift", kind: "irl", mode: "drift", file: "tracks/warsaw.json", note: "Польша, финалы европейской серии." },
];

export function boardTracks(now: Date): Track[] {
  return [
    { id: `week-${periodSeed("week", now)}`, name: "Карта недели", kind: "weekly", mode: "drift", seed: periodSeed("week", now) },
    { id: `day-${periodSeed("day", now)}`, name: "Карта дня", kind: "daily", mode: "drift", seed: periodSeed("day", now) },
    { id: "classic-port", name: "Port District (классика)", kind: "classic", mode: "drift" },
    { id: "classic-port-ta", name: "Port District · кольцо на время", kind: "classic", mode: "timeAttack" },
    ...IRL_TRACKS,
  ];
}

export const boardKey = (trackId: string, cls: PiClass, weather: WeatherId) => `${trackId}|${cls}|${weather}`;

/** Записать результат; true — новый личный рекорд. */
export function submitBoard(c: CompState, key: string, e: LbEntry, mode: "drift" | "timeAttack"): boolean {
  const list = (c.boards[key] ??= []);
  const better = (a: number, b: number) => (mode === "timeAttack" ? a < b : a > b);
  const prevBest = list.length ? list.reduce((m, x) => (better(x.value, m) ? x.value : m), list[0].value) : null;
  list.push({ ...e, me: true });
  list.sort((a, b) => (mode === "timeAttack" ? a.value - b.value : b.value - a.value));
  list.length = Math.min(list.length, 10);
  return prevBest === null || better(e.value, prevBest);
}

/**
 * Таблица трассы: твои результаты + детерминированное поле ботов-призраков
 * (одинаковое у всех на этой трассе). Глобальные таблицы реальных игроков — после запуска сервера.
 */
export function boardView(c: CompState, key: string, mode: "drift" | "timeAttack", cls: PiClass, weatherMul: number, lapPar = 80): LbEntry[] {
  const rnd = mulberry32(parseSeed(key));
  const bots = makeBots(parseSeed(key), 25, 1550, 220);
  const ghost: LbEntry[] = bots.map((b) => ({
    name: `${b.name} · ${b.city}`,
    value: mode === "timeAttack" ? Math.round((lapPar / Math.pow(1.08, (b.r - 1500) / 200)) * (1 + (rnd() - 0.5) * 0.06) * 100) / 100 : botScore(b, cls, 90, weatherMul, rnd),
    car: "призрак",
    date: "",
  }));
  const mine = (c.boards[key] ?? []).slice(0, 3);
  const all = [...ghost, ...mine];
  all.sort((a, b) => (mode === "timeAttack" ? a.value - b.value : b.value - a.value));
  return all;
}
