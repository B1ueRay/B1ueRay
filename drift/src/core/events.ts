import type { WeatherId } from "../data/world";
import { CARS, carById, type CarSpec } from "../data/cars";
import { PARTS } from "../data/parts";
import { STAGES, dayKey, gameDay, hashStr, mulberry32, makeWreck, newOwnedCar, wreckCondition, type OwnedCar, type SaveData, type Result } from "./game";

// ================= Соревнования =================
export type EventMode = "drift" | "timeAttack" | "gymkhana";
export type PiClass = "D" | "C" | "B" | "A" | "S";
const CLASS_ORDER: PiClass[] = ["D", "C", "B", "A", "S"];

export interface Rival { name: string; city: string; skill: number }
export interface GameEvent {
  id: string;
  name: string;
  mode: EventMode;
  desc: string;
  maxClass: PiClass;
  weather: WeatherId;
  duration: number; // с, для drift/gymkhana
  entry: number;
  repRequired: number;
  prizes: [number, number, number];
  repPrize: number;
  rivals: Rival[];
  /** базовые очки соперника при skill=1 (drift) или время (timeAttack) */
  par: number;
  checkpoints?: string; // id маршрута
  series?: string;
}

const RIVALS: Rival[] = [
  { name: "Jake «Smokey» Reyes", city: "Long Beach", skill: 0.75 },
  { name: "Tomasz Nowak", city: "Warsaw", skill: 0.85 },
  { name: "Lena Kowalski", city: "Riga", skill: 1.05 },
  { name: "Dwayne «Old Man» Carter", city: "Detroit", skill: 0.7 },
  { name: "Liam O'Connor", city: "Birmingham", skill: 0.95 },
  { name: "Marco Vitale", city: "Turin", skill: 0.9 },
  { name: "Ashley «Ash» Moreno", city: "Phoenix", skill: 1.1 },
  { name: "Jonas Becker", city: "Berlin", skill: 1.0 },
  { name: "Sofia Lindqvist", city: "Gothenburg", skill: 1.2 },
  { name: "Kenji «Side» Walker", city: "Los Angeles", skill: 1.3 },
];

export const EVENTS: GameEvent[] = [
  { id: "e_d_parking", name: "Ночь на парковке молла", mode: "drift", desc: "Дворовый контест: только класс D. Кто дымит красивее — тот и прав.", maxClass: "D", weather: "night", duration: 90, entry: 200, repRequired: 0, prizes: [1800, 900, 400], repPrize: 120, rivals: [RIVALS[0], RIVALS[3], RIVALS[1]], par: 9000, series: "Дворовая лига" },
  { id: "e_ta_serp", name: "Серпантин на время", mode: "timeAttack", desc: "Время по контрольным точкам. Тут нужен зацеп, а не дым: настрой машину под грип.", maxClass: "C", weather: "clear", duration: 0, entry: 300, repRequired: 100, prizes: [2400, 1200, 600], repPrize: 150, rivals: [RIVALS[1], RIVALS[4], RIVALS[5]], par: 75, checkpoints: "serpentine", series: "Горная серия" },
  { id: "e_g_gsk", name: "Джимхана у хранилищ", mode: "gymkhana", desc: "Очки только в зонах и за клиппинг-столбы. Узко, точно, без права на ошибку.", maxClass: "C", weather: "overcast", duration: 120, entry: 400, repRequired: 300, prizes: [3200, 1600, 800], repPrize: 200, rivals: [RIVALS[2], RIVALS[0], RIVALS[7]], par: 16000, series: "Дворовая лига" },
  { id: "e_d_rain", name: "Дождевой кубок порта", mode: "drift", desc: "Класс B, мокрый асфальт. Rain-резина вперёд — и молись.", maxClass: "B", weather: "rain", duration: 120, entry: 800, repRequired: 900, prizes: [6500, 3200, 1500], repPrize: 320, rivals: [RIVALS[4], RIVALS[7], RIVALS[6]], par: 30000, series: "Портовая серия" },
  { id: "e_d_snow", name: "Зимний Спорт-Дым", mode: "drift", desc: "Класс B на снегу. Шипы — не читерство, а здравый смысл.", maxClass: "B", weather: "snow", duration: 120, entry: 900, repRequired: 1500, prizes: [7500, 3800, 1800], repPrize: 380, rivals: [RIVALS[3], RIVALS[8], RIVALS[1]], par: 32000, series: "Портовая серия" },
  { id: "e_ta_port", name: "Портовый тайм-аттак", mode: "timeAttack", desc: "Класс A, длинный круг по складам. Мощность + аэродинамика + тормоза.", maxClass: "A", weather: "overcast", duration: 0, entry: 1500, repRequired: 3000, prizes: [12000, 6000, 3000], repPrize: 500, rivals: [RIVALS[6], RIVALS[8], RIVALS[9]], par: 95, checkpoints: "port", series: "Про-серия" },
  { id: "e_d_final", name: "Финал Синдиката", mode: "drift", desc: "Класс S, ночной ливень, лучшие из лучших. Победа = легенда района.", maxClass: "S", weather: "nightRain", duration: 150, entry: 3000, repRequired: 6000, prizes: [30000, 14000, 7000], repPrize: 1200, rivals: [RIVALS[9], RIVALS[8], RIVALS[6]], par: 70000, series: "Про-серия" },
];

export function classAllowed(cls: string, max: PiClass): boolean {
  return CLASS_ORDER.indexOf(cls as PiClass) <= CLASS_ORDER.indexOf(max);
}

/** Результаты соперников: детерминированы по дню, слегка «плавают». */
export function rivalResults(ev: GameEvent, now: Date): { name: string; city: string; result: number }[] {
  const r = mulberry32(hashStr(ev.id + dayKey(now)));
  return ev.rivals.map((rv) => {
    const k = rv.skill * (0.88 + r() * 0.24);
    const result = ev.mode === "timeAttack" ? Math.round((ev.par / k) * 100) / 100 : Math.round(ev.par * k);
    return { name: rv.name, city: rv.city, result };
  });
}

export function placeFor(ev: GameEvent, mine: number, now: Date): number {
  const res = rivalResults(ev, now).map((x) => x.result);
  const better = ev.mode === "timeAttack" ? res.filter((x) => x < mine).length : res.filter((x) => x > mine).length;
  return better + 1;
}

export function enterEvent(save: SaveData, ev: GameEvent, cls: string): Result {
  if (save.rep < ev.repRequired) return { ok: false, msg: `Нужно ${ev.repRequired} REP` };
  if (!classAllowed(cls, ev.maxClass)) return { ok: false, msg: `Машина класса ${cls} — допускаются до ${ev.maxClass}. Сними пару деталей или возьми другую.` };
  if (save.cash < ev.entry) return { ok: false, msg: "Не хватает на взнос." };
  save.cash -= ev.entry;
  return { ok: true };
}

export function finishEvent(save: SaveData, ev: GameEvent, result: number, now: Date): { place: number; cash: number; rep: number } {
  const place = placeFor(ev, result, now);
  const cash = place <= 3 ? ev.prizes[place - 1] : 0;
  const rep = Math.round(ev.repPrize * (place === 1 ? 1 : place === 2 ? 0.6 : place === 3 ? 0.35 : 0.1));
  save.cash += cash;
  save.rep += rep;
  const key = `event:${ev.id}`;
  const prev = save.best[key];
  save.best[key] = prev === undefined ? result : ev.mode === "timeAttack" ? Math.min(prev, result) : Math.max(prev, result);
  return { place, cash, rep };
}

// ================= Контракты спонсоров =================
export interface Contract {
  id: string;
  sponsor: string;
  text: string;
  metric: "driftDistance" | "comboOnce" | "runsInWeather" | "clips" | "noCrashRun" | "maxAngle";
  target: number;
  weather?: WeatherId;
  reward: number;
  rep: number;
}

export const CONTRACTS: Contract[] = [
  { id: "c1", sponsor: "«ШинТорг»", text: "Проедь боком 2 км суммарно", metric: "driftDistance", target: 2000, reward: 1500, rep: 80 },
  { id: "c2", sponsor: "«Масло Восток»", text: "Одна связка на 15 000 очков", metric: "comboOnce", target: 15000, reward: 2200, rep: 120 },
  { id: "c3", sponsor: "«ДождьГард»", text: "3 заезда в дождь", metric: "runsInWeather", weather: "rain", target: 3, reward: 2600, rep: 140 },
  { id: "c4", sponsor: "«Клип-Клуб»", text: "Собери 25 клиппинг-точек", metric: "clips", target: 25, reward: 1800, rep: 100 },
  { id: "c5", sponsor: "«Аккуратно Авто»", text: "Заезд 2 мин без единого удара", metric: "noCrashRun", target: 1, reward: 1200, rep: 90 },
  { id: "c6", sponsor: "«Угол-Про»", text: "Держи угол 60°+ (хотя бы раз)", metric: "maxAngle", target: 60, reward: 2000, rep: 110 },
];

export function contractProgress(save: SaveData, c: Contract): number {
  return (save as SaveData & { contracts?: Record<string, number> }).contracts?.[c.id] ?? 0;
}

export function bumpContracts(save: SaveData, run: { driftDistance: number; bestCombo: number; weather: WeatherId; clips: number; crashes: number; duration: number; maxAngle: number }): string[] {
  const s = save as SaveData & { contracts?: Record<string, number>; contractsDone?: string[] };
  s.contracts ??= {};
  s.contractsDone ??= [];
  const out: string[] = [];
  for (const c of CONTRACTS) {
    if (s.contractsDone.includes(c.id)) continue;
    let v = s.contracts[c.id] ?? 0;
    if (c.metric === "driftDistance") v += run.driftDistance;
    if (c.metric === "comboOnce") v = Math.max(v, run.bestCombo);
    if (c.metric === "runsInWeather" && run.weather === c.weather) v += 1;
    if (c.metric === "clips") v += run.clips;
    if (c.metric === "noCrashRun" && run.crashes === 0 && run.duration >= 115) v = 1;
    if (c.metric === "maxAngle") v = Math.max(v, run.maxAngle);
    s.contracts[c.id] = v;
    if (v >= c.target) {
      s.contractsDone.push(c.id);
      save.cash += c.reward;
      save.rep += c.rep;
      out.push(`Контракт ${c.sponsor} выполнен: +$${c.reward}, +${c.rep} REP`);
    }
  }
  return out;
}

// ================= Барахолка: перепродажа машин =================
/**
 * Лот барахолки. `cond` — РЕАЛЬНОЕ среднее состояние машины, которую получит покупатель (а не «со слов продавца»);
 * `wreckMin` — нижняя граница состояния узлов для генерации развалюхи при покупке.
 */
export interface Listing { id: string; carId: string; price: number; cond: number; wreckMin: number; seller: string; note: string }
const SELLERS = ["Дед с Craigslist", "Перекупщик Gary", "Вдова механика", "Студент-неудачник", "Сосед по хранилищу", "Дилер «Honest Bob»"];
const NOTES = ["«Не бита, не крашена» (бита и крашена)", "«Мотор перебран» — неизвестно кем", "«Ехала до вчерашнего дня»", "«Торг у капота»", "Документы потеряны, но это не точно", "Сгнили пороги, остальное огонь"];

/**
 * Спрос на модель меняется от ИГРОВОГО дня к игровому дню (`SaveData.clock`), а не по реальной дате:
 * пропуск реальных дней ничего не отнимает (`MARKET.md` §8.3). Купи дёшево, восстанови, продай на высоком спросе.
 */
export function demand(carId: string, day: number): number {
  const r = mulberry32(hashStr(`dem${carId}:d${day}`));
  return 0.8 + r() * 0.55;
}

/** Объявления барахолки на игровой день. */
export function listings(day: number, rep: number): Listing[] {
  const r = mulberry32(hashStr(`market:d${day}`));
  const pool = CARS.filter((c) => c.availability !== "premium" && c.availability !== "rumor" && (c.tier <= 2 || rep > 1500 || c.tier === 3 && rep > 500));
  const out: Listing[] = [];
  for (let i = 0; i < 6; i++) {
    const c = pool[Math.floor(r() * pool.length)];
    const claimed = Math.round(15 + r() * 60);
    const id = `d${day}-${i}`;
    const wreckMin = (claimed / 100) * 0.8;
    // Цена — от реального состояния той самой машины (её узлы детерминированы сидом лота) и от потолка рынка:
    // продавец знает, сколько она стоит при самом высоком спросе, поэтому «купил → сразу продал» никогда не в плюсе (BUG-04).
    // Заработок только через реставрацию: восстановленная машина стоит заметно больше, чем вложено в лот.
    const condition = wreckCondition(mulberry32(hashStr(id)), wreckMin);
    const real = STAGES.reduce((a, st) => a + condition[st], 0) / (STAGES.length * 100);
    const ceiling = unrestoredCeiling(c, real);
    const price = Math.ceil((ceiling * LOT_MARKUP) / 50) * 50;
    out.push({ id, carId: c.id, price, cond: Math.round(real * 100), wreckMin, seller: SELLERS[Math.floor(r() * SELLERS.length)], note: NOTES[Math.floor(r() * NOTES.length)] });
  }
  return out;
}

export function buyListing(save: SaveData, l: Listing): Result {
  const s = save as SaveData & { boughtListings?: string[] };
  s.boughtListings ??= [];
  if (s.boughtListings.includes(l.id)) return { ok: false, msg: "Уже купили, пока ты думал." };
  if (save.cash < l.price) return { ok: false, msg: "Не хватает денег." };
  save.cash -= l.price;
  s.boughtListings.push(l.id);
  const seed = hashStr(l.id);
  const car = makeWreck(l.carId, mulberry32(seed), l.wreckMin);
  car.boughtDay = gameDay(save);
  save.cars.push(car);
  if (!save.discovered.includes(l.carId)) save.discovered.push(l.carId);
  return { ok: true, msg: `${carById(l.carId).model} куплена. Теперь в реставрацию.` };
}

/** «Остывание»: перепродажа в тот же игровой день, когда машину купили, — дисконт (анти-арбитраж, `MARKET.md` §8.3). */
export const SAME_DAY_FLIP = 0.85;
/** Машину из салона на барахолке не продать дороже этой доли цены нового экземпляра. */
export const DEALER_CAP = 0.9;

/** Диапазон спроса `demand()`: 0.8 … 0.8 + 0.55. */
export const DEMAND_MAX = 1.35;
/** Наценка продавца лота над потолком перепродажи развалюхи. */
export const LOT_MARKUP = 1.03;

/** Цена кузова на рынке при состоянии `cond` (0..1) и спросе `dem`, без деталей и «остывания». */
function bodyValue(spec: CarSpec, cond: number, dem: number): number {
  const restoredBonus = cond >= 1 ? 1.05 : 1;
  let body = spec.price * (0.2 + 0.65 * cond * cond) * dem * restoredBonus;
  if (spec.availability === "shop" || spec.availability === "starter") body = Math.min(body, spec.price * DEALER_CAP);
  return body;
}

/** Максимум, за который невосстановленную машину с состоянием `cond` можно продать в любой игровой день. */
export function unrestoredCeiling(spec: CarSpec, cond: number): number {
  return bodyValue(spec, cond, DEMAND_MAX);
}

/** Цена продажи на рынке с учётом состояния, деталей и спроса игрового дня `day`. */
export function marketValue(c: OwnedCar, day: number, partsValue: number): number {
  const spec = carById(c.carId);
  if (spec.availability === "premium") return 0;
  const cond = STAGES.reduce((a, st) => a + c.condition[st], 0) / (STAGES.length * 100);
  let body = bodyValue(spec, cond, demand(c.carId, day));
  if (c.boughtDay === day) body *= SAME_DAY_FLIP;
  return Math.round(body + partsValue * 0.45);
}

export function partsValue(c: OwnedCar): number {
  return c.ownedParts.reduce((a, k) => {
    const [slot, val] = k.split(":");
    const p = PARTS.find((x) => x.slot === slot && String(x.value) === val);
    return a + (p ? p.price : 0);
  }, 0);
}

export function sellOnMarket(save: SaveData, uid: string): Result {
  if (save.cars.length <= 1) return { ok: false, msg: "Последнюю тачку не продают. Пешком дрифтить будешь?" };
  const c = save.cars.find((x) => x.uid === uid);
  if (!c) return { ok: false, msg: "Нет такой машины" };
  if (carById(c.carId).availability === "premium") return { ok: false, msg: "DLC-машины не продаются: их всегда можно снова купить в салоне." };
  if (c.restoring || c.installing) return { ok: false, msg: "Дождись, пока механик закончит." };
  const v = marketValue(c, gameDay(save), partsValue(c));
  save.cash += v;
  save.cars = save.cars.filter((x) => x.uid !== uid);
  if (save.selected === uid) save.selected = save.cars[0].uid;
  return { ok: true, msg: `Продано за $${v.toLocaleString("ru-RU")}` };
}

export { newOwnedCar };
