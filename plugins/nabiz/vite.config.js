import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";

export default defineConfig({
  plugins: [vue()],
  // Göreli taban: aynı derleme hub altında (/apps/nabiz/) ve GitHub Pages'te
  // (/hub/apps/nabiz/) çalışır. WS tabanı çalışma anında sayfa adresinden türetilir (src/base.js).
  base: "./",
  server: {
    port: 5174,
    proxy: {
      "/api": "http://localhost:4104",
      "/ws": { target: "ws://localhost:4104", ws: true },
      "^/assets/(hub\\.css|theme\\.js|hub-config\\.json|icons\\.svg|favicon\\.svg|fonts/.*)": "http://localhost:4100",
    },
  },
  build: { outDir: "dist", emptyOutDir: true },
});
