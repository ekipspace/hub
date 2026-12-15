import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";

export default defineConfig({
  plugins: [vue()],
  // Göreli taban: aynı derleme hub altında (/apps/scrum-poker/) ve GitHub Pages'te
  // (/hub/apps/scrum-poker/) çalışır. API/WS tabanı çalışma anında sayfa adresinden türetilir.
  base: "./",
  server: {
    port: 5174,
    proxy: {
      // Geliştirme sırasında API/WS plugin backend'ine düşer (hub bu backend'i :4105'te çalıştırır)
      "/api": "http://localhost:4105",
      "/ws": { target: "ws://localhost:4105", ws: true },
      // Ortak tasarım sistemi hub'dan gelir
      "^/assets/(hub\\.css|theme\\.js|hub-config\\.json|icons\\.svg|favicon\\.svg|fonts/.*)": "http://localhost:4100",
    },
  },
  build: {
    outDir: "dist",
    emptyOutDir: true,
  },
});
