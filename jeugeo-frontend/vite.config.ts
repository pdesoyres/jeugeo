import { resolve } from "node:path";
import { defineConfig } from "vite";

// Single-page frontend: the GéoQuizz SPA. In production the backend (Fastify)
// serves the built output and reverse-proxies the API; in dev Vite serves the
// page and proxies /api to the backend on port 8080.
export default defineConfig({
  root: "src",
  publicDir: "public",
  // Absolute asset URLs (assets served from the domain root by the backend).
  base: "/",
  build: {
    outDir: "../dist",
    emptyOutDir: true,
    rollupOptions: {
      input: {
        main: resolve(import.meta.dirname, "src/index.html"),
      },
    },
  },
  server: {
    proxy: {
      "/api": "http://localhost:8080",
    },
  },
});
