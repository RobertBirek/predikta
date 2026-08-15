import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import path from "path";

export default defineConfig({
  plugins: [react()],
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["./src/test/setup.ts"],
    include: ["src/**/*.{test,spec}.{ts,tsx}"],
    // Domyślne 5000ms jest zbyt niskie dla ciężkich testów komponentów React
    // (np. DrawsGeneratorPage) pod obciążeniem pełnego suita na maszynie 8-core.
    testTimeout: 15000,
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
    alias: { "@": path.resolve(__dirname, "./src") },
  },
});
