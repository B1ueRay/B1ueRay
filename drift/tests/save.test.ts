import { afterEach, describe, expect, it, vi } from "vitest";
import { carById } from "../src/data/cars";
import { STOCK_BUILD, STOCK_TUNE, TUNE_SLIDERS, type Tune } from "../src/data/parts";
import { deriveParams } from "../src/core/tuning";
import { weatherById } from "../src/data/world";
import {
  buyCar, deserialize, exportTune, hashStr, importTune, loadSave, makeWreck, mulberry32, newSave, rewardRun, scout, selectedCar,
  serialize, startInstall, startRestore, storeSave, type SaveData,
} from "../src/core/game";
import { NO_DAMAGE } from "../src/core/damage";
import { resolveMatch, setupMatch, submitBoard } from "../src/core/competitive";
import { PARTS } from "../src/data/parts";
import { LOCATIONS } from "../src/data/world";
import { memoryStorage } from "./helpers";

const KEY = "sideways-syndicate-save";
const SALT = "s1dew4ys";
const wrap = (body: string) => JSON.stringify({ body, sum: hashStr(SALT + body) });

/** «Прожитой» сейв: несколько машин, повреждения, установка в процессе, инвентарь, рейтинг, таблицы. */
function richSave(): SaveData {
  const s = Object.assign(newSave(), { cash: 250_000, rep: 9000 });
  buyCar(s, "hoshiS5");
  const c = selectedCar(s);
  c.damage = { ...NO_DAMAGE, bumperF: 0.4, toeShiftF: 1.2 };
  c.xp = 50_000;
  startInstall(s, c, PARTS.find((p) => p.slot === "engine" && p.value === 1)!, 1_000);
  s.cars.push(makeWreck("vogelE3", mulberry32(1), 0.2));
  startRestore(s, s.cars[s.cars.length - 1], "body", 2_000);
  const rnd = mulberry32(9);
  for (let i = 0; i < 30; i++) scout(s, LOCATIONS[i % LOCATIONS.length].id, rnd);
  rewardRun(s, 42_000, "rain", true);
  const now = new Date("2026-12-20T12:00:00Z");
  resolveMatch(s.comp, setupMatch(s.comp, "duel", now, mulberry32(4)), 30_000, "B", 1, now);
  submitBoard(s.comp, "t|B|clear", { name: "me", value: 5000, car: "hoshiS5", date: now.toISOString() }, "drift");
  s.mapChoice = { kind: "random", seed: 123456, theme: "port" };
  s.settings.uiScale = 1.25;
  s.settings.bindings.keys.throttle = ["KeyI"];
  return s;
}

describe("сейв: круговой прогон", () => {
  afterEach(() => vi.restoreAllMocks());

  it("serialize → deserialize возвращает тот же сейв (глубокое равенство)", () => {
    const s = richSave();
    const back = deserialize(serialize(s));
    expect(back).toEqual(JSON.parse(JSON.stringify(s)));
  });

  it("двойной круг стабилен: serialize(deserialize(x)) === x", () => {
    const raw = serialize(richSave());
    expect(serialize(deserialize(raw)!)).toBe(raw);
  });

  it("storeSave → loadSave через localStorage", () => {
    const st = memoryStorage();
    const s = richSave();
    storeSave(st, s);
    expect(st.getItem(KEY)).toBeTruthy();
    expect(loadSave(st)).toEqual(JSON.parse(JSON.stringify(s)));
  });

  it("новый игрок (пустой storage или storage недоступен) получает новый сейв", () => {
    expect(loadSave(memoryStorage()).cash).toBe(newSave().cash);
    expect(loadSave(undefined).cars.length).toBe(1);
  });

  it("квота/приватный режим: storeSave не бросает, loadSave с падающим getItem — новый сейв", () => {
    const broken = { getItem: () => { throw new Error("SecurityError"); }, setItem: () => { throw new Error("QuotaExceededError"); } } as unknown as Storage;
    expect(() => storeSave(broken, newSave())).not.toThrow();
    expect(loadSave(broken).v).toBe(2);
  });
});

describe("сейв: повреждённые данные", () => {
  afterEach(() => vi.restoreAllMocks());

  const garbage: [string, string][] = [
    ["пустая строка", ""],
    ["не JSON", "}{not json"],
    ["обрезанный JSON", serialize(newSave()).slice(0, 200)],
    ["тело не JSON", JSON.stringify({ body: "{{{", sum: 0 })],
    ["тело = null", wrap("null")],
    ["нет поля body", JSON.stringify({ sum: 1 })],
    ["JSON-число", "42"],
    ["массив", "[1,2,3]"],
    ["cars = null", wrap(JSON.stringify({ ...newSave(), cars: null }))],
  ];
  for (const [name, raw] of garbage) {
    it(`${name}: loadSave не падает и даёт рабочий сейв`, () => {
      vi.spyOn(console, "warn").mockImplementation(() => undefined);
      const s = loadSave(memoryStorage({ [KEY]: raw }));
      expect(s.v).toBe(2);
      expect(s.cars.length).toBeGreaterThan(0);
      expect(selectedCar(s)).toBeDefined();
      expect(() => carById(selectedCar(s).carId)).not.toThrow();
    });
  }

  it("подправленный руками сейв (контрольная сумма не сошлась) загружается с предупреждением", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const body = JSON.stringify({ ...newSave(), cash: 999_999 });
    const s = deserialize(JSON.stringify({ body, sum: 12345 }));
    expect(warn).toHaveBeenCalledOnce();
    expect(s!.cash).toBe(999_999);
  });

  it("сейв без новых полей (старая версия) дополняется значениями по умолчанию", () => {
    const old = newSave() as unknown as Record<string, unknown>;
    for (const k of ["clock", "dlc", "mapChoice", "comp", "inventory", "best", "settings"]) delete old[k];
    const s = deserialize(wrap(JSON.stringify(old)))!;
    expect(s.clock).toEqual({ day: 1, acts: 0 });
    expect(s.dlc).toEqual({});
    expect(s.mapChoice.kind).toBe("classic");
    expect(s.comp).toBeDefined();
    expect(s.inventory).toEqual({});
    expect(s.settings.bindings.keys.throttle.length).toBeGreaterThan(0);
  });

  it("машина без новых деталей/тюна в сейве получает стоковые значения", () => {
    const base = newSave();
    const c = base.cars[0] as unknown as Record<string, unknown>;
    c.build = { engine: 2 };
    c.tune = { camberF: -3 };
    c.condition = { body: 40 };
    const s = deserialize(wrap(JSON.stringify(base)))!;
    expect(s.cars[0].build).toEqual({ ...STOCK_BUILD, engine: 2 });
    expect(s.cars[0].tune).toEqual({ ...STOCK_TUNE, camberF: -3 });
    expect(s.cars[0].condition.body).toBe(40);
    expect(s.cars[0].condition.engine).toBe(100);
  });

  it("пустой гараж и выбранная несуществующая машина чинятся при загрузке", () => {
    const s1 = deserialize(wrap(JSON.stringify({ ...newSave(), cars: [] })))!;
    expect(s1.cars.length).toBe(1);
    expect(selectedCar(s1).uid).toBe(s1.selected);
    const s2 = deserialize(wrap(JSON.stringify({ ...newSave(), selected: "nope" })))!;
    expect(s2.selected).toBe(s2.cars[0].uid);
  });

  // BUG-02 (high): migrate() не проверяет машины в сейве. Машина с неизвестным carId (удалённая/переименованная
  // в обновлении, чужой мод, ручная правка) проходит загрузку, а потом carById() бросает «Unknown car» в
  // App.refreshGarageCar() → boot() показывает «Не удалось запустить графику» — игра не стартует, пока
  // игрок не почистит localStorage (весь прогресс потерян). То же для неизвестной детали (partOf() бросает,
  // а deriveParams() даёт NaN: exhaust «titanium» → powerMultiplier = NaN).
  it.skip("сейв с неизвестной машиной/деталью загружается без падения — BUG-02", () => {
    const base = newSave();
    const ghost = { ...base.cars[0], uid: "ghost", carId: "deletedCar2025" };
    const weird = { ...base.cars[0], uid: "weird", build: { ...STOCK_BUILD, exhaust: "titanium" } };
    const s = deserialize(wrap(JSON.stringify({ ...base, cars: [ghost, weird], selected: "ghost" })))!;
    for (const c of s.cars) {
      expect(() => carById(c.carId)).not.toThrow();
      const p = deriveParams(carById(c.carId), c.build, c.tune, weatherById("clear"));
      expect(Number.isFinite(p.powerW)).toBe(true);
    }
  });
});

describe("коды тюна", () => {
  it("export → import возвращает тот же тюн (с точностью до 0.01)", () => {
    const t: Tune = { ...STOCK_TUNE, camberF: -4.25, toeR: 0.15, pressureR: 2.65, finalDrive: 1.07, heightF: -45 };
    const back = importTune(exportTune(t))!;
    for (const k of Object.keys(t) as (keyof Tune)[]) expect(back[k]).toBeCloseTo(t[k], 2);
  });

  it("крайние значения каждого ползунка проходят круг", () => {
    for (const sl of TUNE_SLIDERS)
      for (const v of [sl.min, sl.max]) expect(importTune(exportTune({ ...STOCK_TUNE, [sl.key]: v }))![sl.key]).toBeCloseTo(v, 2);
  });

  it("мусор отвергается без исключений", () => {
    for (const code of ["", "SS1-", "SS2-MTIz", "hello", "SS1-!!!!", "SS1-" + btoa("1,2,3"), "SS1-" + btoa("a,b,c,d,e,f,g,h,i,j,k,l,m,n,o,p,q,r")])
      expect(importTune(code), code).toBeNull();
  });

  // BUG-05 (medium): importTune() принимает любые конечные числа, без проверки диапазонов TUNE_SLIDERS
  // (docs/QA.md §1.1: «значения вне диапазонов отвергаются»). Код «давление 50 бар, главная пара ×0,
  // развал +90°» применяется к машине: finalDrive = 0 → машина не едет, давление 50 → muF < 0.
  // Пустые поля ("SS1-" + btoa(",,,,…")) тоже проходят и становятся нулями.
  it.skip("значения вне диапазонов ползунков отвергаются (или зажимаются) — BUG-05", () => {
    const keys = Object.keys(STOCK_TUNE);
    const evil = "SS1-" + btoa(keys.map((k) => (k === "pressureF" ? 5000 : k === "finalDrive" ? 0 : 0)).join(","));
    const t = importTune(evil);
    if (t) for (const sl of TUNE_SLIDERS) {
      expect(t[sl.key], sl.key).toBeGreaterThanOrEqual(sl.min);
      expect(t[sl.key], sl.key).toBeLessThanOrEqual(sl.max);
    }
    expect(importTune("SS1-" + btoa(keys.map(() => "").join(",")))).toBeNull();
  });
});
