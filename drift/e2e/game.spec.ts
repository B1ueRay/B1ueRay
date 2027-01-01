import { test, expect, bootGame, lowGraphics, pollUntil } from "./fixtures";

/** Полная игра (index.html): бут, все вкладки меню, свободная езда с клавиатуры, пауза → итоги → гараж. */

const TABS = ["Главная", "Гараж", "Тюнинг", "Мастерская", "Вылазки", "Рынок", "События", "Арена", "Салон", "Настройки"];
const SUBTABS: Record<string, string[]> = {
  "Тюнинг": ["Детали", "Тонкая настройка"],
  "Вылазки": ["Места", "Тех-заметки"],
  "Арена": ["Таблицы лидеров", "Турнир", "История"],
  "Настройки": ["Графика", "Управление", "Геймплей", "Звук и доступность"],
};

type W = Window & { app: { mode: string; session: { state: { speed: number; slipDeg: number; gear: number } } | null; screens: { current: string } } };

test.describe("полная игра", () => {
  test("бут без ошибок: canvas WebGL2, вкладки меню, кошелёк", async ({ page }) => {
    await bootGame(page);
    await expect(page.locator("#game canvas")).toHaveCount(1);
    expect(await page.evaluate(() => !!document.querySelector<HTMLCanvasElement>("#game canvas")!.getContext("webgl2"))).toBe(true);
    await expect(page.locator(".topbar .tabs button")).toHaveText(TABS);
    await expect(page.locator(".topbar .wallet")).toContainText("$");
    await expect(page.getByText("Свободная езда по городу")).toBeVisible();
  });

  test("каждая вкладка меню и её подвкладки открываются без ошибок", async ({ page }) => {
    // 10 вкладок с подвкладками на SwiftShader: в CI обход стабильно упирался в 120 с (2.0–2.1 мин, проходил только на ретраях)
    test.slow();
    await bootGame(page);
    for (const name of TABS) {
      await page.locator(".topbar .tabs button", { hasText: name }).click();
      await expect(page.locator(".topbar .tabs button.on")).toHaveText(name);
      // у каждой вкладки есть содержимое помимо шапки и подсказок
      await expect(page.locator("#ui > :not(.topbar):not(.footer-hints):not(.toast-wrap)").first()).toBeVisible();
      for (const sub of SUBTABS[name] ?? []) {
        // имя подвкладки целиком (у «Тех-заметки (n/m)» — счётчик в конце); не путать с карточками «Турнир выходного дня»
        const re = new RegExp(`^${sub}( \\(\\d+/\\d+\\))?$`);
        await page.locator("#ui button").filter({ hasText: re }).first().click();
        await expect(page.locator("#ui button.sel").filter({ hasText: re })).toHaveCount(1);
      }
    }
    expect(await page.evaluate(() => (window as unknown as W).app.screens.current)).toBe("settings");
  });

  test("свободная езда: машина едет с клавиатуры (W), скорость > 0 в физике и в HUD; пауза → итоги → гараж", async ({ page }) => {
    await bootGame(page);
    await lowGraphics(page);
    await page.getByText("Свободная езда по городу").click();
    await expect(page.locator(".hud")).toBeVisible();
    expect(await page.evaluate(() => (window as unknown as W).app.mode)).toBe("drive");

    await page.keyboard.down("KeyW");
    const speed = await pollUntil(page, () => page.evaluate(() => (window as unknown as W).app.session!.state.speed), (v) => v > 4, 60_000);
    await page.keyboard.up("KeyW");
    expect(speed, "скорость в физике, м/с").toBeGreaterThan(4);
    const hudKmh = Number((await page.locator(".hud .speed").innerText()).replace(/\D+/g, ""));
    expect(hudKmh, "скорость в HUD, км/ч").toBeGreaterThan(0);

    // пауза (Esc) → «Закончить заезд» → итоги → «В гараж»
    await page.keyboard.press("Escape");
    await expect(page.getByRole("heading", { name: "Пауза" })).toBeVisible();
    await page.getByRole("button", { name: "Закончить заезд" }).click();
    await page.getByRole("button", { name: "В гараж" }).click();
    await expect(page.locator(".topbar .tabs button.on")).toHaveText("Гараж");
    expect(await page.evaluate(() => (window as unknown as W).app.mode)).toBe("menu");
  });

  test("ребайнд: Esc отменяет, а не назначает Escape; клавишу тормоза на газ не ставит; подписи «W, ↑»", async ({ page }) => {
    await bootGame(page);
    type B = Window & { app: { save: { settings: { bindings: { keys: Record<string, string[]> } } } } };
    const keys = () => page.evaluate(() => (window as unknown as B).app.save.settings.bindings.keys);
    await page.locator(".topbar .tabs button", { hasText: "Настройки" }).click();
    await page.locator("#ui button").filter({ hasText: /^Управление$/ }).click();
    const row = page.locator(".slider-row", { hasText: "Газ" });
    await expect(row.locator("button").first()).toHaveText("W, ↑");
    await expect(page.locator(".slider-row", { hasText: "Передача вверх" }).locator("button").first()).toHaveText("E, L Shift");
    await expect(page.locator(".slider-row", { hasText: "Ручник" }).locator("button").first()).toHaveText("Space");

    await row.locator("button").first().click();
    await expect(row.locator("button").first()).toContainText("Нажми клавишу");
    await page.keyboard.press("Escape");
    await expect(page.locator(".slider-row", { hasText: "Газ" }).locator("button").first()).toHaveText("W, ↑");
    expect((await keys()).throttle).toEqual(["KeyW", "ArrowUp"]);
    await expect(page.getByRole("heading", { name: "Пауза" })).toHaveCount(0);

    await page.locator(".slider-row", { hasText: "Газ" }).locator("button").first().click();
    await page.keyboard.press("KeyS");
    await expect(page.locator(".toast-wrap")).toContainText("Тормоз");
    expect((await keys()).throttle).toEqual(["KeyW", "ArrowUp"]);

    await page.locator(".slider-row", { hasText: "Газ" }).locator("button").first().click();
    await page.keyboard.press("KeyI");
    await expect(page.locator(".slider-row", { hasText: "Газ" }).locator("button").first()).toHaveText("I");
    expect((await keys()).throttle).toEqual(["KeyI"]);
  });

  test("прогресс переживает перезагрузку страницы", async ({ page }) => {
    await bootGame(page);
    await page.evaluate(() => {
      const app = (window as unknown as { app: { save: { cash: number; settings: { uiScale: number } }; persist(): void } }).app;
      app.save.cash = 123_456;
      app.save.settings.uiScale = 1.1;
      app.persist();
    });
    await page.reload();
    await bootGame(page, page.url());
    expect(await page.evaluate(() => (window as unknown as { app: { save: { cash: number; settings: { uiScale: number } } } }).app.save.cash)).toBe(123_456);
    await expect(page.locator(".topbar .wallet")).toContainText("123");
  });

  test("битый сейв в localStorage не роняет игру: новый сейв, меню работает", async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("sideways-syndicate-save", "{{{ это не JSON"));
    await bootGame(page);
    await expect(page.locator(".topbar .tabs button")).toHaveCount(TABS.length);
  });

  // BUG-02 (high): сейв с машиной, которой нет в каталоге (удалённой/переименованной в обновлении), не грузится:
  // migrate() её не отбрасывает, App.refreshGarageCar() → carById() бросает «Unknown car», boot() ловит и
  // показывает «Не удалось запустить графику: Unknown car …». Игра не стартует, пока не стереть localStorage.
  test("сейв с неизвестной машиной не блокирует запуск игры — BUG-02", async ({ page, problems }) => {
    problems.allow(/Unknown car/);
    await page.addInitScript(() => {
      // FNV-1a как hashStr() в game.ts — чтобы контрольная сумма сошлась и тест проверял именно неизвестную машину
      const hash = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
      const car = { uid: "ghost1", carId: "removedCar2027", build: {}, tune: {}, ownedParts: [], xp: 0, color: "#fff", condition: {}, restoring: null, installing: null };
      const body = JSON.stringify({ v: 2, cash: 5000, rep: 0, cars: [car], selected: "ghost1" });
      localStorage.setItem("sideways-syndicate-save", JSON.stringify({ body, sum: hash("s1dew4ys" + body) }));
    });
    await bootGame(page);
    await expect(page.locator(".topbar .tabs button")).toHaveCount(TABS.length);
  });
});
