/* Her plugin'in frontend'ini sırayla build eder (dist yoksa veya force ise).
   Hub image build'i sırasında Dockerfile tarafından çağrılır. */

const { execSync } = require("child_process");
const fs = require("fs");
const path = require("path");

const { Registry } = require("../src/registry");
const registry = new Registry();

const force = process.argv.includes("--force");

for (const [id, plugin] of Object.entries(registry.all())) {
  if (!plugin.dist) {
    console.log(`[build] ${id}: frontend yok, atlanıyor`);
    continue;
  }
  if (!force && fs.existsSync(path.join(plugin.dist, "index.html"))) {
    console.log(`[build] ${id}: dist mevcut, atlanıyor`);
    continue;
  }
  console.log(`[build] ${id}: npm install + build…`);
  execSync("npm install", { cwd: plugin.root, stdio: "inherit" });
  execSync("npm run build", { cwd: plugin.root, stdio: "inherit" });
  console.log(`[build] ${id}: ✓`);
}

console.log("[build] tüm plugin'ler hazır");
