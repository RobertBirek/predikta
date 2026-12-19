import { readFileSync } from "node:fs";
import { defineConfig, type PluginOption } from "vite";
import react from "@vitejs/plugin-react";
import path from "path";
import { createApiMiddleware } from "./server/api/router";

function bootstrapApiPlugin(): PluginOption {
  return {
    name: "bootstrap-api",
    configureServer(server) {
      server.middlewares.use(createApiMiddleware());
    },
  };
}

// https://vitejs.dev/config/
// Publiczny podgląd dev (przez reverse proxy npmplus) włącza się przez env:
//   DEV_PUBLIC_HOST=test.admincore.birek.online DEV_PORT=8090 npm run dev
// Bez DEV_PUBLIC_HOST zachowanie jest takie jak dotychczas (lokalny dev / build bez zmian).
const devPublicHost = process.env.DEV_PUBLIC_HOST;
// Adres bindowania w trybie publicznego podglądu: gateway sieci `proxy` npmplus (host).
// Dzięki temu port dev jest osiągalny tylko dla npmplus, nie publicznie. Nadpisywalny env-em.
const devBindHost = process.env.DEV_BIND_HOST || "172.22.0.1";

export default defineConfig(() => ({
  server: {
    // Z DEV_PUBLIC_HOST bindujemy tylko do gatewaya sieci npmplus,
    // żeby port dev nie był wystawiony publicznie — ruch idzie wyłącznie przez npmplus.
    host: devPublicHost ? devBindHost : "::",
    port: Number(process.env.DEV_PORT) || 8080,
    allowedHosts: devPublicHost ? [devPublicHost] : undefined,
    hmr: devPublicHost ? { host: devPublicHost, protocol: "wss", clientPort: 443, overlay: false } : { overlay: false },
  },
  plugins: [
    react(),
    bootstrapApiPlugin(),
    {
      name: "offline-ticket-language",
      apply: "build",
      generateBundle() {
        this.emitFile({
          type: "asset",
          fileName: "assets/ocr-eng-1/eng.traineddata.gz",
          source: readFileSync(
            path.resolve(import.meta.dirname, "node_modules/@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz"),
          ),
        });
      },
    },
  ],
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "./src"),
    },
    dedupe: [
      "react",
      "react-dom",
      "react/jsx-runtime",
      "react/jsx-dev-runtime",
      "@tanstack/react-query",
      "@tanstack/query-core",
    ],
  },
  build: {
    chunkSizeWarningLimit: 750,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes("node_modules")) return undefined;
          if (id.includes("recharts")) return "vendor-charts";
          if (
            id.includes("react-hook-form") ||
            id.includes("@hookform") ||
            id.includes("node_modules/zod") ||
            id.includes("node_modules\\zod")
          )
            return "vendor-forms";
          if (id.includes("@tanstack/")) return "vendor-query";
          if (
            id.includes("@radix-ui/") ||
            id.includes("lucide-react") ||
            id.includes("/clsx/") ||
            id.includes("tailwind-merge") ||
            id.includes("class-variance-authority")
          )
            return "vendor-ui";
          if (id.includes("react-dom") || id.includes("react-router") || id.includes("/react/")) return "vendor-react";
        },
      },
    },
  },
}));
