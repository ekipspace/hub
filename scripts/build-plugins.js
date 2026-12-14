/* Build adımı olan plugin frontend'lerini derler (dist yoksa veya --force ise).
   Hub image build'i (Dockerfile) ve GitHub Pages workflow'u tarafından çağrılır.
   package.json'ında "build" script'i olmayan pluginler (tek dosyalı statik araçlar,
   sadece backend'i olanlar) derlenmez; dosyaları olduğu gibi servis edilir. */

const { execSync } = require("child_process");
const fs = require("fs");
const path = require("path");

const { Registry } = require("../src/registry");
const registry = new Registry();

const force = process.argv.includes("--force");

function buildScriptOf(root) {
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
    return pkg.scripts && pkg.scripts.build ? pkg.scripts.build : null;
  } catch {
    return null;
  }
}

for (const [id, plugin] of Object.entries(registry.all())) {
  if (!plugin.dist) {
    console.log(`[build] ${id}: frontend yok, atlanıyor`);
    continue;
  }
  if (!buildScriptOf(plugin.root)) {
    console.log(`[build] ${id}: build adımı yok, dosyalar olduğu gibi kullanılır`);
    continue;
  }
  if (!force && fs.existsSync(path.join(plugin.dist, "index.html"))) {
    console.log(`[build] ${id}: dist mevcut, atlanıyor`);
    continue;
  }
  console.log(`[build] ${id}: npm install + build…`);
  const lock = fs.existsSync(path.join(plugin.root, "package-lock.json"));
  execSync(lock ? "npm ci" : "npm install", { cwd: plugin.root, stdio: "inherit" });
  execSync("npm run build", { cwd: plugin.root, stdio: "inherit" });
  console.log(`[build] ${id}: tamam`);
}

console.log("[build] tüm plugin'ler hazır");
