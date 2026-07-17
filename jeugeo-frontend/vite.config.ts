import { resolve } from "node:path";
import basicSsl from "@vitejs/plugin-basic-ssl";
import { defineConfig } from "vite";

// Single-page frontend: the GéoQuizz SPA. In production the backend (Fastify)
// serves the built output and reverse-proxies the API; in dev Vite serves the
// page and proxies /api to the backend on port 8080.
export default defineConfig({
  root: "src",
  publicDir: "public",
  // Absolute asset URLs (assets served from the domain root by the backend).
  base: "/",
  // Serve dev over https (self-signed cert; accept the browser warning once). The
  // backend always sets a `Secure` / `__Host-` session cookie, and the browser only
  // sees the https hop to Vite, so it accepts the cookie through the /api proxy even
  // though the proxy's upstream is plain http.
  plugins: [basicSsl()],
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
      // Upstream is plain http; the browser still talks https to Vite.
      "/api": "http://localhost:8080",
    },
  },
});
