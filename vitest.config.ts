import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import path from "path";

export default defineConfig({
  plugins: [react()],
  test: {
    globals: true,
    setupFiles: ["./src/test/setup.ts"],
    // Dwa projekty: testy czystej logiki (serwer, utils/stats draws) w środowisku
    // node (znacznie tańszym niż jsdom), a testy komponentów w jsdom.
    projects: [
      {
        extends: true,
        test: {
          name: "node",
          environment: "node",
          include: ["src/test/server/**", "src/test/draws/**"],
        },
      },
      {
        extends: true,
        test: {
          name: "dom",
          environment: "jsdom",
          include: ["src/**/*.{test,spec}.{ts,tsx}"],
          exclude: ["src/test/server/**", "src/test/draws/**"],
        },
      },
    ],
    // Domyślne 5000ms jest zbyt niskie dla ciężkich testów komponentów React
    // (np. DrawsGeneratorPage) pod obciążeniem pełnego suita na maszynie 8-core.
    testTimeout: 15000,
    // Pre-bundling zależności (esbuild) — znacząco skraca czas importu modułów
    // w ~99 plikach testowych.
    deps: {
      optimizer: {
        web: {
          enabled: true,
        },
      },
    },
    // Brak importów CSS w testach — wyłączenie przetwarzania CSS skraca transform.
    css: false,
    coverage: {
      provider: "v8",
      include: ["src/**/*.{ts,tsx}"],
      exclude: ["src/**/*.test.*", "src/**/*.spec.*", "src/test/**", "src/components/ui/**", "src/**/*.d.ts"],
      reporter: ["text", "html", "lcov"],
      thresholds: {
        branches: 8,
        functions: 5,
        lines: 8,
        statements: 8,
      },
    },
  },
  resolve: {
    alias: { "@": path.resolve(import.meta.dirname, "./src") },
  },
});
