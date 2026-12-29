import { defineConfig, devices } from "@playwright/test";

/**
 * E2E-смоук прототипа: собранный бандл (`vite build`) под `vite preview` на :4190, Chromium без GPU.
 * WebGL2 в headless-режиме — через ANGLE + SwiftShader (программный рендер): одинаково локально и в CI.
 *
 * Запуск: `npm run test:e2e` (сам соберёт бандл). Повторный прогон без сборки: `npx playwright test -c e2e`.
 */
export const GL_ARGS = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"];
const PORT = 4190;
const CI = !!process.env.CI;

/** Мобильные дескрипторы Playwright для iPhone по умолчанию просят WebKit — тут всё гоняется в Chromium. */
const asChromium = (d: (typeof devices)[string]) => {
  const { defaultBrowserType: _ignored, ...rest } = d;
  void _ignored;
  return { ...rest, browserName: "chromium" as const };
};

export default defineConfig({
  testDir: ".",
  testMatch: /.*\.spec\.ts$/,
  outputDir: "./test-results",
  // программный WebGL медленный: щедрые таймауты, мало воркеров (каждый держит свой SwiftShader)
  timeout: 120_000,
  expect: { timeout: 20_000 },
  fullyParallel: false,
  workers: CI ? 2 : 2,
  retries: CI ? 1 : 0,
  forbidOnly: CI,
  reporter: CI ? [["list"], ["html", { outputFolder: "./playwright-report", open: "never" }], ["github"]] : [["list"], ["html", { outputFolder: "./playwright-report", open: "never" }]],
  use: {
    baseURL: `http://localhost:${PORT}`,
    screenshot: "only-on-failure",
    trace: CI ? "retain-on-failure" : "off",
    video: "off",
    launchOptions: { args: GL_ARGS },
  },
  projects: [
    {
      name: "desktop",
      testMatch: /(game|perf)\.spec\.ts$/,
      use: { ...devices["Desktop Chrome"], viewport: { width: 800, height: 450 } },
    },
    {
      name: "iphone-13-landscape",
      testMatch: /drive\.spec\.ts$/,
      use: asChromium(devices["iPhone 13 landscape"]),
    },
    {
      name: "pixel-7",
      testMatch: /drive\.spec\.ts$/,
      use: asChromium(devices["Pixel 7"]),
    },
  ],
  webServer: {
    command: `npx vite preview --port ${PORT} --strictPort`,
    cwd: "..",
    url: `http://localhost:${PORT}/index.html`,
    reuseExistingServer: !CI,
    timeout: 60_000,
    stdout: "ignore",
    stderr: "pipe",
  },
});
