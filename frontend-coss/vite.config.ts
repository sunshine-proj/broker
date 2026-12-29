import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

// The HeroUI frontend's API client, types and formatting, shared so that both
// frontends show the same data in the same way. Only UI-free modules are
// imported from there: api/, lib/ and the Change, Sparkline and YieldCurveChart
// components.
const shared = fileURLToPath(new URL("../frontend/src", import.meta.url));

// The backend the development server passes API and sign-in requests to.
const backend = process.env.BACKEND_URL ?? "http://127.0.0.1:8000";
// The Host header is kept, so the backend's same-origin check of the login form passes.
const proxy = { target: backend, changeOrigin: false };

export default defineConfig({
  // The same path as the HeroUI frontend, so the login page sends the browser
  // back here. The two run side by side on different ports.
  base: "/app/",
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { "@shared": shared, "@": fileURLToPath(new URL("./src", import.meta.url)) },
    // Shared modules must use this app's copies, or React's hooks and the
    // query client's context break.
    dedupe: ["react", "react-dom", "@tanstack/react-query", "lightweight-charts"],
  },
  server: {
    port: 5182,
    strictPort: true,
    proxy: { "/api": proxy, "/auth": proxy },
    fs: { allow: [".", shared] },
  },
  preview: { port: 5182, strictPort: true, proxy: { "/api": proxy, "/auth": proxy } },
  build: { target: "es2024" },
  test: {
    environment: "jsdom",
    setupFiles: "./src/test-setup.ts",
    env: { TZ: "America/New_York" },
  },
});
