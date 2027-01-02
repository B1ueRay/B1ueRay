import type { CDPSession, Page } from "@playwright/test";
import { test, expect, bootDrive, pollUntil } from "./fixtures";

/**
 * Мобильный тест-драйв (drive.html) на эмуляции iPhone 13 (ландшафт) и Pixel 7:
 * мультитач через CDP (газ + руль + «съехать» пальцем с газа на ручник), наклон, панель настроек.
 */

type TD = {
  prefs: Record<string, unknown>;
  map: { id: string } | null;
  session: { state: { speed: number; slipDeg: number; gear: number }; opts: { owned: { label?: string; carId: string }; weather: { id: string; name: string } } } | null;
  input: { steerOut: number; steerRange: number; steerMode: string };
};
const td = (page: Page) => page.evaluate(() => {
  const t = (window as unknown as { td: TD }).td;
  return { prefs: t.prefs, mapId: t.map?.id ?? "", speed: t.session?.state.speed ?? 0, slip: t.session?.state.slipDeg ?? 0, steerOut: t.input.steerOut, steerRange: t.input.steerRange, steerMode: t.input.steerMode, label: t.session?.opts.owned.label ?? "", weather: t.session?.opts.weather.id ?? "" };
});
const hudNum = async (page: Page, sel: string) => Number((await page.locator(sel).innerText()).replace(/[^\d-]/g, "") || 0);
const center = async (page: Page, sel: string) => {
  const b = (await page.locator(sel).boundingBox())!;
  return { x: Math.round(b.x + b.width / 2), y: Math.round(b.y + b.height / 2) };
};

/** Мультитач-пальцы через CDP: каждый вызов передаёт ВСЕ активные пальцы (CDP сам вычисляет нажатия/движения/отпускания). */
class Fingers {
  private pts = new Map<number, { x: number; y: number }>();
  constructor(private cdp: CDPSession) {}
  private send(type: "touchStart" | "touchMove" | "touchEnd") {
    const touchPoints = type === "touchEnd" ? [] : [...this.pts].map(([id, p]) => ({ id, x: p.x, y: p.y, radiusX: 6, radiusY: 6, force: 1 }));
    return this.cdp.send("Input.dispatchTouchEvent", { type, touchPoints });
  }
  async down(id: number, x: number, y: number) { this.pts.set(id, { x, y }); await this.send("touchStart"); }
  /** Плавный перенос пальца (несколько touchMove, как настоящий палец). */
  async move(id: number, x: number, y: number, steps = 6) {
    const p = this.pts.get(id)!;
    const [x0, y0] = [p.x, p.y];
    for (let i = 1; i <= steps; i++) {
      this.pts.set(id, { x: Math.round(x0 + ((x - x0) * i) / steps), y: Math.round(y0 + ((y - y0) * i) / steps) });
      await this.send("touchMove");
    }
  }
  async upAll() { this.pts.clear(); await this.send("touchEnd"); }
}

async function start(page: Page): Promise<void> {
  await page.locator("#bStart").tap();
  await expect(page.locator("#boot")).toHaveClass(/hidden/);
  await expect(page.locator("#touch")).toBeVisible(); // сенсорный слой включён (pointer: coarse / ontouchstart)
}

async function openPanel(page: Page) {
  await page.locator("#bMenu").tap();
  await expect(page.locator("#panel")).toBeVisible();
}
/** Кнопка в группе панели по заголовку группы. */
const opt = (page: Page, group: string, label: string | RegExp) =>
  page.locator("#panel h3", { hasText: group }).locator("xpath=following-sibling::div[contains(@class,'opts')][1]").getByRole("button", { name: label, exact: typeof label === "string" });

test.describe("тест-драйв: тач-управление", () => {
  test("мультитач: газ → скорость растёт; руль + палец с газа на ручник → занос (угол растёт)", async ({ page }) => {
    await bootDrive(page);
    await start(page);
    const cdp = await page.context().newCDPSession(page);
    const f = new Fingers(cdp);
    const gas = await center(page, "#gas");
    const hand = await center(page, "#hand");
    const vp = page.viewportSize()!;
    const steer = { x: Math.round(vp.width * 0.22), y: Math.round(vp.height * 0.62) };

    expect(await hudNum(page, "#spd")).toBe(0);
    // 1) газ: правый большой палец на педали
    await f.down(1, gas.x, gas.y);
    await expect(page.locator("#gas")).toHaveClass(/\bon\b/);
    const kmh = await pollUntil(page, () => hudNum(page, "#spd"), (v) => v >= 38, 60_000);
    expect(kmh, "скорость в телеметрии, км/ч").toBeGreaterThanOrEqual(38);
    expect((await td(page)).speed * 3.6).toBeGreaterThan(30);

    // 2) левый палец — руль: касание и рывок вбок на ~90% хода
    const range = (await td(page)).steerRange;
    await f.down(2, steer.x, steer.y);
    await f.move(2, steer.x + Math.round(range * 0.9), steer.y);
    await expect(page.locator("#steerBase")).toHaveClass(/\bon\b/);
    expect((await td(page)).steerOut, "руль отклонён вправо").toBeGreaterThan(0.5);

    // 3) большой палец съезжает с газа на ручник, не отрываясь, держим и возвращаем на газ
    await f.move(1, hand.x, hand.y, 8);
    await expect(page.locator("#hand")).toHaveClass(/\bon\b/);
    let maxAng = 0;
    const t0 = Date.now();
    while (Date.now() - t0 < 2500) {
      maxAng = Math.max(maxAng, await hudNum(page, "#ang"));
      await page.waitForTimeout(150);
    }
    await f.move(1, gas.x, gas.y, 8);
    const ang = await pollUntil(page, async () => (maxAng = Math.max(maxAng, await hudNum(page, "#ang"))), (v) => v >= 15, 20_000);
    expect(ang, "угол заноса в телеметрии, °").toBeGreaterThanOrEqual(15);

    await f.upAll();
    await expect(page.locator("#gas")).not.toHaveClass(/\bon\b/);
    await expect(page.locator("#steerBase")).not.toHaveClass(/\bon\b/);
    await pollUntil(page, () => td(page).then((x) => Math.abs(x.steerOut)), (v) => v < 0.05, 5_000);
    expect(Math.abs((await td(page)).steerOut), "руль вернулся в ноль после отпускания").toBeLessThan(0.05);
  });

  test("стрелки ◀ ▶: держишь — руль к упору, отпустил — в ноль, перекладка пальцем без отрыва; индикатор горит в сторону поворота", async ({ page }) => {
    await bootDrive(page);
    await start(page);
    await openPanel(page);
    await opt(page, "Руль", "Стрелки ◀ ▶").tap();
    await page.locator("#bMenu").tap();
    await expect(page.locator("#arrowL")).toBeVisible();
    await expect(page.locator("#arrowR")).toBeVisible();
    expect((await td(page)).steerMode).toBe("arrows");
    const cdp = await page.context().newCDPSession(page);
    const f = new Fingers(cdp);
    const L = await center(page, "#arrowL");
    const R = await center(page, "#arrowR");
    await f.down(1, R.x, R.y);
    await expect(page.locator("#arrowR")).toHaveClass(/\bon\b/);
    const right = await pollUntil(page, () => td(page).then((x) => x.steerOut), (v) => v > 0.95, 5_000);
    expect(right, "стрелка вправо довела руль до упора").toBeGreaterThan(0.95);
    expect(Number(await page.locator("#indR").evaluate((e) => getComputedStyle(e).opacity))).toBeGreaterThan(0.5);
    expect(Number(await page.locator("#indL").evaluate((e) => getComputedStyle(e).opacity))).toBe(0);
    // перекладка: палец съезжает на левую стрелку, не отрываясь
    await f.move(1, L.x, L.y, 6);
    await expect(page.locator("#arrowL")).toHaveClass(/\bon\b/);
    const left = await pollUntil(page, () => td(page).then((x) => x.steerOut), (v) => v < -0.95, 5_000);
    expect(left, "перекладка влево").toBeLessThan(-0.95);
    await f.upAll();
    const back = await pollUntil(page, () => td(page).then((x) => Math.abs(x.steerOut)), (v) => v < 0.02, 5_000);
    expect(back, "отпустил — руль вернулся").toBeLessThan(0.02);
  });

  test("наклон: событие deviceorientation рулит, а палец перехватывает руль, пока держишь", async ({ page }) => {
    await bootDrive(page);
    await start(page);
    // живой датчик, как на телефоне: события идут постоянно (без них игра честно откатывается на палец)
    await page.evaluate(() => {
      const w = window as unknown as { __tilt: number };
      w.__tilt = 0;
      setInterval(() => window.dispatchEvent(new DeviceOrientationEvent("deviceorientation", { alpha: 0, beta: w.__tilt, gamma: w.__tilt })), 50);
    });
    await openPanel(page);
    await opt(page, "Руль", "Наклон").tap();
    await expect(opt(page, "Руль", "Наклон")).toHaveClass(/sel/);
    await page.getByRole("button", { name: "Закрыть" }).tap();
    expect((await td(page)).steerMode).toBe("tilt");

    const tilt = (deg: number) => page.evaluate((d) => {
      // крен телефона: для ландшафта код берёт beta, для портрета — gamma; генератор шлёт оба
      (window as unknown as { __tilt: number }).__tilt = d;
    }, deg);
    await tilt(14); // 14° из 28° полного хода → 0.5^1.25 ≈ 0.42
    const right = await pollUntil(page, () => td(page).then((x) => x.steerOut), (v) => v > 0.3, 10_000);
    expect(right).toBeGreaterThan(0.3);
    await tilt(-28);
    const left = await pollUntil(page, () => td(page).then((x) => x.steerOut), (v) => v < -0.9, 10_000);
    expect(left).toBeLessThan(-0.9);

    // ровно держим телефон и тянем пальцем по левой половине — палец перехватывает руль (решение по ручному QA:
    // иначе в окне без датчика машина неуправляема), после отпускания снова рулит наклон
    await tilt(0);
    await pollUntil(page, () => td(page).then((x) => Math.abs(x.steerOut)), (v) => v < 0.02, 10_000);
    const f = new Fingers(await page.context().newCDPSession(page));
    const vp = page.viewportSize()!;
    await f.down(2, Math.round(vp.width * 0.2), Math.round(vp.height * 0.6));
    await f.move(2, Math.round(vp.width * 0.2) + 200, Math.round(vp.height * 0.6));
    const over = await pollUntil(page, () => td(page).then((x) => x.steerOut), (v) => v > 0.5, 5_000);
    expect(over, "палец перехватывает руль в режиме наклона").toBeGreaterThan(0.5);
    await f.upAll();
    await tilt(-28);
    const back = await pollUntil(page, () => td(page).then((x) => x.steerOut), (v) => v < -0.9, 10_000);
    expect(back, "после отпускания снова рулит наклон").toBeLessThan(-0.9);
  });

  // BUG-13 (high, жалоба игрока «наклон не работает, появляется то же управление»): в режиме «Наклон»
  // touch.ts всё равно ловит палец в зоне руля — показывает #steerBase и двигает #steerKnob (poll() рисует
  // ручку по пальцу до того, как steer перезаписывается наклоном). Игрок видит «тот же экранный руль».
  // Плюс если датчик не отдаёт событий (страница по http:// с телефона — не secure context; отказ в
  // разрешении на iOS; ПК), tiltSteer навсегда 0 и машина просто не рулит — без сообщения и без отката на «Палец».
  // BUG-13 исправлен иначе, чем предлагал тест: по итогам ручного QA палец в режиме «Наклон» ПЕРЕХВАТЫВАЕТ руль
  // (иначе без датчика машина неуправляема) — это проверяет тест «палец перехватывает руль» выше.
  test("в режиме «Наклон» без пальца экранный руль не показан — BUG-13", async ({ page }) => {
    await bootDrive(page, { steer: "tilt" });
    await start(page);
    await expect(page.locator("#steerBase")).not.toHaveClass(/\bon\b/);
    await expect(page.locator("#wheel")).not.toHaveClass(/\bon\b/);
  });

  test("наклон без датчика: через 2 с подсказка и/или откат на руль пальцем — BUG-13", async ({ page }) => {
    await bootDrive(page, { steer: "tilt" });
    await start(page);
    await page.waitForTimeout(2500); // событий deviceorientation нет вообще
    const st = await td(page);
    const msg = await page.locator("#msg").innerText();
    expect(st.steerMode === "drag" || /наклон|датчик/i.test(msg)).toBe(true);
  });
});

test.describe("тест-драйв: панель настроек", () => {
  test.setTimeout(240_000);

  test("переключает машину, погоду, карту, коробку, трафик и графику без ошибок", async ({ page }) => {
    await bootDrive(page);
    await start(page);
    await openPanel(page);

    // машины: каждая кнопка пересоздаёт заезд с этой сборкой
    const cars = await page.locator("#panel h3", { hasText: "Машина" }).locator("xpath=following-sibling::div[1]").getByRole("button").allInnerTexts();
    expect(cars.length).toBeGreaterThanOrEqual(5);
    for (const name of cars) {
      await opt(page, "Машина", name).tap();
      await expect(opt(page, "Машина", name)).toHaveClass(/sel/);
      expect((await td(page)).label).toBe(name);
    }

    // погода
    const weathers = await page.locator("#panel h3", { hasText: "Погода" }).locator("xpath=following-sibling::div[1]").getByRole("button").allInnerTexts();
    expect(weathers.length).toBe(8); // + «Закат» (свет v3)
    const seen = new Set<string>();
    for (const w of weathers) {
      await opt(page, "Погода", w).tap();
      await expect(opt(page, "Погода", w)).toHaveClass(/sel/);
      seen.add((await td(page)).weather);
    }
    expect(seen.size).toBe(8);

    // карты: случайная → реальный город (fetch city.json) → портовый район
    await opt(page, "Карта", /^Случайная/).tap();
    await expect.poll(() => td(page).then((x) => x.mapId)).toMatch(/^gen-/);
    const firstSeed = (await td(page)).mapId;
    await opt(page, "Карта", /^Случайная/).tap(); // повторное нажатие — новый сид
    await expect.poll(() => td(page).then((x) => x.mapId)).not.toBe(firstSeed);
    await opt(page, "Карта", "Реальный город").tap();
    await expect.poll(() => td(page).then((x) => x.mapId), { timeout: 60_000 }).toMatch(/^osm-/);
    await opt(page, "Карта", "Портовый район").tap();
    await expect.poll(() => td(page).then((x) => x.mapId)).toBe("fallback");

    // коробка: ручная показывает ▲▼
    await opt(page, "Коробка", /Ручная/).tap();
    await expect(page.locator("#shift")).toBeVisible();
    await opt(page, "Коробка", "Автомат").tap();
    await expect(page.locator("#shift")).toBeHidden();

    // руль, чувствительность, помощь, трафик, графика
    await opt(page, "Чувствительность руля", "×1.4").tap();
    await opt(page, "Помощь контррулём", /Выкл/).tap();
    await opt(page, "Трафик", "14").tap();
    await expect.poll(() => page.evaluate(() => ((window as unknown as { td: { prefs: { traffic: number } } }).td.prefs.traffic))).toBe(14);
    for (const g of ["Средняя", "Телефон", /Авто/]) {
      await opt(page, "Графика", g).tap();
      await expect(opt(page, "Графика", g)).toHaveClass(/sel/);
    }

    await page.getByRole("button", { name: "Закрыть" }).tap();
    await expect(page.locator("#panel")).toBeHidden();
    // после всех переключений машина по-прежнему едет
    const f = new Fingers(await page.context().newCDPSession(page));
    const gas = await center(page, "#gas");
    await f.down(1, gas.x, gas.y);
    const v = await pollUntil(page, () => hudNum(page, "#spd"), (x) => x > 5, 60_000);
    await f.upAll();
    expect(v).toBeGreaterThan(5);
  });

  test("настройки тест-драйва сохраняются после перезагрузки", async ({ page }) => {
    await bootDrive(page);
    await openPanelFromBoot(page);
    await opt(page, "Погода", "Снег").tap();
    await page.reload();
    await page.waitForFunction(() => !!(window as unknown as { td?: unknown }).td);
    expect((await td(page)).weather).toBe("snow");
  });
});

/** Панель доступна и до «Поехали» (кнопка ☰ поверх экрана загрузки скрыта) — сначала стартуем. */
async function openPanelFromBoot(page: Page) {
  await start(page);
  await openPanel(page);
}

type AudioState = { engineVoice: string; sampleSet: string | null; sampleError: string | null; backend: string };
const audioState = (page: Page) => page.evaluate(() => {
  const a = (window as unknown as { td: { audio: AudioState } }).td.audio;
  return { engineVoice: a.engineVoice, sampleSet: a.sampleSet, sampleError: a.sampleError, backend: a.backend };
});

test.describe("тест-драйв: звук мотора", () => {
  test("после «Поехали» мотор звучит записями (MP3 скачан и декодирован)", async ({ page }) => {
    await bootDrive(page);
    await start(page);
    await expect.poll(() => audioState(page).then((s) => s.engineVoice), { timeout: 30_000 }).toBe("samples");
    const s = await audioState(page);
    expect(s.sampleSet).toMatch(/^(i4|i6|v8)$/);
    expect(s.sampleError).toBeNull();
  });

  test("записи не скачались → остаётся синтез, игра едет дальше", async ({ page, problems }) => {
    // сеть «упала» именно на записях: эти ошибки загрузки ожидаемы
    problems.allow(/audio\/engines\/.*\.mp3|Failed to load resource/);
    await page.route("**/audio/engines/*.mp3", (r) => r.abort("failed"));
    await bootDrive(page);
    await start(page);
    await expect.poll(() => audioState(page).then((s) => s.sampleError), { timeout: 30_000 }).not.toBeNull();
    const s = await audioState(page);
    expect(s.engineVoice).toBe("synth");
    expect(s.backend === "worklet" || s.backend === "fallback").toBe(true);
    const f = new Fingers(await page.context().newCDPSession(page));
    const gas = await center(page, "#gas");
    await f.down(1, gas.x, gas.y);
    const v = await pollUntil(page, () => hudNum(page, "#spd"), (x) => x > 5, 60_000);
    await f.upAll();
    expect(v).toBeGreaterThan(5);
  });
});
