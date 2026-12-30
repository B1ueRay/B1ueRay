import { expect, type Page } from "@playwright/test";
export const PASS = "RodavoDemo2026";
export async function login(page: Page, email: string, back = "/cuenta") {
  await page.goto(`/entrar?volver=${encodeURIComponent(back)}`);
  await page.locator("#email").fill(email); await page.locator("#password").fill(PASS);
  await page.locator("main form button.btn-main").click();
  await page.waitForURL((u) => u.pathname === back.split("?")[0]);
}
export async function noOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), page.url()).toBeLessThanOrEqual(0);
}
