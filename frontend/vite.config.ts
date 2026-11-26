import path from "node:path";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// Dev: `npm run dev` on :5173 proxies the API to the FastAPI backend on :8004.
// Build: output goes to ../web/dist, which FastAPI serves at "/".
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { "@": path.resolve(__dirname, "./src") } },
  server: {
    port: 5173,
    proxy: { "/api": "http://localhost:8004", "/static": "http://localhost:8004" },
  },
  build: { outDir: "../web/dist", emptyOutDir: true, chunkSizeWarningLimit: 900 },
});
