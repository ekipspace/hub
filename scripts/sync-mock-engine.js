/* Mock API motorunun (plugins/mock-api/public/engine.mjs) Supabase Edge Function'ındaki kopyasını
   günceller. Edge Function yalnızca supabase/functions altındaki dosyaları paketleyebildiği için
   kopya repoda durur; kaynak her zaman plugin'deki dosyadır.

     node scripts/sync-mock-engine.js          kopyayı yazar
     node scripts/sync-mock-engine.js --check  fark varsa hata ile çıkar (CI) */

const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "..");
const SRC = path.join(ROOT, "plugins/mock-api/public/engine.mjs");
const DST = path.join(ROOT, "supabase/functions/mock/engine.mjs");

const src = fs.readFileSync(SRC, "utf8");
const dst = fs.existsSync(DST) ? fs.readFileSync(DST, "utf8") : null;

if (process.argv.includes("--check")) {
  if (src !== dst) {
    console.error("[mock-engine] supabase/functions/mock/engine.mjs güncel değil. Çalıştır: node scripts/sync-mock-engine.js");
    process.exit(1);
  }
  console.log("[mock-engine] kopya güncel");
} else if (src === dst) {
  console.log("[mock-engine] kopya zaten güncel");
} else {
  fs.writeFileSync(DST, src);
  console.log("[mock-engine] supabase/functions/mock/engine.mjs yazıldı");
}
