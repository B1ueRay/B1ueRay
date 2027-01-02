import { defineConfig } from "vite";

export default defineConfig({
  base: "./",
  build: {
    target: "es2022",
    chunkSizeWarningLimit: 1500,
    // две страницы: полная игра и мобильный тест-драйв (только езда и физика)
    rolldownOptions: { input: { main: "index.html", drive: "drive.html" } },
  },
  test: { environment: "node", include: ["tests/**/*.test.ts"], testTimeout: 30_000 }, // тяжёлые прогоны «все машины × вся погода» под нагрузкой CI упирались в 5 с
} as never);
