/* Plugin frontend'lerini hazırlar. Hub image build'i (Dockerfile) ve GitHub
   Pages workflow'u tarafından çağrılır.

   - Build'li plugin  (package.json'da "build" script'i var): npm install +
     npm run build (dist yoksa veya --force ise).
   - Statik plugin    (build script'i yok): dist klasörü elle yazılıp commit
     edilmiştir; build edilmez, sadece index.html'in yerinde olduğu doğrulanır.

   Her iki durumda da dist/index.html yoksa script hata ile çıkar — böylece
   eksik frontend, image'da sessiz bir 404 yerine build hatası olur.

   Bayraklar:
     --force      dist mevcut olsa da build'li pluginleri yeniden build et
     --prune-dev  build sonrası devDependencies'i sil (image'a sadece backend'in
                  runtime bağımlılıkları gitsin) */

const { execSync } = require("child_process");
const fs = require("fs");
const path = require("path");

const { Registry } = require("../src/registry");
const registry = new Registry();

const force = process.argv.includes("--force");
const pruneDev = process.argv.includes("--prune-dev");

function hasBuildScript(root) {
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
    return !!(pkg.scripts && pkg.scripts.build);
  } catch {
    return false; // package.json yok → statik plugin
  }
}

const missing = [];

for (const [id, plugin] of Object.entries(registry.all())) {
  if (!plugin.dist) {
    console.log(`[build] ${id}: frontend yok, atlanıyor`);
    continue;
  }
  const indexHtml = path.join(plugin.dist, "index.html");
  const distRel = path.relative(process.cwd(), plugin.dist);

  if (!hasBuildScript(plugin.root)) {
    if (fs.existsSync(indexHtml)) {
      console.log(`[build] ${id}: statik (build adımı yok), ${distRel} hazır`);
    } else {
      missing.push(`${id}: ${distRel}/index.html yok (statik plugin — dosyalar commit edildi mi, .dockerignore dışlıyor mu?)`);
    }
    continue;
  }

  if (!force && fs.existsSync(indexHtml)) {
    console.log(`[build] ${id}: dist mevcut, atlanıyor`);
    continue;
  }
  console.log(`[build] ${id}: npm install + build…`);
  execSync("npm install", { cwd: plugin.root, stdio: "inherit" });
  execSync("npm run build", { cwd: plugin.root, stdio: "inherit" });
  if (!fs.existsSync(indexHtml)) {
    missing.push(`${id}: build bitti ama ${distRel}/index.html oluşmadı (plugins.json "dist" yolu doğru mu?)`);
    continue;
  }
  if (pruneDev) {
    console.log(`[build] ${id}: devDependencies temizleniyor…`);
    execSync("npm prune --omit=dev", { cwd: plugin.root, stdio: "inherit" });
  }
  console.log(`[build] ${id}: ✓`);
}

if (missing.length) {
  console.error("[build] HATA — frontend dosyaları eksik:");
  for (const m of missing) console.error(`  - ${m}`);
  process.exit(1);
}

console.log("[build] tüm plugin'ler hazır");
