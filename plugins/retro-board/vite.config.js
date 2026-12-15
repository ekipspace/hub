import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";

export default defineConfig({
  plugins: [vue()],
  // Göreli taban: aynı derleme hub altında (/apps/retro-board/) ve GitHub Pages'te
  // (/hub/apps/retro-board/) çalışır. API/WS tabanı çalışma anında sayfa adresinden
  // türetilir (src/base.js).
  base: "./",
  server: {
    port: 5173,
    proxy: {
      // Geliştirme sırasında API/WS plugin backend'ine düşer
      // (hub bu backend'i :4101'de çalıştırır)
      "/api": "http://localhost:4101",
      "/ws": { target: "ws://localhost:4101", ws: true },
      // Ortak tasarım sistemi (../../assets/hub.css, ikonlar, fontlar) hub'dan gelir
      "^/assets/(hub\\.css|theme\\.js|hub-config\\.json|icons\\.svg|favicon\\.svg|fonts/.*)": "http://localhost:4100",
    },
  },
  build: {
    outDir: "dist",
    emptyOutDir: true,
    chunkSizeWarningLimit: 1200,
  },
});
