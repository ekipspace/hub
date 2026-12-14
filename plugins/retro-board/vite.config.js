import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";

export default defineConfig({
  plugins: [vue()],
  // Hub altında /apps/retro-board/ yolundan servis edilir
  base: "/apps/retro-board/",
  server: {
    port: 5173,
    proxy: {
      // Geliştirme sırasında API/WS üretim sunucusuna düşer
      // (hub manager bu backend'i :4101'de çalıştırır)
      "/api": "http://localhost:4101",
      "/ws": { target: "ws://localhost:4101", ws: true },
    },
  },
  build: {
    outDir: "dist",
    chunkSizeWarningLimit: 1200,
  },
});
