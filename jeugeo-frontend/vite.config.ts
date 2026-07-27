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
    // The dev counterpart of the policy in `jeugeo-backend/src/lib/csp.ts`. In
    // production the backend serves the document and its header is the one the
    // browser enforces; here Vite serves it, so the page would have no policy at
    // all unless this one existed — and a CSP nobody exercises in dev is a CSP
    // discovered in production.
    //
    // It cannot be the same policy, and the differences are exactly Vite's dev
    // machinery — everything else (the origins the app itself talks to) is
    // copied over unchanged, so a host added to one file has to be added to the
    // other:
    //
    //   'unsafe-inline' in script-src   the HMR client and the plugins inject
    //                                   inline module scripts into the page.
    //   'unsafe-inline' in style-src    dev CSS arrives as <style> elements
    //                                   pushed by the HMR client, and the error
    //                                   overlay builds its own.
    //   ws: wss: in connect-src         the HMR socket. wss over the https dev
    //                                   server, ws if COOKIE_SECURE=false sends
    //                                   you back to plain http.
    //
    // So dev proves the *origins* right and cannot prove the inline rules right;
    // what it would miss is caught by loading the built app from the backend
    // (`pnpm build && pnpm start`), which is the only place the real policy runs.
    headers: {
      "content-security-policy": [
        "default-src 'none'",
        "script-src 'self' 'unsafe-inline'",
        "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
        "font-src https://fonts.gstatic.com",
        "img-src 'self' https://flagcdn.com",
        "connect-src 'self' ws: wss: https://raw.githubusercontent.com",
        "form-action 'self'",
        "base-uri 'none'",
        "frame-ancestors 'none'",
      ].join("; "),
    },
    proxy: {
      // Upstream is plain http; the browser still talks https to Vite.
      "/api": "http://localhost:8080",
    },
  },
});
