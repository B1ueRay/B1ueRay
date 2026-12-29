import { afterEach, describe, expect, it, vi } from "vitest";
import { CARS, DLC_PACKS, SIGNED_BUILDS, carById } from "../src/data/cars";
import {
  ACTS_PER_DAY, applySignedBuild, buyCar, carLocked, dailyChallenge, dealershipCars, demoSetPack, deserialize, extraPaints,
  gameDay, hashStr, loadSave, mulberry32, newOwnedCar, newSave, packsView, passTime, rewardRun, scout, selectedCar, serialize,
  PRO_TUNE, type SaveData,
} from "../src/core/game";
import { DEALER_CAP, SAME_DAY_FLIP, buyListing, demand, listings, marketValue, sellOnMarket } from "../src/core/events";
import { deriveParams, performanceIndex } from "../src/core/tuning";
import { STOCK_BUILD, STOCK_TUNE, type Build } from "../src/data/parts";
import { LOCATIONS, RUMORS, weatherById } from "../src/data/world";

const SALT = "s1dew4ys";
/** Сейв в формате v1 (до «Монетизации v2»): с Карбоном ◆ и челленджем по реальной дате. */
function v1Raw(extra: Record<string, unknown> = {}): string {
  const s = newSave() as unknown as Record<string, unknown>;
  delete s.clock;
  delete s.dlc;
  Object.assign(s, { v: 1, carbon: 1234, cash: 7777, rep: 420, daily: { date: "2026-12-20", done: true } }, extra);
  const body = JSON.stringify(s);
  return JSON.stringify({ body, sum: hashStr(SALT + body) });
}

describe("миграция сейва v1 → v2", () => {
  it("старый сейв с carbon загружается, ◆ удаляется, остальное сохраняется", () => {
    const s = deserialize(v1Raw());
    expect(s).not.toBeNull();
    expect(s!.v).toBe(2);
    expect("carbon" in s!).toBe(false);
    expect(s!.cash).toBe(7777);
    expect(s!.rep).toBe(420);
    expect(s!.daily).toEqual({ day: 0, done: false });
    expect(s!.clock).toEqual({ day: 1, acts: 0 });
    expect(s!.dlc).toEqual({});
    expect(selectedCar(s!).carId).toBe("vostok07");
    // после пересохранения ◆ не возвращается
    expect(serialize(s!)).not.toContain("carbon");
  });

  it("loadSave из localStorage со старым сейвом не падает", () => {
    const storage = { getItem: () => v1Raw(), setItem: () => undefined } as unknown as Storage;
    const s = loadSave(storage);
    expect(s.cash).toBe(7777);
    expect("carbon" in s).toBe(false);
  });

  it("машина, купленная за ◆ в старом прототипе, не блокируется: пакет помечается как имеющийся", () => {
    const oni = newOwnedCar("oniV12");
    const s = deserialize(v1Raw({ cars: [newOwnedCar("vostok07"), oni], selected: oni.uid }))!;
    expect(s.dlc.legends).toBe(true);
    expect(carLocked(s, oni)).toBe(false);
    expect(selectedCar(s).carId).toBe("oniV12");
  });

  it("в новом сейве нет премиум-валюты, задание дня даёт только $", () => {
    const s = newSave();
    expect(JSON.stringify(s)).not.toContain("carbon");
    const d = dailyChallenge(gameDay(s));
    expect(Object.keys(d).sort()).toEqual(["cash", "day", "target", "weather"]);
    const rw = rewardRun(s, d.target + 1000, d.weather, true);
    expect(rw.dailyReward).toEqual({ cash: d.cash });
  });
});

describe("DLC-пакеты", () => {
  const rich = (): SaveData => Object.assign(newSave(), { cash: 1_000_000, rep: 10_000 });

  it("у каждого пакета фиксированная цена USD/EUR/GBP из MARKET.md и флаг владения", () => {
    const legends = DLC_PACKS.find((p) => p.id === "legends")!;
    const supporter = DLC_PACKS.find((p) => p.id === "supporter")!;
    expect(legends.price).toEqual({ USD: 7.99, EUR: 7.99, GBP: 6.79 });
    expect(supporter.price).toEqual({ USD: 9.99, EUR: 9.99, GBP: 8.49 });
    expect(supporter.carIds).toEqual([]);
    const view = packsView(newSave());
    expect(view.every((p) => p.owned === false && p.contents.length > 0)).toBe(true);
  });

  it("без пакета машин нет в салоне и их нельзя купить; с пакетом — продаются за игровые $", () => {
    const s = rich();
    const ids = () => dealershipCars(s).map((c) => c.id);
    expect(ids()).not.toContain("oniV12");
    expect(buyCar(s, "oniV12").ok).toBe(false);

    expect(demoSetPack(s, "legends", true).ok).toBe(true);
    expect(packsView(s).find((p) => p.id === "legends")!.owned).toBe(true);
    expect(ids()).toEqual(expect.arrayContaining(["oniV12", "phantomWide", "kitsune"]));
    const cash = s.cash;
    expect(buyCar(s, "kitsune").ok).toBe(true);
    expect(s.cash).toBe(cash - carById("kitsune").price);
    expect(selectedCar(s).carId).toBe("kitsune");
  });

  it("DLC-машины требуют тот же REP, что и машины их тира (пакет не перепрыгивает прогресс)", () => {
    const s = Object.assign(newSave(), { cash: 1_000_000, rep: 0 });
    demoSetPack(s, "legends", true);
    expect(buyCar(s, "oniV12").ok).toBe(false);
  });

  it("выключение пакета блокирует его машины и переключает выбор на доступную", () => {
    const s = rich();
    demoSetPack(s, "legends", true);
    buyCar(s, "phantomWide");
    const ph = selectedCar(s);
    demoSetPack(s, "legends", false);
    expect(carLocked(s, ph)).toBe(true);
    expect(selectedCar(s).carId).toBe("vostok07");
    expect(buyCar(s, "phantomWide").ok).toBe(false);
  });

  it("Supporter Pack — только косметика", () => {
    const s = newSave();
    const before = dealershipCars(s).length;
    expect(extraPaints(s)).toEqual([]);
    demoSetPack(s, "supporter", true);
    expect(extraPaints(s).length).toBeGreaterThan(0);
    expect(dealershipCars(s).length).toBe(before);
  });

  it("DLC-машины не находятся на вылазках и не появляются на барахолке", () => {
    const dlcIds = CARS.filter((c) => c.dlc).map((c) => c.id);
    for (const l of LOCATIONS) for (const id of l.carPool) expect(dlcIds).not.toContain(id);
    for (const r of RUMORS) expect(dlcIds).not.toContain(r.carId);
    for (let d = 1; d < 60; d++) for (const l of listings(d, 99_999)) expect(dlcIds).not.toContain(l.carId);
    const s = Object.assign(newSave(), { cash: 1e9, rep: 99_999 });
    const rnd = mulberry32(7);
    for (let i = 0; i < 400; i++) scout(s, LOCATIONS[i % LOCATIONS.length].id, rnd);
    expect(s.cars.some((c) => dlcIds.includes(c.carId))).toBe(false);
  });
});

describe("DLC-машины не pay-to-win: в пределах класса своего бесплатного аналога", () => {
  const clear = weatherById("clear");
  const MID: Build = { ...STOCK_BUILD, engine: 1, ecu: 1, intake: 1, exhaust: "sport", diff: "oneHalf", suspension: "coilover", tireF: "sport", tireR: "sport" };
  const MAX: Build = { engine: 3, turbo: 2, ecu: 1, intake: 1, intercooler: 1, exhaust: "straight", diff: "twoWay", clutch: "twin", handbrake: "hydro", angleKit: "pro", suspension: "pro", widebody: 1, wing: "gt", bumperF: "stock", bumperR: "stock", skirts: "stock", face: 0, weight: 2, wheels: "xwide", tireF: "slick", tireR: "slick" };
  for (const car of CARS.filter((c) => c.dlc)) {
    it(`${car.model} ↔ ${car.peer}`, () => {
      expect(car.peer).toBeTruthy();
      const peer = carById(car.peer!);
      expect(peer.dlc).toBeUndefined();
      const a = performanceIndex(car, STOCK_BUILD, STOCK_TUNE, clear);
      const b = performanceIndex(peer, STOCK_BUILD, STOCK_TUNE, clear);
      expect(a.cls).toBe(b.cls);
      expect(a.pi).toBeLessThanOrEqual(b.pi);
      expect(performanceIndex(car, MID, STOCK_TUNE, clear).pi).toBeLessThanOrEqual(performanceIndex(peer, MID, STOCK_TUNE, clear).pi + 5);
      // потолок: мощность на тонну и угол при полной сборке не выше бесплатного аналога (+2% допуск)
      const pa = deriveParams(car, MAX, STOCK_TUNE, clear);
      const pb = deriveParams(peer, MAX, STOCK_TUNE, clear);
      expect(pa.hp / pa.mass).toBeLessThanOrEqual((pb.hp / pb.mass) * 1.02);
      expect(pa.maxLock).toBeLessThanOrEqual(pb.maxLock * 1.06);
      expect(car.tier).toBe(peer.tier);
    });
  }

  it("подписанные сборки бесплатны и дают только сетап, без деталей и мастерства", () => {
    const s = Object.assign(newSave(), { cash: 0 });
    const c = selectedCar(s);
    const sb = SIGNED_BUILDS.find((x) => x.baseId === c.carId)!;
    const before = { build: { ...c.build }, xp: c.xp, parts: [...c.ownedParts] };
    expect(applySignedBuild(s, c, sb.id).ok).toBe(true);
    expect(s.cash).toBe(0);
    expect(c.build).toEqual(before.build);
    expect(c.xp).toBe(before.xp);
    expect(c.ownedParts).toEqual(before.parts);
    expect(c.tune.camberF).toBe(PRO_TUNE.camberF);
    const other = SIGNED_BUILDS.find((x) => x.baseId !== c.carId)!;
    expect(applySignedBuild(s, c, other.id).ok).toBe(false);
  });
});

describe("спрос на барахолке — по игровому дню, а не по реальной дате", () => {
  afterEach(() => vi.useRealTimers());

  it("реальная дата не влияет на спрос и объявления", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-21T10:00:00Z"));
    const a = { d: demand("hoshiS5", 5), l: listings(5, 1000) };
    vi.setSystemTime(new Date("2027-03-02T23:00:00Z"));
    const b = { d: demand("hoshiS5", 5), l: listings(5, 1000) };
    expect(b).toEqual(a);
  });

  it("спрос меняется вместе с игровым днём", () => {
    const vals = new Set(Array.from({ length: 10 }, (_, d) => demand("hoshiS5", d + 1).toFixed(4)));
    expect(vals.size).toBeGreaterThan(5);
    for (const v of vals) expect(Number(v)).toBeGreaterThanOrEqual(0.8);
  });

  it("игровой день сменяется после ACTS_PER_DAY действий, ожидание в реальном времени ничего не меняет", () => {
    vi.useFakeTimers();
    const s = newSave();
    expect(gameDay(s)).toBe(1);
    vi.setSystemTime(Date.now() + 7 * 24 * 3600 * 1000);
    expect(gameDay(s)).toBe(1);
    for (let i = 0; i < ACTS_PER_DAY - 1; i++) expect(passTime(s)).toBe(false);
    expect(passTime(s)).toBe(true);
    expect(gameDay(s)).toBe(2);
    // заезд — тоже действие
    for (let i = 0; i < ACTS_PER_DAY; i++) rewardRun(s, 1000, "clear", true);
    expect(gameDay(s)).toBe(3);
  });

  it("задание дня зависит только от игрового дня и повторно не начисляется в тот же день", () => {
    expect(dailyChallenge(4)).toEqual(dailyChallenge(4));
    const s = newSave();
    const d = dailyChallenge(gameDay(s));
    const first = rewardRun(s, d.target, d.weather, true);
    expect(first.daily).toBe(true);
    if (gameDay(s) === d.day) expect(rewardRun(s, d.target, d.weather, true).daily).toBe(false);
  });

  it("продажа использует спрос текущего игрового дня сейва", () => {
    const s = Object.assign(newSave(), { cash: 0 });
    s.clock.day = 9;
    const car = newOwnedCar("hoshiS3");
    s.cars.push(car);
    const expected = marketValue(car, 9, 0);
    expect(sellOnMarket(s, car.uid).ok).toBe(true);
    expect(s.cash).toBe(expected);
  });

  it("анти-арбитраж: перепродажа в день покупки дешевле, машину из салона не продать дороже нового", () => {
    const s = Object.assign(newSave(), { cash: 1e6, rep: 1e5 });
    s.clock.day = 3;
    const l = listings(3, s.rep)[0];
    expect(buyListing(s, l).ok).toBe(true);
    const bought = s.cars[s.cars.length - 1];
    expect(bought.boughtDay).toBe(3);
    const tomorrow = marketValue(bought, 3, 0) / SAME_DAY_FLIP;
    expect(Math.abs(tomorrow - marketValue({ ...bought, boughtDay: 2 }, 3, 0))).toBeLessThan(2);
    for (let d = 1; d < 40; d++) {
      const corvo = newOwnedCar("corvoC");
      expect(marketValue(corvo, d, 0)).toBeLessThanOrEqual(Math.round(carById("corvoC").price * DEALER_CAP));
    }
  });
});
