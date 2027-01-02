import { describe, expect, it } from "vitest";
import type { CarSpec } from "../src/data/cars";
import { STOCK_TUNE } from "../src/data/parts";
import { WEATHERS } from "../src/data/world";
import { TUNE_MAX, TUNE_MIN, buildMatrix, chaosTape, params, runTape } from "./helpers";

/**
 * Матрица «каждая машина × каждая сборка × крайние настройки × «злой» ввод»: нигде не должно появиться NaN/Infinity.
 * Вынесено в модуль и вызывается из двух тест-файлов (половины машин), чтобы vitest гонял их параллельно —
 * это самый тяжёлый тест набора.
 */
export function defineNanMatrix(cars: CarSpec[], label: string): void {
describe(`нет NaN/Infinity: каждая машина × сборка × крайние настройки × «злой» ввод (${label})`, () => {
  // 17 машин × ~41 сборка × 3 тюна (сток / все ползунки в минимум / в максимум) ≈ 2100 прогонов по 2 с
  for (const car of cars) {
    it(car.id, () => {
      const fails: string[] = [];
      let n = 0;
      for (const { name, build } of buildMatrix(car.id)) {
        for (const [tn, tune] of [["stock", STOCK_TUNE], ["min", TUNE_MIN], ["max", TUNE_MAX]] as const) {
          n++;
          const weather = WEATHERS[n % WEATHERS.length].id;
          const p = params(car.id, build, tune, weather);
          for (const [k, v] of Object.entries(p)) if (typeof v === "number" && !Number.isFinite(v)) fails.push(`${name}/${tn}: param ${k}=${v}`);
          const r = runTape(p, chaosTape(n * 31 + car.id.length, 240));
          if (r.bad) fails.push(`${name}/${tn}/${weather}: ${r.bad} на шаге ${r.at}`);
        }
      }
      expect(fails).toEqual([]);
    });
  }

});
}
