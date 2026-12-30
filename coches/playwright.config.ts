import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { defineConfig, devices } from "@playwright/test";

const port = 3200;
// Each run gets its own empty database directory. Workers re-read this file, so the path travels through the environment.
const data = (process.env.E2E_DATA ??= mkdtempSync(path.join(tmpdir(), "rodavo-e2e-")));
const env = {
  DEMO_MODE: "true", E2E: "true", PGLITE_DIR: path.join(data, "pg"), STORAGE_DIR: path.join(data, "files"),
  NEXT_PUBLIC_APP_URL: `http://localhost:${port}`, NEXT_DIST_DIR: ".next-e2e", CRON_SECRET: "e2e-cron-secret", BETTER_AUTH_SECRET: "e2e-secret-e2e-secret-e2e-secret-00",
};
export default defineConfig({
  testDir: "tests/e2e", timeout: 90_000, workers: 2, retries: 0, reporter: "list",
  use: { baseURL: `http://localhost:${port}`, locale: "es-ES" },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "phone", use: { ...devices["Pixel 7"] }, grep: /@phone/ },
  ],
  webServer: { command: `npm run db:migrate && npm run db:seed && npm run build && npx next start -p ${port}`, port, env, timeout: 300_000, reuseExistingServer: false },
});
