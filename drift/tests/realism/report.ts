/**
 * Оценка PASS/WARN/FAIL и markdown-отчёт REALISM (docs/REALISM_REPORT.md).
 * Правило: внутри эталонного диапазона — PASS; отклонение от ближайшей границы ≤ 30 % — WARN; больше — FAIL
 * («грубо нереалистично»).
 */
import { carById } from "../../src/data/cars";
import { STOCK_BUILD } from "../../src/data/parts";
import { lockDegrees, tireSpec } from "../../src/core/tuning";
import { tireForces } from "../../src/core/physics";
import { SURFACE_GRIP } from "../../src/data/world";
import type { Compound } from "../../src/data/parts";
import { firingFrequency, firingPattern } from "../../src/engine/audioWorkletEngine";
import type { CarBench } from "./harness";
import { GENERIC, SOURCES, refFor, type Range } from "./reference";

export type Grade = "PASS" | "WARN" | "FAIL";
export const FAIL_TOL = 0.3;

export function grade(v: number | null, r: Range, tol = FAIL_TOL): { g: Grade; dev: number } {
  if (v === null || !Number.isFinite(v)) return { g: "FAIL", dev: Infinity };
  if (v >= r.lo && v <= r.hi) return { g: "PASS", dev: 0 };
  const dev = v < r.lo ? (r.lo - v) / r.lo : (v - r.hi) / r.hi;
  return { g: dev <= tol ? "WARN" : "FAIL", dev: v < r.lo ? -dev : dev };
}

export interface MetricRow {
  carId: string;
  metric: string;
  value: string;
  ref: string;
  g: Grade;
  /** Знаковое отклонение от ближайшей границы (−0.2 = на 20 % ниже диапазона). */
  dev: number;
  note?: string;
}

const f = (x: number | null, d = 1): string => (x === null || !Number.isFinite(x) ? "—" : x.toFixed(d));
const rs = (r: Range, d = 1): string => `${r.lo.toFixed(d)}–${r.hi.toFixed(d)}`;

export function gradeCar(b: CarBench): MetricRow[] {
  const ref = refFor(b.carId);
  if (!ref) return [];
  const car = carById(b.carId);
  const rows: MetricRow[] = [];
  const add = (metric: string, v: number | null, r: Range, d: number, note?: string, gOverride?: Grade): void => {
    const { g, dev } = grade(v, r);
    rows.push({ carId: b.carId, metric, value: f(v, d), ref: rs(r, d), g: gOverride ?? g, dev, note });
  };
  add("0–100 км/ч, с", b.accel.t100, ref.t100, 2, b.accel.strategy);
  add("Максималка, км/ч", b.top.kmh, ref.topKmh, 0, `${b.top.limitedBy}, ${b.top.gear}-я`);
  add("100–0 км/ч (лучшая педаль), м", b.brake.best, ref.brake100, 1, `педаль ${Math.round(b.brake.bestPedal * 100)} %, пик ${b.brake.peakDecelG.toFixed(2)} g`);
  // педаль в пол: у машин с ABS она должна давать то же, что лучшая педаль; без ABS — блокировка честна
  {
    const { g, dev } = grade(b.brake.fullPedal, ref.brake100);
    const lockedWrong = ref.abs && b.brake.lockedAtFull;
    rows.push({
      carId: b.carId, metric: "100–0 км/ч (педаль в пол), м", value: f(b.brake.fullPedal, 1), ref: rs(ref.brake100, 1),
      g: lockedWrong && g === "PASS" ? "WARN" : g, dev,
      note: b.brake.lockedAtFull ? (ref.abs ? "колёса блокируются, а у оригинала ABS" : "блокировка (у оригинала нет ABS — честно)") : "без блокировки",
    });
  }
  add("Скидпад R40, g", b.skidpad.g, ref.skidG, 3, `${f(b.skidpad.kmh, 0)} км/ч, конец: ${b.skidpad.end}`);
  // дрифт на «низовом» сетапе
  {
    const d = b.drift;
    const held = d.held;
    let g: Grade = held ? "PASS" : d.holdSec >= 2.5 ? "WARN" : "FAIL";
    let note = `${f(d.meanDeg, 0)}° @ ${f(d.kmh, 0)} км/ч, ${d.gear}-я`;
    if (!held && ref.drift === "marginal") {
      g = "PASS";
      note += "; мощности мало — как в жизни";
    }
    rows.push({ carId: b.carId, metric: "Дрифт 30–50° ≥ 5 с (сварка+кит), с", value: f(d.holdSec, 1), ref: ref.drift === "yes" ? "≥ 5.0" : "маргинально", g, dev: 0, note });
  }
  // сток: открытый диф
  rows.push({
    carId: b.carId, metric: "Дрифт в стоке (диф игры: open), с", value: f(b.driftStock.holdSec, 1), ref: `реальный диф: ${ref.stockDiff}`,
    g: ref.stockDiff === "lsd" ? "WARN" : "PASS", dev: 0,
    note: ref.stockDiff === "lsd" ? "у оригинала заводской LSD, в игре сток = open" : "справочно",
  });
  {
    const h = b.handbrakeStock;
    const g1 = grade(h.t20, GENERIC.handbrakeT20);
    const g2 = grade(h.lossKmh, GENERIC.handbrakeLossKmh);
    const order: Grade[] = ["PASS", "WARN", "FAIL"];
    const g = order[Math.max(order.indexOf(g1.g), order.indexOf(g2.g))];
    rows.push({
      carId: b.carId, metric: "Ручник 60 км/ч: до 20°, с / потеря, км/ч", value: `${f(h.t20, 2)} / ${f(h.lossKmh, 1)}`,
      ref: `${rs(GENERIC.handbrakeT20, 1)} / ${rs(GENERIC.handbrakeLossKmh, 0)}`, g, dev: Math.max(Math.abs(g1.dev), Math.abs(g2.dev)),
      note: `пик ${f(h.peakSlipDeg, 0)}°, зад ${h.rearLocked ? "блок." : "не блок."}`,
    });
  }
  add("C_d·A, м²", b.cdA, ref.cdA, 3, "одинаковый drag у всех машин");
  add("Масса, кг", car.massKg, ref.massKg, 0);
  add("Доля массы на перёд", car.weightFront, ref.weightFront, 2);
  add("Пик момента, Н·м", b.peakTorqueNm, ref.peakTorqueNm, 0);
  add("Угол колёс (сток), °", lockDegrees(car, STOCK_BUILD), GENERIC.stockLockDeg, 0);
  return rows;
}

/** Звук: основной тон вспышек против формулы f = rpm/60 · (цилиндры/2) (4-тактный) или rpm/60 · роторы. */
export function audioRows(carIds: string[]): MetricRow[] {
  const out: MetricRow[] = [];
  for (const id of carIds) {
    const c = carById(id);
    const pat = firingPattern(c.cylinders, !!c.rotary, c.engine);
    for (const rpm of [900, c.redline]) {
      const game = firingFrequency(pat, rpm);
      const real = c.rotary ? (rpm / 60) * c.cylinders : (rpm / 60) * (c.cylinders / 2);
      const dev = (game - real) / real;
      out.push({ carId: id, metric: `f0 вспышек @ ${rpm} rpm, Гц`, value: game.toFixed(1), ref: real.toFixed(1), g: Math.abs(dev) < 0.01 ? "PASS" : Math.abs(dev) < 0.3 ? "WARN" : "FAIL", dev });
    }
  }
  return out;
}

/** Реальные ориентиры шин: пик угла увода и пиковый μ (сухо, номинальная нагрузка). */
export const TIRE_REF: Partial<Record<Compound, { alpha: Range; mu: Range; label: string }>> = {
  street: { alpha: { lo: 6, hi: 10 }, mu: { lo: 0.9, hi: 1.1 }, label: "дорожная (touring/UHP)" },
  sport: { alpha: { lo: 5, hi: 9 }, mu: { lo: 1.0, hi: 1.2 }, label: "спорт (200–300 treadwear)" },
  drift: { alpha: { lo: 6, hi: 11 }, mu: { lo: 1.0, hi: 1.15 }, label: "дрифт-полуслик (200 TW)" },
  slick: { alpha: { lo: 4, hi: 7 }, mu: { lo: 1.2, hi: 1.4 }, label: "полуслик/слик (100 TW)" },
};

/** Шина: угол пика боковой силы и пиковый μ при Fz = 3500 Н на сухом (модель шины игры). */
export function tireRows(): MetricRow[] {
  const out: MetricRow[] = [];
  for (const c of Object.keys(TIRE_REF) as Compound[]) {
    const ref = TIRE_REF[c]!;
    const t = tireSpec(c);
    const mu = SURFACE_GRIP.dry[c];
    let best = 0;
    let bestA = 0;
    for (let a = 0.2; a <= 25; a += 0.1) {
      const fy = Math.abs(tireForces(t, 3500, mu, 0, Math.tan((a * Math.PI) / 180))[1]);
      if (fy > best) {
        best = fy;
        bestA = a;
      }
    }
    const ga = grade(bestA, ref.alpha);
    const gm = grade(best / 3500, ref.mu);
    out.push({ carId: c, metric: `пик угла увода, ° (${ref.label})`, value: bestA.toFixed(1), ref: rs(ref.alpha, 0), g: ga.g, dev: ga.dev });
    out.push({ carId: c, metric: `пиковый μy (${ref.label})`, value: (best / 3500).toFixed(2), ref: rs(ref.mu, 2), g: gm.g, dev: gm.dev, note: `скольжение/пик = ${t.slide.toFixed(2)}` });
  }
  return out;
}

const ICON: Record<Grade, string> = { PASS: "✅ PASS", WARN: "⚠️ WARN", FAIL: "❌ FAIL" };

export function renderReport(benches: CarBench[], opts: { full: boolean; seconds: number }): string {
  const rows = benches.flatMap(gradeCar);
  const audio = audioRows(benches.map((b) => b.carId));
  const tires = tireRows();
  const all = [...rows, ...audio, ...tires];
  const count = (g: Grade): number => all.filter((r) => r.g === g).length;
  const L: string[] = [];
  L.push(`_Сгенерировано харнессом \`tests/realism.bench.test.ts\` (${opts.full ? "весь ростер" : "быстрый набор"}, ${benches.length} машин, ${opts.seconds.toFixed(1)} с). Не править руками — перезапустить._`);
  L.push("");
  L.push(`**Итого:** ${count("PASS")} PASS · ${count("WARN")} WARN · ${count("FAIL")} FAIL (из ${all.length} проверок).`);
  L.push("");
  // сводная матрица
  const metrics = [...new Set(rows.map((r) => r.metric))];
  L.push("### Сводная матрица (машина × метрика)");
  L.push("");
  L.push(`| Машина | ${metrics.map((m) => m.replace(/,.*$/, "")).join(" | ")} |`);
  L.push(`|---|${metrics.map(() => "---").join("|")}|`);
  for (const b of benches) {
    const rr = rows.filter((r) => r.carId === b.carId);
    const ref = refFor(b.carId);
    L.push(`| **${b.carId}**${ref?.derived ? "*" : ""} | ${metrics.map((m) => { const x = rr.find((r) => r.metric === m); return x ? `${x.g === "PASS" ? "✅" : x.g === "WARN" ? "⚠️" : "❌"} ${x.value}` : "—"; }).join(" | ")} |`);
  }
  L.push("");
  L.push("\\* — вымышленная машина, эталон выведен от аналога.");
  L.push("");
  // детально по машинам
  L.push("### Детально по машинам");
  for (const b of benches) {
    const ref = refFor(b.carId);
    L.push("");
    L.push(`#### ${b.carId} — ${ref?.archetype ?? "?"}${ref?.derived ? " (эталон выведен)" : ""}`);
    L.push("");
    L.push("| Метрика | Игра | Реальность | Оценка | Отклонение | Примечание |");
    L.push("|---|---|---|---|---|---|");
    for (const r of rows.filter((x) => x.carId === b.carId)) {
      L.push(`| ${r.metric} | ${r.value} | ${r.ref} | ${ICON[r.g]} | ${r.dev === 0 ? "—" : `${r.dev > 0 ? "+" : ""}${(r.dev * 100).toFixed(0)} %`} | ${r.note ?? ""} |`);
    }
    if (ref) L.push(`\nИсточники: ${ref.sources.map((s) => `[${s}](${SOURCES[s]})`).join(", ")}`);
  }
  L.push("");
  L.push("### Шины (модель игры, Fz = 3500 Н, сухо)");
  L.push("");
  L.push("| Компаунд | Метрика | Игра | Реальность | Оценка | Примечание |");
  L.push("|---|---|---|---|---|---|");
  for (const r of tires) L.push(`| ${r.carId} | ${r.metric} | ${r.value} | ${r.ref} | ${ICON[r.g]} | ${r.note ?? ""} |`);
  L.push("");
  L.push("### Звук: основной тон вспышек");
  L.push("");
  L.push("| Машина | Метрика | Игра | Формула | Оценка |");
  L.push("|---|---|---|---|---|");
  for (const r of audio) L.push(`| ${r.carId} | ${r.metric} | ${r.value} | ${r.ref} | ${ICON[r.g]} |`);
  return L.join("\n");
}

export const AUTO_BEGIN = "<!-- REALISM:AUTO:BEGIN -->";
export const AUTO_END = "<!-- REALISM:AUTO:END -->";

/** Вставляет авто-блок между маркерами, сохраняя ручной анализ вокруг. */
export function spliceReport(existing: string | null, auto: string): string {
  const block = `${AUTO_BEGIN}\n${auto}\n${AUTO_END}`;
  if (existing && existing.includes(AUTO_BEGIN) && existing.includes(AUTO_END)) {
    const a = existing.indexOf(AUTO_BEGIN);
    const z = existing.indexOf(AUTO_END) + AUTO_END.length;
    return existing.slice(0, a) + block + existing.slice(z);
  }
  return `# REALISM_REPORT — физика против реальности\n\n${block}\n`;
}
