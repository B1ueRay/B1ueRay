import { describe, expect, it } from "vitest";
import { CARS, DLC_PACKS, carById } from "../src/data/cars";
import { PARTS, partOf, type BuildKey } from "../src/data/parts";
import { LOCATIONS, WEATHERS } from "../src/data/world";
import { NO_DAMAGE, repairJobs } from "../src/core/damage";
import {
  STAGES, buyCar, carLocked, demoSetPack, deserialize, gameDay, mulberry32, newSave, rewardRun, scout, selectedCar, serialize,
  startInstall, startRepair, startRestore, restoreCost, tick, type SaveData,
} from "../src/core/game";
import { EVENTS, buyListing, enterEvent, finishEvent, listings, marketValue, partsValue, sellOnMarket } from "../src/core/events";
import { performanceIndex } from "../src/core/tuning";
import { weatherById } from "../src/data/world";

/**
 * Фазз экономики: тысячи случайных действий игрока подряд. После каждого — инварианты сейва.
 * Ловит «ушёл в минус», «пропала выбранная машина», «сейв не переживает перезагрузку» и т.п.
 */

function checkInvariants(s: SaveData, where: string, deep: boolean): void {
  expect(Number.isFinite(s.cash), `${where}: cash=${s.cash}`).toBe(true);
  expect(s.cash, `${where}: cash`).toBeGreaterThanOrEqual(0);
  expect(Number.isFinite(s.rep) && s.rep >= 0, `${where}: rep=${s.rep}`).toBe(true);
  expect(s.cars.length, where).toBeGreaterThan(0);
  expect(s.cars.some((c) => c.uid === s.selected), `${where}: selected`).toBe(true);
  expect(new Set(s.cars.map((c) => c.uid)).size, `${where}: дубли uid`).toBe(s.cars.length);
  for (const c of s.cars) {
    if (!deep) continue;
    expect(() => carById(c.carId), where).not.toThrow();
    for (const k of Object.keys(c.build) as BuildKey[]) expect(() => partOf(k, c.build[k]), `${where}: ${k}`).not.toThrow();
    for (const st of STAGES) expect(c.condition[st] >= 0 && c.condition[st] <= 100, `${where}: ${st}`).toBe(true);
  }
  for (const [k, n] of Object.entries(s.inventory)) expect(n, `${where}: inventory ${k}`).toBeGreaterThanOrEqual(0);
  expect(s.clock.acts).toBeLessThan(3);
}

function fuzz(seed: number, ops: number): SaveData {
  const r = mulberry32(seed);
  const pick = <T>(a: readonly T[]): T => a[Math.floor(r() * a.length)];
  let s = newSave();
  let now = 1_000_000;
  for (let i = 0; i < ops; i++) {
    const op = Math.floor(r() * 12);
    const c = pick(s.cars);
    switch (op) {
      case 0: buyCar(s, pick(CARS).id); break;
      case 1: sellOnMarket(s, c.uid); break;
      case 2: { const l = listings(gameDay(s), s.rep); buyListing(s, pick(l)); break; }
      case 3: scout(s, pick(LOCATIONS).id, r); break;
      case 4: startInstall(s, c, pick(PARTS), now); break;
      case 5: startRestore(s, c, pick(STAGES), now); break;
      case 6: { if (c.damage) { const j = repairJobs(c.damage, carById(c.carId).tier); if (j.length) startRepair(s, c, pick(j), now); } else c.damage = { ...NO_DAMAGE, bumperF: r(), engine: r() * 0.5, toeShiftF: r() - 0.5 }; break; }
      case 7: { const w = pick(WEATHERS).id; if (!carLocked(s, selectedCar(s))) rewardRun(s, Math.floor(r() * 60000), w, r() < 0.5); break; }
      case 8: {
        const ev = pick(EVENTS);
        const sc = selectedCar(s);
        const cls = performanceIndex(carById(sc.carId), sc.build, sc.tune, weatherById(ev.weather)).cls;
        if (enterEvent(s, ev, cls).ok) finishEvent(s, ev, ev.mode === "timeAttack" ? 60 + r() * 60 : r() * ev.par * 1.5, new Date(now));
        break;
      }
      // только включение пакетов: выключение пакета при DLC-машине в гараже не переживает перезагрузку (BUG-01,
      // отдельный тест ниже) — чтобы фазз ловил новые баги, а не падал на известном
      case 9: demoSetPack(s, pick(DLC_PACKS).id, true); break;
      case 10: now += Math.floor(r() * 120_000); tick(s, now); break;
      case 11: s.selected = c.uid; break;
    }
    if (op === 0 && r() < 0.05) s.cash += 50_000; // иногда «накопил» — чтобы доходить до дорогих веток
    checkInvariants(s, `seed ${seed} op#${i} (${op})`, i % 25 === 0);
    if (i % 150 === 0) {
      const back = deserialize(serialize(s))!;
      expect(back, `seed ${seed} op#${i}: круг сейва`).toEqual(JSON.parse(JSON.stringify(s)));
      s = back; // дальше играем «после перезагрузки»
    }
  }
  return s;
}

describe("фазз экономики: 4 игрока × 800 случайных действий", () => {
  for (const seed of [1, 2, 3, 4]) it(`сид ${seed}: инварианты держатся после каждого действия, сейв переживает перезагрузку`, () => {
    const s = fuzz(seed, 800);
    expect(s.stats.runs + s.stats.trips).toBeGreaterThan(50);
  });
});

describe("DLC и сейв", () => {
  // BUG-01 (high, монетизация): migrate() при КАЖДОЙ загрузке (а не только при миграции v1 → v2) помечает пакет
  // купленным, если в гараже есть хоть одна его машина: `for (const p of DLC_PACKS) if (cars.some(...)) dlc[p.id] = true`.
  // (1) Выключил/вернул DLC (в релизе — refund / Family Sharing) → перезагрузка → пакет снова «куплен».
  // (2) Дописал в сейв любую машину пакета (контрольная сумма лишь пишет warning) → весь пакет открыт бесплатно.
  // Фикс: выполнять это правило только если исходный s.v === 1 (или при наличии s.carbon).
  it("выключенный пакет остаётся выключенным после перезагрузки, даже если его машина в гараже — BUG-01", () => {
    const s = Object.assign(newSave(), { cash: 1e6, rep: 1e5 });
    demoSetPack(s, "legends", true);
    buyCar(s, "kitsune");
    demoSetPack(s, "legends", false);
    const back = deserialize(serialize(s))!;
    expect(back.dlc.legends).toBe(false);
    expect(carLocked(back, back.cars.find((c) => c.carId === "kitsune")!)).toBe(true);
  });
});

describe("рынок: анти-арбитраж", () => {
  /** Купить объявление дня `day` и вернуть [цена покупки, цена продажи без реставрации на день day+k]. */
  const flip = (day: number, idx: number, k: number): [number, number, string] => {
    const l = listings(day, 99_999)[idx];
    const s = Object.assign(newSave(), { cash: 1e7, rep: 99_999 });
    s.clock.day = day;
    buyListing(s, l);
    const car = s.cars[s.cars.length - 1];
    return [l.price, marketValue(car, day + k, partsValue(car)), `${l.id} ${l.carId}`];
  };

  // BUG-04 (high, экономика): «купил на барахолке → продал, ничего не делая» почти всегда в плюсе.
  // listings(): цена = price·(0.18 + cond·0.45); реальное состояние makeWreck() — от cond·0.8 до 0.75 по узлам;
  // marketValue() = price·(0.2 + 0.65·cond²)·спрос(0.8…1.35). На 1200 объявлениях (дни 1–200):
  // перепродажа В ТОТ ЖЕ день в плюсе в 42% случаев (SAME_DAY_FLIP = 0.85 не спасает), а при продаже
  // в лучший из 5 следующих дней — в 96% случаев, в среднем ×1.33, максимум ×2.31.
  // Это бесконечные деньги без реставрации (ломает «Купи дёшево, восстанови, продай», MARKET.md §8.3).
  it("перепродажа невосстановленной машины в тот же день не приносит прибыли — BUG-04", () => {
    const bad: string[] = [];
    for (let day = 1; day <= 60; day++)
      for (let i = 0; i < 6; i++) {
        const [buy, sell, id] = flip(day, i, 0);
        if (sell > buy) bad.push(`${id}: ${buy} → ${sell}`);
      }
    expect(bad.slice(0, 5)).toEqual([]);
  });

  it("перепродажа невосстановленной машины в любой из 5 следующих дней — не больше +5% — BUG-04", () => {
    const bad: string[] = [];
    for (let day = 1; day <= 60; day++)
      for (let i = 0; i < 6; i++)
        for (let k = 1; k <= 5; k++) {
          const [buy, sell, id] = flip(day, i, k);
          if (sell > buy * 1.05) bad.push(`${id} +${k}д: ${buy} → ${sell}`);
        }
    expect(bad.slice(0, 5)).toEqual([]);
  });

  it("перепродажа в тот же день дешевле, чем на следующий при том же спросе (SAME_DAY_FLIP применяется)", () => {
    for (let day = 1; day <= 30; day++)
      for (let i = 0; i < 6; i++) {
        const l = listings(day, 99_999)[i];
        const s = Object.assign(newSave(), { cash: 1e7, rep: 99_999 });
        s.clock.day = day;
        buyListing(s, l);
        const car = s.cars[s.cars.length - 1];
        const same = marketValue(car, day, 0);
        const asIfOld = marketValue({ ...car, boughtDay: day - 1 }, day, 0);
        expect(same).toBeLessThan(asIfOld);
      }
  });

  it("после полной реставрации перепродажа может быть в плюсе (цикл «купи → восстанови → продай» жив) — BUG-04", () => {
    let profitable = 0, total = 0;
    for (let day = 1; day <= 60; day++)
      for (let i = 0; i < 6; i++) {
        const l = listings(day, 99_999)[i];
        const s = Object.assign(newSave(), { cash: 1e7, rep: 99_999 });
        s.clock.day = day;
        buyListing(s, l);
        const car = s.cars[s.cars.length - 1];
        const restore = STAGES.reduce((a, st) => a + restoreCost(car, st).cash, 0);
        for (const st of STAGES) car.condition[st] = 100;
        let best = 0;
        for (let k = 1; k <= 5; k++) best = Math.max(best, marketValue(car, day + k, 0));
        total++;
        if (best > l.price + restore) profitable++;
      }
    expect(profitable / total).toBeGreaterThan(0.3);
  });

  it("одно объявление нельзя купить дважды, и это переживает сохранение", () => {
    const s = Object.assign(newSave(), { cash: 1e7, rep: 99_999 });
    const l = listings(gameDay(s), s.rep)[0];
    expect(buyListing(s, l).ok).toBe(true);
    const back = deserialize(serialize(s))!;
    expect(buyListing(back, l).ok).toBe(false);
  });
});
