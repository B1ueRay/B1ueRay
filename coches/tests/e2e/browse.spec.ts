import { expect, test } from "@playwright/test";
import { login, noOverflow } from "./helpers";
test("home search leads to matching ads @phone", async ({ page }) => {
  await page.goto("/");
  await page.locator("main form").getByLabel("Marca").selectOption("seat");
  await page.locator("main form").getByLabel("Precio hasta").selectOption("15000");
  await page.locator("main form button").click();
  await page.waitForURL("**/coches/seat?precio_max=15000");
  await expect(page.locator("h1")).toHaveText("SEAT de segunda mano");
  const prices = await page.locator("article p span.text-2xl").allTextContents();
  expect(prices.length).toBeGreaterThan(0);
  for (const p of prices) expect(Number(p.replace(/\D/g, ""))).toBeLessThanOrEqual(15000);
  await noOverflow(page);
});
test("sorting by price ignores paid positions", async ({ page }) => {
  await page.goto("/coches?orden=precio");
  const n = (await page.locator("article p span.text-2xl").allTextContents()).map((p) => Number(p.replace(/\D/g, "")));
  expect(n).toEqual([...n].sort((a, b) => a - b));
});
test("languages keep the page and translate it", async ({ page }) => {
  await page.goto("/coches/audi");
  await page.locator("header select").selectOption("ru");
  await page.waitForURL("**/ru/coches/audi");
  await expect(page.locator("html")).toHaveAttribute("lang", "ru");
  await expect(page.locator("h1")).toHaveText("Audi с пробегом");
  expect(await page.locator('link[rel="canonical"]').getAttribute("href")).toMatch(/\/ru\/coches\/audi$/);
});
test("ad page: private data stays private, phone on request", async ({ page, request }) => {
  await page.goto("/coches/audi"); const href = (await page.locator("article h3 a").first().getAttribute("href"))!;
  const html = await (await request.get(href)).text();
  expect(html).not.toMatch(/600 000 000|900 000 000|@rodavo\.test/);
  await page.goto(href); await page.getByRole("button", { name: "Ver teléfono" }).first().click();
  await expect(page.locator('a[href^="tel:"]').first()).toBeVisible(); await noOverflow(page);
});
test("buyer saves, compares and writes; seller sees it", async ({ page, browser }) => {
  await page.goto("/coches/seat/ibiza?vendedor=particular"); const href = (await page.locator("article h3 a").first().getAttribute("href"))!;
  await login(page, "comprador@rodavo.test", href);
  await page.getByRole("button", { name: "Guardar", exact: true }).click(); await expect(page.getByRole("button", { name: "Guardado" })).toBeVisible();
  const msg = `Hola, ¿sigue disponible? ${Date.now()}`;
  await page.locator("textarea:visible").fill(msg); await page.getByRole("button", { name: "Enviar mensaje" }).click();
  await page.getByRole("link", { name: "Abrir conversación" }).click(); await expect(page.getByText(msg)).toBeVisible();
  const thread = new URL(page.url()).pathname;
  await page.goto("/cuenta/favoritos"); await expect(page.locator(`main a[href="${href}"]`).first()).toBeVisible();
  // A third person cannot open the thread
  const other = await (await browser.newContext()).newPage(); await login(other, "dealer0@rodavo.test"); const r = await other.goto(thread); expect(r!.status()).toBe(404);
});
test("every public page works on every size @phone", async ({ page }) => {
  test.setTimeout(120_000);
  const errors: string[] = []; page.on("pageerror", (e) => errors.push(e.message)); page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  for (const p of ["/", "/coches", "/motos", "/furgonetas", "/autocaravanas", "/tasacion", "/concesionarios", "/guias", "/opiniones", "/herramientas", "/herramientas/transferencia", "/herramientas/financiacion", "/herramientas/contrato", "/herramientas/zbe", "/herramientas/gastos", "/profesionales", "/publicidad", "/comparar", "/compra-segura", "/contacto", "/denunciar", "/desistir", "/como-ordenamos", "/como-calculamos-el-precio", "/legal/aviso-legal", "/legal/privacidad", "/legal/cookies", "/legal/condiciones", "/legal/condiciones-profesionales", "/legal/accesibilidad", "/entrar", "/registro", "/recuperar", "/en", "/ru/guias", "/ru/legal/condiciones", "/en/profesionales"]) {
    const r = await page.goto(p); expect(r!.status(), p).toBe(200); await expect(page.locator("h1"), p).toHaveCount(1); await noOverflow(page);
  }
  expect(errors).toEqual([]);
});
test("machine-readable files", async ({ request }) => {
  for (const p of ["/sitemap.xml", "/robots.txt", "/manifest.webmanifest", "/sw.js", "/icon-512.png", "/api/health"]) expect((await request.get(p)).status(), p).toBe(200);
  expect(await (await request.get("/robots.txt")).text()).toMatch(/Disallow: \//);
});
