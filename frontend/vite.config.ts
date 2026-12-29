import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

// The backend the development server passes API and sign-in requests to.
const backend = process.env.BACKEND_URL ?? "http://127.0.0.1:8000";
// The Host header is kept, so the backend's same-origin check of the login form passes.
const proxy = { target: backend, changeOrigin: false };

export default defineConfig({
  // Served under /app/, beside the API (/api) and the login page (/auth).
  base: "/app/",
  plugins: [react(), tailwindcss()],
  server: { port: 5180, strictPort: true, proxy: { "/api": proxy, "/auth": proxy } },
  build: { target: "es2024" },
  test: {
    environment: "jsdom",
    setupFiles: "./src/test-setup.ts",
    env: { TZ: "America/New_York" },
  },
});
