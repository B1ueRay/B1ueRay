import { test as base, expect, type Page } from "@playwright/test";

/**
 * Общие фикстуры E2E:
 *  - `consoleGuard` (auto): собирает pageerror и console.error со всех страниц теста и валит тест,
 *    если они были (требование «нет ошибок нигде»). Предупреждения SwiftShader («GPU stall due to ReadPixels»)
 *    — это warning, а не error, и сюда не попадают.
 *  - помощники для игры: ожидание бута, «лёгкая» графика, замер draw calls и FPS.
 */

export interface PageProblems {
  errors: string[];
  /** Разрешить ошибку по шаблону в конкретном тесте (например, тест на битый сейв). */
  allow(re: RegExp): void;
}

export const test = base.extend<{ problems: PageProblems }>({
  problems: [
    async ({ context }, use, testInfo) => {
      const errors: string[] = [];
      const allowed: RegExp[] = [];
      const watch = (page: Page) => {
        page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
        page.on("console", (m) => {
          if (m.type() === "error") errors.push(`console.error: ${m.text()}`);
        });
        page.on("requestfailed", (r) => {
          // аудио/фоновые запросы, прерванные закрытием страницы, — не ошибка приложения
          if (!/ERR_ABORTED/.test(r.failure()?.errorText ?? "")) errors.push(`requestfailed: ${r.url()} ${r.failure()?.errorText}`);
        });
      };
      context.pages().forEach(watch);
      context.on("page", watch);
      await use({ errors, allow: (re) => allowed.push(re) });
      const real = errors.filter((e) => !allowed.some((re) => re.test(e)));
      if (real.length) await testInfo.attach("page-errors.txt", { body: real.join("\n"), contentType: "text/plain" });
      expect(real, "в консоли/на странице не должно быть ошибок").toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };

type Handle = "app" | "td";

/** Полная игра (index.html) загрузилась: App создан, бут-экран скрыт, есть вкладки меню. */
export async function bootGame(page: Page, url = "/index.html"): Promise<void> {
  await page.goto(url);
  // ждём либо App, либо экран ошибки бута (boot() в main.ts пишет «Не удалось запустить…») — чтобы падать сразу и с причиной
  await page.waitForFunction(() => !!(window as unknown as { app?: unknown }).app || /Не удалось/.test(document.getElementById("boot")?.textContent ?? ""), null, { timeout: 60_000 });
  const bootError = await page.evaluate(() => ((window as unknown as { app?: unknown }).app ? "" : document.getElementById("boot")?.textContent ?? ""));
  expect(bootError, "экран ошибки запуска").toBe("");
  await expect(page.locator("#boot")).toHaveClass(/gone/);
}

/** Тест-драйв (drive.html): TestDrive создан, кнопка «Поехали» доступна. */
export async function bootDrive(page: Page, prefs: Record<string, unknown> = {}): Promise<void> {
  // настройки тест-драйва хранятся в localStorage до загрузки страницы
  await page.addInitScript((p) => {
    if (!sessionStorage.getItem("e2e-prefs-set")) {
      localStorage.setItem("sideways-testdrive", JSON.stringify(p));
      sessionStorage.setItem("e2e-prefs-set", "1");
    }
  }, { gfx: "low", traffic: 0, map: "port", preset: "z86", ...prefs });
  await page.goto("/drive.html");
  await page.waitForFunction(() => !!(window as unknown as { td?: unknown }).td || /Не удалось|недоступен/.test(document.getElementById("bootSub")?.textContent ?? ""), null, { timeout: 60_000 });
  expect(await page.evaluate(() => ((window as unknown as { td?: unknown }).td ? "" : document.getElementById("bootSub")?.textContent ?? "")), "экран ошибки запуска").toBe("");
  // портрет на телефоне: игра просит повернуть экран — в тесте жмём «Играть так»
  if (await page.locator("#bRotate").isVisible()) await page.locator("#bRotate").tap();
  await expect(page.locator("#bStart")).toBeVisible();
}

/** Лёгкая графика для полной игры: SwiftShader рисует на CPU, на «высоких» кадр идёт секундами. */
export async function lowGraphics(page: Page): Promise<void> {
  await page.evaluate(() => {
    const app = (window as unknown as { app: { save: { settings: Record<string, unknown> }; applySettings(): void } }).app;
    Object.assign(app.save.settings, { quality: "low", shadows: false, bloom: false, particles: 0.4 });
    app.applySettings();
  });
}

/**
 * Draw calls за ОДИН кадр: на время кадра выключаем autoReset у renderer.info (иначе при EffectComposer
 * видно только последний проход), ждём ровно один кадр игрового цикла и читаем счётчик.
 */
export async function drawCallsPerFrame(page: Page, handle: Handle): Promise<{ calls: number; triangles: number; geometries: number; textures: number }> {
  return page.evaluate((h) => new Promise((resolve) => {
    const gl = (window as unknown as Record<string, { renderer: { gl: { info: { autoReset: boolean; reset(): void; render: { calls: number; triangles: number }; memory: { geometries: number; textures: number } } } } }>)[h].renderer.gl;
    requestAnimationFrame(() => {
      gl.info.autoReset = false;
      gl.info.reset();
      requestAnimationFrame(() => {
        const r = { calls: gl.info.render.calls, triangles: gl.info.render.triangles, geometries: gl.info.memory.geometries, textures: gl.info.memory.textures };
        gl.info.autoReset = true;
        resolve(r);
      });
    });
  }), handle);
}

/** Ждём, пока условие на странице станет истинным, опрашивая выражение; возвращает последнее значение. */
export async function pollUntil<T>(page: Page, fn: () => T | Promise<T>, ok: (v: T) => boolean, timeoutMs: number, everyMs = 250): Promise<T> {
  const t0 = Date.now();
  let v = await fn();
  while (!ok(v) && Date.now() - t0 < timeoutMs) {
    await page.waitForTimeout(everyMs);
    v = await fn();
  }
  return v;
}
