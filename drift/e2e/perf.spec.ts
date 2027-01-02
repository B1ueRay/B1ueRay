/// <reference types="node" />
import { readFileSync, readdirSync, statSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { fileURLToPath } from "node:url";
import { test, expect, bootGame, bootDrive, drawCallsPerFrame, lowGraphics } from "./fixtures";

/**
 * Перф-бюджеты (смоук, не бенчмарк): размер JS-бандла и число draw calls за кадр в типовых сценах.
 * Бюджеты = текущее значение + запас ~25–50% под фичи, которые сейчас пилят (музыка, руль, КПП).
 * Превысили — это сигнал посмотреть, что раздуло (лишний импорт three/examples, меши без инстансинга…),
 * а не повод молча поднять цифру. Текущие значения — в docs/QA.md §«Перф-бюджеты».
 */

const DIST = fileURLToPath(new URL("../dist/", import.meta.url));

/** JS, который грузит страница: entry-скрипт + modulepreload из собранного HTML. */
function pageJs(html: string): { files: string[]; raw: number; gzip: number } {
  const src = readFileSync(DIST + html, "utf8");
  const files = [...src.matchAll(/(?:src|href)="\.?\/?(assets\/[^"]+\.js)"/g)].map((m) => m[1]);
  let raw = 0;
  let gzip = 0;
  for (const f of new Set(files)) {
    const buf = readFileSync(DIST + f);
    raw += buf.length;
    gzip += gzipSync(buf, { level: 9 }).length;
  }
  return { files: [...new Set(files)], raw, gzip };
}
const KB = 1024;

const BUDGET = {
  index: { raw: 1250 * KB, gzip: 340 * KB },
  drive: { raw: 1250 * KB, gzip: 340 * KB }, // +AWD/аэро по машинам и сэмпловый мотор (ленивый чанк) — было 320
  anyChunkRaw: 1150 * KB, // +PBR-текстуры асфальта/планарные отражения (рендер v2)
  totalAssets: 1500 * KB, // всё в dist/assets (JS + CSS + картинки), без запечённых карт
  /**
   * Draw calls за кадр зависят от того, сколько машин трафика попало в кадр (трафик случайный):
   * замеры 2026-12-29 (SwiftShader, 800×450): гараж 76; свободная езда 444…730; тест-драйв ~176.
   * Поэтому два вида бюджета: потолок кадра (худший случай — весь трафик в кадре) и детерминированный
   * бюджет «рисуемых объектов в сцене» (меши/линии), который не плавает от прогона к прогону.
   */
  drawCalls: { garageHigh: 110, freeDriveLow: 1200, testDriveLow: 450 },
  drawables: { freeDriveScene: 1500, testDriveScene: 500, perCar: 64, trafficCar: 3 }, // сейчас: см. docs/QA.md §0.4
};

/** Видимые меши/линии в сцене и в одной машине (верхняя граница draw calls без учёта отсечения по кадру). */
const drawables = (page: import("@playwright/test").Page, handle: "app" | "td") => page.evaluate((h) => {
  type O = { visible: boolean; isMesh?: boolean; isLine?: boolean; traverse(f: (o: O) => void): void };
  const count = (root: O) => { let n = 0; root.traverse((o) => { if (o.visible && (o.isMesh || o.isLine)) n++; }); return n; };
  const a = (window as unknown as Record<string, { world: { scene: O }; session: { car: { root: O }; trafficVis: { root: O }[] } }>)[h];
  return { scene: count(a.world.scene), car: count(a.session.car.root), traffic: a.session.trafficVis.length, trafficCar: a.session.trafficVis[0] ? count(a.session.trafficVis[0].root) : 0 };
}, handle);

test.describe("перф-бюджеты", () => {
  test("размер JS: страница игры, тест-драйва и каждый чанк в пределах бюджета", async () => {
    const idx = pageJs("index.html");
    const drv = pageJs("drive.html");
    test.info().annotations.push(
      { type: "index.html JS", description: `${(idx.raw / KB).toFixed(0)} KB raw / ${(idx.gzip / KB).toFixed(0)} KB gzip (${idx.files.join(", ")})` },
      { type: "drive.html JS", description: `${(drv.raw / KB).toFixed(0)} KB raw / ${(drv.gzip / KB).toFixed(0)} KB gzip (${drv.files.join(", ")})` },
    );
    expect(idx.files.length, "в index.html найден JS").toBeGreaterThan(0);
    expect(drv.files.length, "в drive.html найден JS").toBeGreaterThan(0);
    expect(idx.raw, "index.html JS raw").toBeLessThanOrEqual(BUDGET.index.raw);
    expect(idx.gzip, "index.html JS gzip").toBeLessThanOrEqual(BUDGET.index.gzip);
    expect(drv.raw, "drive.html JS raw").toBeLessThanOrEqual(BUDGET.drive.raw);
    expect(drv.gzip, "drive.html JS gzip").toBeLessThanOrEqual(BUDGET.drive.gzip);
    let total = 0;
    for (const f of readdirSync(DIST + "assets")) {
      const size = statSync(DIST + "assets/" + f).size;
      total += size;
      if (f.endsWith(".js")) expect(size, `чанк ${f}`).toBeLessThanOrEqual(BUDGET.anyChunkRaw);
    }
    expect(total, "dist/assets целиком").toBeLessThanOrEqual(BUDGET.totalAssets);
    // тест-драйв не должен тащить UI меню полной игры
    const mainOnly = idx.files.filter((f) => !drv.files.includes(f));
    expect(mainOnly.length, "у игры есть свой чанк, которого нет в тест-драйве").toBeGreaterThan(0);
  });

  test("draw calls за кадр: гараж (высокая графика) и свободная езда с трафиком (низкая)", async ({ page }) => {
    await bootGame(page);
    const garage = await drawCallsPerFrame(page, "app");
    await lowGraphics(page);
    await page.getByText("Свободная езда по городу").click();
    await expect(page.locator(".hud")).toBeVisible();
    await page.waitForTimeout(1500);
    const drive = await drawCallsPerFrame(page, "app");
    const obj = await drawables(page, "app");
    test.info().annotations.push({ type: "draw calls", description: `гараж ${garage.calls} (${garage.triangles} tris), свободная езда ${drive.calls} (${drive.triangles} tris, ${drive.geometries} geo, ${drive.textures} tex); объектов в сцене ${obj.scene}, в машине ${obj.car}, трафик ${obj.traffic}×${obj.trafficCar}` });
    expect(obj.traffic, "в свободной езде есть трафик").toBeGreaterThan(0);
    expect(obj.scene, "рисуемых объектов в сцене свободной езды").toBeLessThanOrEqual(BUDGET.drawables.freeDriveScene);
    expect(obj.car, "объектов в машине игрока").toBeLessThanOrEqual(BUDGET.drawables.perCar);
    expect(obj.trafficCar, "объектов в машине трафика").toBeLessThanOrEqual(BUDGET.drawables.perCar);
    expect(garage.calls).toBeGreaterThan(0);
    expect(garage.calls, "гараж").toBeLessThanOrEqual(BUDGET.drawCalls.garageHigh);
    expect(drive.calls).toBeGreaterThan(0);
    expect(drive.calls, "свободная езда").toBeLessThanOrEqual(BUDGET.drawCalls.freeDriveLow);
  });

  // BUG-14 (исправлено): машина трафика — одна сшитая геометрия на модель (кузов+отделка+стёкла+фары+колёса) с одним
  // «региональным» материалом + пятно тени (только вблизи), скрыта дальше видимости тумана/160 м. Было 444…730 draw calls.
  test("целевой бюджет: свободная езда с трафиком ≤ 300 draw calls — BUG-14", async ({ page }) => {
    await bootGame(page);
    await lowGraphics(page);
    await page.getByText("Свободная езда по городу").click();
    await expect(page.locator(".hud")).toBeVisible();
    await page.waitForTimeout(1500);
    const obj = await drawables(page, "app");
    expect(obj.traffic, "в свободной езде есть трафик").toBeGreaterThan(0);
    expect(obj.trafficCar, "объектов в машине трафика (кузов + пятно тени)").toBeLessThanOrEqual(BUDGET.drawables.trafficCar);
    let worst = 0;
    for (let i = 0; i < 3; i++) {
      worst = Math.max(worst, (await drawCallsPerFrame(page, "app")).calls);
      await page.waitForTimeout(400);
    }
    test.info().annotations.push({ type: "draw calls", description: `свободная езда, трафик ${obj.traffic}: худший кадр ${worst}` });
    expect(worst).toBeLessThanOrEqual(300);
  });

  test("draw calls за кадр: тест-драйв (низкая, 6 машин трафика)", async ({ page }) => {
    await bootDrive(page, { traffic: 6 });
    await page.locator("#bStart").click();
    await page.waitForTimeout(1500);
    const d = await drawCallsPerFrame(page, "td");
    const obj = await drawables(page, "td");
    test.info().annotations.push({ type: "draw calls", description: `тест-драйв ${d.calls} (${d.triangles} tris); объектов в сцене ${obj.scene}` });
    expect(obj.scene, "рисуемых объектов в сцене тест-драйва").toBeLessThanOrEqual(BUDGET.drawables.testDriveScene);
    expect(d.calls).toBeGreaterThan(0);
    expect(d.calls, "тест-драйв").toBeLessThanOrEqual(BUDGET.drawCalls.testDriveLow);
  });
});
