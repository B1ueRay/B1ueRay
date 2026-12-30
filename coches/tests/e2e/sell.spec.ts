import { expect, test } from "@playwright/test";
import sharp from "sharp";
import { login, noOverflow } from "./helpers";
test("sign up, publish, moderate, find, buy promotion, withdraw @phone", async ({ page, browser }, info) => {
  test.setTimeout(150_000);
  const tag = `${info.project.name}${Date.now()}`, email = `e2e-${tag}@rodavo.test`;
  await page.goto("/registro?volver=/publicar");
  await page.locator("#name").fill("Vera Prueba"); await page.locator("#email").fill(email); await page.locator("#password").fill("una-clave-larga-1");
  await page.locator("[name=adult]").check(); await page.locator("[name=terms]").check(); await page.locator("main form button.btn-main").click();
  await page.waitForURL("**/publicar"); await page.locator('button[name=category][value=coches]').click(); await page.waitForURL(/\/publicar\/\d+/);
  const id = Number(page.url().match(/publicar\/(\d+)/)![1]);
  await page.locator("#make").selectOption("seat"); await page.locator("#model").selectOption("ibiza"); await page.locator("#version").fill(tag);
  await page.locator("#year").selectOption("2019"); await page.locator("#km").fill("65000"); await page.locator("#fuel").selectOption("gasolina"); await page.locator("#transmission").selectOption("manual"); await page.locator("#body").selectOption("utilitario");
  const next = () => page.getByRole("button", { name: "Siguiente" }).click();
  await next(); await next();
  const img = await sharp({ create: { width: 1200, height: 900, channels: 3, background: "#336699" } }).jpeg().toBuffer();
  await page.locator('input[type="file"][multiple]').first().setInputFiles({ name: "coche.jpg", mimeType: "image/jpeg", buffer: img });
  await expect(page.locator('main img[src*="/media/p/"]').first()).toBeVisible();
  await next(); await page.locator("#description").fill("Coche de prueba automática, siempre en garaje y con las revisiones al día.");
  await next(); await page.locator("#price").fill("9900"); await next();
  await page.locator("#province").selectOption("madrid"); await page.locator("#city").fill("Getafe"); await page.locator("#phone").fill("612345678");
  await noOverflow(page); await page.getByRole("button", { name: "Publicar anuncio" }).click(); await page.waitForURL("**/cuenta?enviado=1");
  // Hidden from others until a person approves it
  const guest = await (await browser.newContext()).newPage(); expect((await guest.goto(`/anuncio/x-${id}`))!.status()).toBe(404);
  const mod = await (await browser.newContext()).newPage(); await login(mod, "moderador@rodavo.test", `/admin/anuncios/${id}`);
  await mod.getByRole("button", { name: /Aprobar|Publicar/ }).first().click();
  await expect(async () => { expect((await guest.goto(`/anuncio/x-${id}`))!.status()).toBe(200); }).toPass({ timeout: 15_000 });
  await expect(guest.locator("h1")).toContainText(tag);
  await guest.goto(`/coches?q=${tag}`); await expect(guest.locator("article")).toHaveCount(1);
  // Promotion through the labelled demo checkout
  await page.goto(`/cuenta/promocionar?anuncio=${id}`); await noOverflow(page);
  await page.locator('input[type="radio"]').nth(1).check(); await page.locator('main form input[type="checkbox"]').last().check();
  await page.getByRole("button", { name: /^Pagar/ }).click(); await page.waitForURL("**/pago/**");
  await page.locator("main form button.btn").first().click();
  await expect(async () => { await guest.goto(`/coches?q=${tag}`); await expect(guest.locator("article").getByText("Patrocinado")).toBeVisible({ timeout: 1000 }); }).toPass({ timeout: 15_000 });
  await page.goto("/cuenta/compras"); await page.getByText("Desistir del contrato aquí").first().click(); await noOverflow(page);
});
test("back office and account are closed to strangers", async ({ page, request }) => {
  for (const p of ["/admin", "/admin/usuarios", "/admin/correo"]) expect((await request.get(p)).status(), p).toBe(404);
  await page.goto("/cuenta/mensajes"); await expect(page).toHaveURL(/\/entrar\?volver=/);
  expect((await request.post("/api/cron")).status()).toBeGreaterThanOrEqual(400);
  await login(page, "moderador@rodavo.test"); expect((await page.goto("/admin/correo"))!.status()).toBe(404); expect((await page.goto("/admin"))!.status()).toBe(200);
});
