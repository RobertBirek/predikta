import { defineConfig, type PluginOption } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import { componentTagger } from "lovable-tagger";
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
export default defineConfig(({ mode }) => ({
  server: {
    host: "::",
    port: 8080,
    hmr: {
      overlay: false,
    },
  },
  plugins: [react(), bootstrapApiPlugin(), mode === "development" && componentTagger()].filter(Boolean),
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
    dedupe: ["react", "react-dom", "react/jsx-runtime", "react/jsx-dev-runtime", "@tanstack/react-query", "@tanstack/query-core"],
  },
  build: {
    chunkSizeWarningLimit: 750,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes("node_modules")) return undefined;
          if (id.includes("recharts")) return "vendor-charts";
          if (id.includes("react-hook-form") || id.includes("@hookform") || id.includes("node_modules/zod") || id.includes("node_modules\\zod")) return "vendor-forms";
          if (id.includes("@tanstack/")) return "vendor-query";
          if (id.includes("@radix-ui/") || id.includes("lucide-react") || id.includes("/clsx/") || id.includes("tailwind-merge") || id.includes("class-variance-authority")) return "vendor-ui";
          if (id.includes("react-dom") || id.includes("react-router") || id.includes("/react/")) return "vendor-react";
        },
      },
    },
  },
}));
