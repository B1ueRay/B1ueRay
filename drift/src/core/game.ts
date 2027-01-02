import { CARS, DLC_PACKS, SIGNED_BUILDS, carById, findCar, type CarSpec, type DlcPack, type DlcPackId } from "../data/cars";
import { newComp, type CompState } from "./competitive";
import type { MapTheme } from "../data/mapGen";
import { PARTS, STOCK_BUILD, STOCK_TUNE, TUNE_SLIDERS, partKey, partOf, type Build, type BuildKey, type Tune, type PartOption } from "../data/parts";
import { LOCATIONS, RUMORS, TECH_NOTES, WEATHERS, type WeatherId } from "../data/world";
import { DEFAULT_SETTINGS, type Settings } from "./settings";
import { NO_DAMAGE, applyRepair, type Damage, type RepairJob } from "./damage";

export const STAGES = ["body", "engine", "drivetrain", "electrics", "interior"] as const;
export type Stage = (typeof STAGES)[number];
export const STAGE_NAMES: Record<Stage, string> = {
  body: "Кузов и ржавчина", engine: "Двигатель", drivetrain: "Трансмиссия", electrics: "Электрика", interior: "Салон",
};
export const DRIVE_CRITICAL: Stage[] = ["engine", "drivetrain", "electrics"];

export interface OwnedCar {
  uid: string;
  carId: string;
  build: Build;
  tune: Tune;
  ownedParts: string[];
  xp: number;
  color: string;
  condition: Record<Stage, number>;
  restoring: { stage: Stage; endsAt: number } | null;
  installing: { slot: BuildKey; value: Build[BuildKey]; endsAt: number; total: number } | null;
  label?: string;
  damage?: Damage;
  repairing?: { key: RepairJob["key"]; name: string; endsAt: number; total: number } | null;
  /** Игровой день покупки — для «остывания» цены при перепродаже (анти-арбитраж). */
  boughtDay?: number;
}

/**
 * Сейв v2 («Монетизация v2»): премиум-игра + Steam DLC, внутриигровой премиум-валюты нет.
 * v1 содержал `carbon` (◆) — при загрузке поле просто удаляется (`migrate`).
 */
export interface SaveData {
  v: 2;
  cash: number;
  rep: number;
  cars: OwnedCar[];
  selected: string;
  inventory: Record<string, number>;
  notesFound: string[];
  notesRead: string[];
  rumors: Record<string, number>;
  discovered: string[];
  best: Record<string, number>;
  stats: { runs: number; trips: number; totalScore: number; restored: number };
  /** Необязательное задание игрового дня. Пропуск ничего не отнимает. */
  daily: { day: number; done: boolean };
  /** Игровой календарь: день сменяется после ACTS_PER_DAY действий (заезд, событие, вылазка), а не по реальной дате. */
  clock: { day: number; acts: number };
  /** Владение DLC-пакетами. В Steam это entitlement аккаунта; в прототипе — демо-переключатель. */
  dlc: Partial<Record<DlcPackId, boolean>>;
  settings: Settings;
  lastWeather: WeatherId;
  culture?: string;
  /** Какая карта в свободной езде: классика, случайная по сиду или запечённый реальный город. */
  mapChoice: { kind: "classic" | "random" | "real"; seed: number; theme?: MapTheme };
  comp: CompState;
}

let uidCounter = 0;
export function uid(): string {
  uidCounter++;
  return `${Date.now().toString(36)}${uidCounter.toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`;
}

const FULL: Record<Stage, number> = { body: 100, engine: 100, drivetrain: 100, electrics: 100, interior: 100 };

export function newOwnedCar(carId: string, opts: Partial<OwnedCar> = {}): OwnedCar {
  const spec = carById(carId);
  return {
    uid: uid(), carId, build: { ...STOCK_BUILD }, tune: { ...STOCK_TUNE }, ownedParts: [], xp: 0,
    color: spec.color, condition: { ...FULL }, restoring: null, installing: null, ...opts,
  };
}

export function newSave(): SaveData {
  const starter = newOwnedCar("vostok07");
  return {
    v: 2, cash: 3000, rep: 0, cars: [starter], selected: starter.uid, inventory: {},
    notesFound: [], notesRead: [], rumors: {}, discovered: ["vostok07"], best: {},
    stats: { runs: 0, trips: 0, totalScore: 0, restored: 0 }, daily: { day: 0, done: false },
    clock: { day: 1, acts: 0 }, dlc: {},
    settings: structuredCloneSafe(DEFAULT_SETTINGS), lastWeather: "clear", mapChoice: { kind: "classic", seed: 0 }, comp: newComp(),
  };
}

function structuredCloneSafe<T>(x: T): T {
  return JSON.parse(JSON.stringify(x)) as T;
}

// ---------------- Мастерство ----------------
export function masteryLevel(xp: number): number {
  let lvl = 1;
  while (lvl < 10 && xp >= masteryThreshold(lvl + 1)) lvl++;
  return lvl;
}
export function masteryThreshold(level: number): number {
  return level <= 1 ? 0 : Math.round(300 * Math.pow(level - 1, 1.6));
}

// ---------------- Репутация ----------------
export const REP_TIERS = [0, 150, 500, 1500, 4000, 8000];
export function repTier(rep: number): number {
  let t = 0;
  REP_TIERS.forEach((r, i) => { if (rep >= r) t = i; });
  return t;
}
export const SHOP_REP: Record<number, number> = { 1: 0, 2: 300, 3: 1500, 4: 4000 };

export function getCar(save: SaveData, id: string): OwnedCar | undefined {
  return save.cars.find((c) => c.uid === id);
}
export function selectedCar(save: SaveData): OwnedCar {
  return getCar(save, save.selected) ?? save.cars[0];
}
export function isDrivable(c: OwnedCar): boolean {
  return DRIVE_CRITICAL.every((s) => c.condition[s] >= 100);
}
export function isFullyRestored(c: OwnedCar): boolean {
  return STAGES.every((s) => c.condition[s] >= 100);
}

// ---------------- Покупки ----------------
export type Result = { ok: true; msg?: string } | { ok: false; msg: string };

/** Машины, которые сейчас продаются в салоне: обычные + машины из DLC-пакетов, которыми игрок владеет. */
export function dealershipCars(save: SaveData): CarSpec[] {
  return CARS.filter((c) => c.availability === "shop" || (c.availability === "premium" && !!c.dlc && packOwned(save, c.dlc)));
}

export function buyCar(save: SaveData, carId: string): Result {
  const spec = carById(carId);
  if (spec.availability === "premium") {
    const pack = spec.dlc ? DLC_PACKS.find((p) => p.id === spec.dlc) : undefined;
    if (!pack || !packOwned(save, pack.id)) return { ok: false, msg: `Машина из DLC «${pack?.name ?? "?"}» — в салоне появится, когда пакет есть.` };
  } else if (spec.availability !== "shop") return { ok: false, msg: "Эту машину не купить в салоне — её надо найти." };
  if (save.rep < SHOP_REP[spec.tier]) return { ok: false, msg: `Нужно ${SHOP_REP[spec.tier]} REP` };
  if (save.cash < spec.price) return { ok: false, msg: "Не хватает денег, балбес." };
  save.cash -= spec.price;
  const c = newOwnedCar(carId, { boughtDay: gameDay(save) });
  save.cars.push(c);
  discover(save, carId);
  save.selected = c.uid;
  return { ok: true, msg: `${spec.brand} ${spec.model} в гараже!` };
}

export function sellValue(c: OwnedCar): number {
  const spec = carById(c.carId);
  if (spec.availability === "premium") return 0;
  const base = spec.price * 0.4;
  const cond = STAGES.reduce((a, s) => a + c.condition[s], 0) / (STAGES.length * 100);
  const parts = c.ownedParts.reduce((a, k) => {
    const [slot, val] = k.split(":");
    const p = PARTS.find((x) => x.slot === slot && String(x.value) === val);
    return a + (p ? p.price * 0.3 : 0);
  }, 0);
  return Math.round(base * (0.3 + 0.7 * cond) + parts);
}

export function sellCar(save: SaveData, carUid: string): Result {
  if (save.cars.length <= 1) return { ok: false, msg: "Последнюю тачку не продают. Пешком дрифтить будешь?" };
  const c = getCar(save, carUid);
  if (!c) return { ok: false, msg: "Нет такой машины" };
  const spec = carById(c.carId);
  if (spec.availability === "premium") return { ok: false, msg: "DLC-машины не продаются: их всегда можно снова купить в салоне." };
  const v = sellValue(c);
  save.cash += v;
  save.cars = save.cars.filter((x) => x.uid !== carUid);
  if (save.selected === carUid) save.selected = save.cars[0].uid;
  return { ok: true, msg: `Продано за $${v.toLocaleString("ru-RU")}` };
}

// ---------------- Тюнинг ----------------
export function partLockReason(save: SaveData, c: OwnedCar, part: PartOption): string | null {
  const lvl = masteryLevel(c.xp);
  if (lvl < part.mastery) return `Мастерство ${part.mastery}`;
  if (part.requires) {
    for (const [k, vals] of Object.entries(part.requires)) {
      const cur = c.build[k as BuildKey];
      if (!(vals as unknown[]).includes(cur)) {
        const need = partOf(k as BuildKey, (vals as Build[BuildKey][])[0]);
        return `Нужно: ${need.name}`;
      }
    }
  }
  void save;
  return null;
}

export function partCost(save: SaveData, c: OwnedCar, part: PartOption): { cash: number; fromInventory: boolean; owned: boolean } {
  const key = partKey(part.slot, part.value);
  if (part.price === 0 || c.ownedParts.includes(key)) return { cash: 0, fromInventory: false, owned: true };
  if ((save.inventory[key] ?? 0) > 0) return { cash: 0, fromInventory: true, owned: false };
  return { cash: part.price, fromInventory: false, owned: false };
}

export function startInstall(save: SaveData, c: OwnedCar, part: PartOption, now: number): Result {
  if (c.installing) return { ok: false, msg: "Механик уже занят этой машиной." };
  if (c.build[part.slot] === part.value) return { ok: false, msg: "Уже стоит." };
  const lock = partLockReason(save, c, part);
  if (lock) return { ok: false, msg: lock };
  const cost = partCost(save, c, part);
  if (save.cash < cost.cash) return { ok: false, msg: "Не хватает денег." };
  save.cash -= cost.cash;
  const key = partKey(part.slot, part.value);
  if (cost.fromInventory) save.inventory[key] -= 1;
  if (!c.ownedParts.includes(key) && part.price > 0) c.ownedParts.push(key);
  const sec = cost.owned ? Math.max(1, part.installSec * 0.4) : part.installSec;
  c.installing = { slot: part.slot, value: part.value, endsAt: now + sec * 1000, total: sec * 1000 };
  return { ok: true, msg: cost.fromInventory ? "Ставим найденную деталь — бесплатно." : undefined };
}

/** Зависимости: если сняли деталь, от которой что-то зависит — снимаем зависимое. */
function enforceRequirements(c: OwnedCar): void {
  for (const p of PARTS) {
    if (!p.requires || c.build[p.slot] !== p.value) continue;
    for (const [k, vals] of Object.entries(p.requires)) {
      if (!(vals as unknown[]).includes(c.build[k as BuildKey])) {
        const stock = PARTS.find((x) => x.slot === p.slot && x.price === 0);
        if (stock) (c.build as unknown as Record<string, unknown>)[p.slot] = stock.value;
      }
    }
  }
}

export function setTune(c: OwnedCar, t: Partial<Tune>): void {
  c.tune = { ...c.tune, ...t };
}

// ---------------- Реставрация ----------------
const STAGE_WEIGHT: Record<Stage, number> = { body: 1.2, engine: 1.4, drivetrain: 1, electrics: 0.6, interior: 0.5 };
const TIER_COST = { 1: 500, 2: 1100, 3: 2000, 4: 3600 };
const TIER_TIME = { 1: 25, 2: 40, 3: 55, 4: 75 };

export function restoreCost(c: OwnedCar, stage: Stage): { cash: number; sec: number } {
  const spec = carById(c.carId);
  const missing = (100 - c.condition[stage]) / 100;
  return {
    cash: Math.round(TIER_COST[spec.tier] * STAGE_WEIGHT[stage] * (0.3 + missing)),
    sec: Math.round(TIER_TIME[spec.tier] * (0.4 + missing * 0.8) * (0.7 + STAGE_WEIGHT[stage] * 0.25)),
  };
}

export function startRestore(save: SaveData, c: OwnedCar, stage: Stage, now: number): Result {
  if (c.restoring) return { ok: false, msg: "На этой машине уже идут работы." };
  if (c.condition[stage] >= 100) return { ok: false, msg: "Этот узел уже как новый." };
  if (stage !== "body" && stage !== "engine" && c.condition.body < 100 && stage === "interior")
    return { ok: false, msg: "Сначала кузов: в дырявый салон новую обивку не кладут." };
  if (stage === "drivetrain" && c.condition.engine < 100) return { ok: false, msg: "Сначала мотор — без него трансмиссию не проверить." };
  const cost = restoreCost(c, stage);
  if (save.cash < cost.cash) return { ok: false, msg: "Не хватает денег." };
  save.cash -= cost.cash;
  c.restoring = { stage, endsAt: now + cost.sec * 1000 };
  return { ok: true };
}

/** Завершает таймеры. Возвращает сообщения о завершённых работах. */
export function tick(save: SaveData, now: number): string[] {
  const out: string[] = [];
  for (const c of save.cars) {
    const spec = carById(c.carId);
    if (c.restoring && now >= c.restoring.endsAt) {
      const st = c.restoring.stage;
      c.condition[st] = 100;
      c.restoring = null;
      out.push(`${spec.model}: «${STAGE_NAMES[st]}» восстановлено`);
      if (isFullyRestored(c)) {
        save.stats.restored++;
        save.rep += 120 * spec.tier;
        out.push(`${spec.model} полностью восстановлена! +${120 * spec.tier} REP`);
      }
    }
    if (c.repairing && now >= c.repairing.endsAt) {
      c.damage ??= { ...NO_DAMAGE };
      applyRepair(c.damage, c.repairing.key);
      out.push(`${spec.model}: ${c.repairing.name} — готово`);
      c.repairing = null;
    }
    if (c.installing && now >= c.installing.endsAt) {
      (c.build as unknown as Record<string, unknown>)[c.installing.slot] = c.installing.value;
      const p = partOf(c.installing.slot, c.installing.value);
      c.installing = null;
      enforceRequirements(c);
      out.push(`${spec.model}: установлено «${p.name}»`);
    }
  }
  return out;
}

export function startRepair(save: SaveData, c: OwnedCar, job: RepairJob, now: number): Result {
  if (c.repairing) return { ok: false, msg: "Механик уже чинит эту машину." };
  if (!Number.isFinite(job.cost) || job.cost < 0 || !Number.isFinite(job.sec)) return { ok: false, msg: "Механик не понял, что чинить." };
  if (!Number.isFinite(save.cash) || save.cash < job.cost) return { ok: false, msg: "Не хватает денег." };
  save.cash -= job.cost;
  c.repairing = { key: job.key, name: job.name, endsAt: now + job.sec * 1000, total: job.sec * 1000 };
  return { ok: true };
}

// ---------------- Награды за заезд ----------------
export interface RunReward {
  cash: number;
  rep: number;
  xp: number;
  levelUp: number | null;
  daily: boolean;
  dailyReward: { cash: number } | null;
  /** Наступил новый игровой день после этого заезда. */
  newDay: boolean;
}

export function rewardRun(save: SaveData, score: number, weatherId: WeatherId, timed: boolean): RunReward {
  const c = selectedCar(save);
  const restoredBonus = isFullyRestored(c) ? 1.1 : 1;
  const cash = Math.round((score / 35) * restoredBonus * (timed ? 1 : 0.6));
  const rep = Math.round(score / 180);
  const xp = Math.round(score / 90);
  const before = masteryLevel(c.xp);
  c.xp += xp;
  const after = masteryLevel(c.xp);
  save.cash += cash;
  save.rep += rep;
  save.stats.runs++;
  save.stats.totalScore += score;
  const key = `${c.carId}:${weatherId}`;
  save.best[key] = Math.max(save.best[key] ?? 0, score);
  let dailyReward: RunReward["dailyReward"] = null;
  const d = dailyChallenge(gameDay(save));
  if (timed && weatherId === d.weather && score >= d.target && !(save.daily.day === d.day && save.daily.done)) {
    save.daily = { day: d.day, done: true };
    save.cash += d.cash;
    dailyReward = { cash: d.cash };
  }
  const newDay = passTime(save);
  return { cash, rep, xp, levelUp: after > before ? after : null, daily: !!dailyReward, dailyReward, newDay };
}

// ---------------- Игровой календарь ----------------
/** Сколько действий (заезд, событие, вылазка, матч) составляют игровой день. */
export const ACTS_PER_DAY = 3;

export function gameDay(save: SaveData): number {
  return save.clock?.day ?? 1;
}

/** Отмечает действие игрока. Возвращает true, если наступил новый игровой день. Реальное время не участвует. */
export function passTime(save: SaveData, acts = 1): boolean {
  save.clock ??= { day: 1, acts: 0 };
  save.clock.acts += acts;
  let newDay = false;
  while (save.clock.acts >= ACTS_PER_DAY) {
    save.clock.acts -= ACTS_PER_DAY;
    save.clock.day += 1;
    newDay = true;
  }
  return newDay;
}

// ---------------- Задание дня (необязательное, по игровому дню) ----------------
export function dayKey(d: Date): string {
  return d.toISOString().slice(0, 10);
}
export function hashStr(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Задание игрового дня: бонус $ за заезд в заданную погоду. Ничего не открывает, не нужно ни для чего,
 * не сгорает в реальном времени — меняется только вместе с игровым днём.
 */
export function dailyChallenge(day: number): { day: number; weather: WeatherId; target: number; cash: number } {
  const r = mulberry32(hashStr(`gameday:${day}`));
  const w = WEATHERS[Math.floor(r() * WEATHERS.length)];
  const target = Math.round((15000 + r() * 25000) / 1000) * 1000;
  return { day, weather: w.id, target, cash: 1500 + Math.round(r() * 10) * 100 };
}

// ---------------- Вылазки ----------------
export interface ScoutResult {
  kind: "car" | "part" | "note" | "rumor" | "cash" | "nothing";
  title: string;
  text: string;
  carUid?: string;
  noteId?: string;
}

const NOTHING_LINES = [
  "Нашёл только кота. Кот тоже ничего не нашёл.",
  "Охранник посмотрел так, что ты сделал вид, что просто гуляешь.",
  "Пусто. Только лужа масла и чей-то потерянный тапок.",
  "Бабка у подъезда сказала, что «тут такого не было никогда». Врёт, наверное.",
];

export function scout(save: SaveData, locId: string, rnd: () => number = Math.random): ScoutResult | { error: string } {
  const r = scoutInner(save, locId, rnd);
  if (!("error" in r)) passTime(save);
  return r;
}

function scoutInner(save: SaveData, locId: string, rnd: () => number): ScoutResult | { error: string } {
  const loc = LOCATIONS.find((l) => l.id === locId);
  if (!loc) return { error: "Нет такой локации" };
  if (save.rep < loc.repRequired) return { error: `Нужно ${loc.repRequired} REP` };
  if (loc.kind === "private" && !RUMORS.some((r) => (save.rumors[r.id] ?? 0) > 0 && r.locations.includes("private")))
    return { error: "Сюда пускают только по слухам. Сначала найди наводку." };
  if (save.cash < loc.fuelCost) return { error: "Нет денег даже на бензин." };
  save.cash -= loc.fuelCost;
  save.stats.trips++;

  // продвижение цепочки слухов
  for (const chain of RUMORS) {
    const step = save.rumors[chain.id] ?? 0;
    if (step > 0 && step < chain.steps.length && chain.locations[step] === locId && rnd() < 0.65) {
      save.rumors[chain.id] = step + 1;
      if (step + 1 === chain.steps.length) {
        const car = makeWreck(chain.carId, rnd, 0.25);
        save.cars.push(car);
        discover(save, chain.carId);
        save.rep += 150;
        return { kind: "car", title: `СЛУХ ПОДТВЕРДИЛСЯ: ${carById(chain.carId).brand} ${carById(chain.carId).model}`, text: chain.steps[step], carUid: car.uid };
      }
      return { kind: "rumor", title: "Слух: новая зацепка", text: chain.steps[step] };
    }
  }

  const t = loc.loot;
  const total = t.car + t.part + t.note + t.rumor + t.cash + t.nothing;
  let x = rnd() * total;
  const pick = (k: keyof typeof t) => (x -= t[k]) < 0;
  if (pick("car")) {
    const id = loc.carPool[Math.floor(rnd() * loc.carPool.length)];
    const car = makeWreck(id, rnd, loc.kind === "abandoned" ? 0.1 : 0.3);
    save.cars.push(car);
    discover(save, id);
    const spec = carById(id);
    return { kind: "car", title: `Находка: ${spec.brand} ${spec.model}`, text: wreckLine(loc.kind, spec), carUid: car.uid };
  }
  if (pick("part")) {
    const pool = PARTS.filter((p) => p.price > 0 && p.price <= 4000 + repTier(save.rep) * 1500);
    const p = pool[Math.floor(rnd() * pool.length)];
    const key = partKey(p.slot, p.value);
    save.inventory[key] = (save.inventory[key] ?? 0) + 1;
    return { kind: "part", title: `Деталь: ${p.name}`, text: "Лежит в инвентаре. Установка на любую машину бесплатна (только время механика)." };
  }
  if (pick("note")) {
    const left = TECH_NOTES.filter((n) => !save.notesFound.includes(n.id));
    if (left.length) {
      const n = left[Math.floor(rnd() * left.length)];
      save.notesFound.push(n.id);
      return { kind: "note", title: `Тех-заметка: ${n.title}`, text: `Прочитай её в разделе «Заметки» — откроется настройка «${n.unlocks}».`, noteId: n.id };
    }
  } else if (pick("rumor")) {
    const fresh = RUMORS.filter((r) => !(save.rumors[r.id] > 0) && r.locations[0] === locId);
    if (fresh.length) {
      const r = fresh[0];
      save.rumors[r.id] = 1;
      return { kind: "rumor", title: "Слух!", text: r.steps[0] };
    }
  }
  if (rnd() < 0.55 || x < t.cash) {
    const cash = Math.round((80 + rnd() * 300) * (1 + repTier(save.rep) * 0.6));
    save.cash += cash;
    return { kind: "cash", title: `Металлолом: +$${cash}`, text: "Сдал найденный хлам. На бензин хватит, на мечту — нет." };
  }
  return { kind: "nothing", title: "Пусто", text: NOTHING_LINES[Math.floor(rnd() * NOTHING_LINES.length)] };
}

function wreckLine(kind: string, spec: CarSpec): string {
  const lines: Record<string, string> = {
    parking: `На табличке под дворником: «Продам. Не на ходу. Отдам за копейки». ${spec.lore}`,
    alley: `Стояла в арке под слоем листвы и голубиного творчества. ${spec.lore}`,
    abandoned: `Трава через пол, но кузов цел. ${spec.lore}`,
    coop: `Дед открыл бокс и сказал: «Забирай, сын всё равно не приедет». ${spec.lore}`,
    private: `Под брезентом, как в музее. ${spec.lore}`,
  };
  return lines[kind] ?? spec.lore;
}

/** Состояние узлов найденной/купленной развалюхи (чистая функция от rnd — по ней же барахолка считает цену лота). */
export function wreckCondition(rnd: () => number, minCond: number): Record<Stage, number> {
  const cond = {} as Record<Stage, number>;
  for (const s of STAGES) cond[s] = Math.round((minCond + rnd() * (0.75 - minCond)) * 100);
  return cond;
}

export function makeWreck(carId: string, rnd: () => number, minCond: number): OwnedCar {
  return newOwnedCar(carId, { condition: wreckCondition(rnd, minCond), color: rustify(carById(carId).color) });
}

function rustify(hex: string): string {
  return hex; // цвет сохраняется, ржавчину рисует рендер по состоянию кузова
}

export function discover(save: SaveData, carId: string): void {
  if (!save.discovered.includes(carId)) save.discovered.push(carId);
}

// ---------------- DLC-пакеты (ДЕМО: в Steam это покупка DLC, здесь — переключатель) ----------------
export function packOwned(save: SaveData, id: DlcPackId): boolean {
  return !!save.dlc?.[id];
}

/** Пакеты с флагом владения для UI. */
export function packsView(save: SaveData): (DlcPack & { owned: boolean })[] {
  return DLC_PACKS.map((p) => ({ ...p, owned: packOwned(save, p.id) }));
}

/** DLC-машина, пакет которой сейчас не активен: остаётся в сейве, но недоступна (как в Steam без DLC). */
export function carLocked(save: SaveData, c: OwnedCar): boolean {
  const spec = carById(c.carId);
  return spec.availability === "premium" && !!spec.dlc && !packOwned(save, spec.dlc);
}

/**
 * ДЕМО-переключатель владения пакетом. Реальных платежей, форм и цен в игровой валюте нет:
 * в релизе владение приходит из Steam (ISteamApps::BIsDlcInstalled).
 */
export function demoSetPack(save: SaveData, id: DlcPackId, owned: boolean): Result {
  const pack = DLC_PACKS.find((p) => p.id === id);
  if (!pack) return { ok: false, msg: "Нет такого пакета" };
  save.dlc ??= {};
  save.dlc[id] = owned;
  if (!owned && carLocked(save, selectedCar(save))) {
    const free = save.cars.find((c) => !carLocked(save, c));
    if (free) save.selected = free.uid;
  }
  return { ok: true, msg: owned ? `ДЕМО: «${pack.name}» отмечен как купленный в Steam` : `ДЕМО: «${pack.name}» выключен` };
}

/** Цвета покраски: базовые + косметика из пакетов, которыми игрок владеет. */
export function extraPaints(save: SaveData): string[] {
  return DLC_PACKS.filter((p) => packOwned(save, p.id)).flatMap((p) => p.paints);
}

// ---------------- Подписанные сборки (бесплатно; бывший Pro Spec) ----------------
export function proBuild(spec: CarSpec): Build {
  return {
    engine: 2, turbo: spec.turbo ? 1 : 0, ecu: 1, intake: 1, intercooler: spec.turbo ? 1 : 0, exhaust: "popcorn",
    diff: "twoWay", clutch: "sport", handbrake: "hydro", angleKit: "street", suspension: "pro", widebody: 1,
    wing: "duck", bumperF: "kaze", bumperR: "kaze", skirts: "kaze", face: 0, weight: 1, wheels: "xwide", tireF: "sport", tireR: "drift",
  };
}
export const PRO_TUNE: Tune = {
  heightF: -40, heightR: -35, springF: 0.55, springR: 0.5, damper: 0.55, arbF: 0.6, arbR: 0.45,
  camberF: -4.5, camberR: -0.75, toeF: -0.1, toeR: 0.15, caster: 7.5, ackermann: 0.3,
  pressureF: 2.0, pressureR: 2.6, brakeBias: 0.6, finalDrive: 1.05, diffPreload: 0.5,
};

/** Рецепт подписанной сборки: детали и их цена в игровых $ (уже купленные/найденные — бесплатно). */
export function signedBuildRecipe(save: SaveData, c: OwnedCar): { parts: PartOption[]; cash: number } {
  const b = proBuild(carById(c.carId));
  const parts = (Object.keys(b) as BuildKey[]).map((k) => partOf(k, b[k])).filter((p) => c.build[p.slot] !== p.value);
  const cash = parts.reduce((a, p) => a + partCost(save, c, p).cash, 0);
  return { parts, cash };
}

/** Применяет бесплатный подписанный сетап к своей машине той же модели. Детали не выдаются. */
export function applySignedBuild(save: SaveData, c: OwnedCar, id: string): Result {
  const sb = SIGNED_BUILDS.find((x) => x.id === id);
  if (!sb) return { ok: false, msg: "Нет такой сборки" };
  if (c.carId !== sb.baseId) return { ok: false, msg: `Сборка для ${carById(sb.baseId).model} — выбери такую машину в гараже.` };
  const t = { ...PRO_TUNE };
  for (const sl of TUNE_SLIDERS) t[sl.key] = Math.min(sl.max, Math.max(sl.min, t[sl.key]));
  c.tune = t;
  void save;
  return { ok: true, msg: `Сетап «${sb.title}» применён. Детали из рецепта — в Тюнинге за $.` };
}

// ---------------- Сохранение ----------------
const KEY = "sideways-syndicate-save";
const SALT = "s1dew4ys";

export function serialize(save: SaveData): string {
  const body = JSON.stringify(save);
  return JSON.stringify({ body, sum: hashStr(SALT + body) });
}

export function deserialize(raw: string | null): SaveData | null {
  if (!raw) return null;
  try {
    const { body, sum } = JSON.parse(raw) as { body: string; sum: number };
    if (hashStr(SALT + body) !== sum) {
      console.warn("Сейв изменён вручную — контрольная сумма не сошлась. Загружаем с пометкой.");
    }
    const s = JSON.parse(body) as SaveData;
    return migrate(s);
  } catch {
    return null;
  }
}

/** Деталь `slot=value` есть в каталоге. */
function knownPart(slot: BuildKey, value: unknown): boolean {
  return PARTS.some((p) => p.slot === slot && p.value === value);
}

/** Сборка по каталогу деталей: неизвестный слот выкидываем, неизвестную деталь — меняем на сток. */
export function sanitizeBuild(b: Partial<Record<string, unknown>> | undefined): Build {
  const out = { ...STOCK_BUILD };
  for (const k of Object.keys(STOCK_BUILD) as BuildKey[]) {
    const v = b?.[k];
    if (v !== undefined && knownPart(k, v)) (out as unknown as Record<string, unknown>)[k] = v;
  }
  return out;
}

/** Тюн по диапазонам ползунков: нечисло → сток, вне диапазона → зажимаем. */
export function sanitizeTune(t: Partial<Record<string, unknown>> | undefined): Tune {
  const out = { ...STOCK_TUNE };
  for (const k of Object.keys(STOCK_TUNE) as (keyof Tune)[]) {
    const v = t?.[k];
    if (typeof v === "number" && Number.isFinite(v)) out[k] = v;
  }
  for (const sl of TUNE_SLIDERS) out[sl.key] = Math.min(sl.max, Math.max(sl.min, out[sl.key]));
  return out;
}

const finiteOr = (v: unknown, d: number): number => (typeof v === "number" && Number.isFinite(v) ? v : d);

/**
 * Загрузка сейвов. Каждый раз: машины не из каталога отбрасываются, сборки/тюн/состояние/повреждения
 * чистятся по каталогу (BUG-02, BUG-12), `selected` указывает на существующую машину.
 * Только v1 → v2: удаляем Карбон ◆ (без компенсации), DLC-машины, купленные за ◆, открывают свой пакет (BUG-01).
 */
export function migrate(s: SaveData): SaveData {
  const fresh = newSave();
  const raw = s as Partial<SaveData> & { v?: number; carbon?: number };
  const fromV1 = typeof raw.v !== "number" || raw.v < 2 || raw.carbon !== undefined;
  const merged: SaveData = { ...fresh, ...s, settings: { ...fresh.settings, ...s.settings, bindings: { ...fresh.settings.bindings, ...(s.settings?.bindings ?? {}) } } };
  delete (merged as Partial<SaveData> & { carbon?: number }).carbon;
  if (typeof merged.daily?.day !== "number") merged.daily = { ...fresh.daily };
  if (typeof merged.clock?.day !== "number" || typeof merged.clock?.acts !== "number") merged.clock = { ...fresh.clock };
  merged.dlc = { ...(merged.dlc ?? {}) };
  if (!Array.isArray(merged.cars)) merged.cars = [];
  // Машины, которых нет в каталоге (удалены/переименованы в обновлении, мод, ручная правка), не грузим:
  // иначе carById() бросает при старте и игра не запускается.
  merged.cars = merged.cars.filter((c) => !!c && typeof c === "object" && !!findCar(c.carId));
  if (Array.isArray(merged.discovered)) merged.discovered = merged.discovered.filter((id) => !!findCar(id));
  else merged.discovered = [...fresh.discovered];
  // Машины, полученные в старом прототипе за ◆, остаются: пакет помечаем как имеющийся, чтобы они не заблокировались.
  // Только при миграции с v1 — иначе выключенный/возвращённый пакет включался бы заново при каждой загрузке.
  if (fromV1) for (const p of DLC_PACKS) if (merged.cars.some((c) => p.carIds.includes(c.carId))) merged.dlc[p.id] = true;
  merged.v = 2;
  for (const c of merged.cars) {
    c.build = sanitizeBuild(c.build as unknown as Record<string, unknown>);
    c.tune = sanitizeTune(c.tune as unknown as Record<string, unknown>);
    const cond = { ...FULL };
    for (const st of STAGES) cond[st] = Math.min(100, Math.max(0, finiteOr(c.condition?.[st], 100)));
    c.condition = cond;
    if (!Array.isArray(c.ownedParts)) c.ownedParts = [];
    c.xp = Math.max(0, finiteOr(c.xp, 0));
    if (c.damage) {
      const d = { ...NO_DAMAGE };
      for (const k of Object.keys(NO_DAMAGE) as (keyof Damage)[]) d[k] = finiteOr(c.damage[k], 0);
      c.damage = d;
    }
    enforceRequirements(c);
    if (c.installing && !knownPart(c.installing.slot, c.installing.value)) c.installing = null;
    if (c.restoring && !(STAGES as readonly string[]).includes(c.restoring.stage)) c.restoring = null;
    if (c.repairing && c.repairing.key !== "alignment" && !(c.repairing.key in NO_DAMAGE)) c.repairing = null;
  }
  if (!merged.cars.length) merged.cars = fresh.cars;
  if (!getCar(merged, merged.selected)) merged.selected = merged.cars[0].uid;
  return merged;
}

export function loadSave(storage: Storage | undefined): SaveData {
  try {
    return deserialize(storage?.getItem(KEY) ?? null) ?? newSave();
  } catch {
    return newSave();
  }
}

export function storeSave(storage: Storage | undefined, save: SaveData): void {
  try {
    storage?.setItem(KEY, serialize(save));
  } catch {
    /* приватный режим или квота */
  }
}

// ---------------- Коды тюна ----------------
export function exportTune(t: Tune): string {
  const vals = (Object.keys(STOCK_TUNE) as (keyof Tune)[]).map((k) => Math.round(t[k] * 100));
  return "SS1-" + btoa(vals.join(",")).replace(/=+$/, "");
}

export function importTune(code: string): Tune | null {
  try {
    if (!code.startsWith("SS1-")) return null;
    const parts = atob(code.slice(4)).split(",");
    // пустое поле — битый код, а не ноль
    if (parts.some((x) => x.trim() === "")) return null;
    const vals = parts.map((x) => Number(x) / 100);
    const keys = Object.keys(STOCK_TUNE) as (keyof Tune)[];
    if (vals.length !== keys.length || vals.some((v) => !Number.isFinite(v))) return null;
    const t = { ...STOCK_TUNE };
    keys.forEach((k, i) => (t[k] = vals[i]));
    // значения вне диапазонов ползунков зажимаем (BUG-05): чужой код не должен ставить давление 50 бар или главную пару ×0
    for (const sl of TUNE_SLIDERS) t[sl.key] = Math.min(sl.max, Math.max(sl.min, t[sl.key]));
    return t;
  } catch {
    return null;
  }
}
