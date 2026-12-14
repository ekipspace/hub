/* Plugin frontend'lerini hazırlar. Hub image build'i (Dockerfile) ve GitHub
   Pages workflow'u tarafından çağrılır.

   - Build'li plugin  (package.json'da "build" script'i var): npm install +
     npm run build (dist yoksa veya --force ise).
   - Statik plugin    (build script'i yok): dist klasörü elle yazılıp commit
     edilmiştir; build edilmez, sadece index.html'in yerinde olduğu doğrulanır.
   - Dış kaynaklı plugin (plugins.json'da "source" var): kodu başka bir repoda
     yaşar. Buradaki commit'e sabitlenir, build'den önce "root" klasörüne çekilir
     ve build'li plugin gibi derlenir. Klasör git'e girmez (.gitignore).

   Her durumda dist/index.html yoksa script hata ile çıkar — böylece
   eksik frontend, image'da sessiz bir 404 yerine build hatası olur.

   plugins.json'daki isteğe bağlı "build" alanı:
     "args":     ["--base", "./"]   `npm run build -- ...` olarak eklenir
     "supabase": { "url": "VITE_SUPABASE_URL", "key": "VITE_SUPABASE_PUBLISHABLE_KEY" }
                 Ayarını derlemeye gömen plugin için: ortamdaki SUPABASE_URL ve
                 SUPABASE_PUBLISHABLE_KEY (scripts/supabase-env.js) bu adlarla build'e
                 verilir. Hangi ayarla derlendiği dist/hub-build.json'a yazılır; ayar
                 değişince --force olmadan da yeniden derlenir.

   Bayraklar:
     --force      dist mevcut olsa da build'li pluginleri yeniden build et
     --prune-dev  build sonrası devDependencies'i sil (image'a sadece backend'in
                  runtime bağımlılıkları gitsin); backend'i olmayan pluginde
                  node_modules tümüyle silinir */

const { execSync, execFileSync } = require("child_process");
const fs = require("fs");
const path = require("path");

const { Registry } = require("../src/registry");
const { supabaseConfig } = require("./supabase-env");
const registry = new Registry();

const force = process.argv.includes("--force");
const pruneDev = process.argv.includes("--prune-dev");

const BUILD_INFO = "hub-build.json";

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return null;
  }
}

function hasBuildScript(root) {
  const pkg = readJson(path.join(root, "package.json"));
  return !!(pkg && pkg.scripts && pkg.scripts.build); // package.json yok → statik plugin
}

/* Dış kaynağı "root" klasörüne, plugins.json'daki commit'e getirir.
   Dönüş: klasörün içeriği değiştiyse true (dist eskidi, yeniden build gerekir). */
function syncSource(id, plugin) {
  const { repo, commit } = plugin.source;
  if (typeof repo !== "string" || !repo) throw new Error(`${id}: "source.repo" yok`);
  if (!/^([0-9a-f]{40}|[0-9a-f]{64})$/.test(commit || "")) {
    throw new Error(`${id}: "source.commit" tam bir commit kimliği olmalı (dal ya da etiket adı değil)`);
  }
  const root = plugin.root;
  const git = (...args) => execFileSync("git", args, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] }).trim();
  const isCheckout = fs.existsSync(path.join(root, ".git"));

  if (!isCheckout && fs.existsSync(root) && fs.readdirSync(root).length) {
    // git kopyası değil: kaynak elle konmuş ya da image'da temizlenmiş. Olduğu gibi kullan.
    console.log(`[build] ${id}: ${path.relative(process.cwd(), root)} git kopyası değil, olduğu gibi kullanılıyor`);
    return false;
  }
  if (isCheckout) {
    if (git("rev-parse", "HEAD") === commit) {
      console.log(`[build] ${id}: kaynak hazır (${commit.slice(0, 7)})`);
      return false;
    }
  } else {
    fs.mkdirSync(root, { recursive: true });
    // Kimliğin uzunluğu reponun nesne biçimini söyler: 64 hane SHA-256, 40 hane SHA-1
    git("init", "-q", `--object-format=${commit.length === 64 ? "sha256" : "sha1"}`);
  }
  console.log(`[build] ${id}: kaynak çekiliyor: ${repo} @ ${commit.slice(0, 7)}`);
  git("fetch", "-q", "--depth", "1", repo, commit);
  git("checkout", "-q", "--detach", "FETCH_HEAD");
  const head = git("rev-parse", "HEAD");
  if (head !== commit) throw new Error(`${id}: çekilen commit ${head}, beklenen ${commit}`);
  return true;
}

/* package.json "engines.node" yalın bir ">=N" ise ve bu makinedeki Node daha eskiyse,
   npm'in uzun hata çıktısı yerine ne gerektiğini söyle. */
function checkNode(id, root) {
  const pkg = readJson(path.join(root, "package.json"));
  const wanted = /^>=\s*(\d+)/.exec((pkg && pkg.engines && pkg.engines.node) || "");
  const current = Number(process.versions.node.split(".")[0]);
  if (wanted && current < Number(wanted[1])) {
    throw new Error(`${id}: Node ${wanted[1]} ya da yenisi gerekir, bu makinede ${process.versions.node} var`);
  }
}

/* Hub her plugini /apps/<id>/ altında, statik kopya ise bir alt yolda (/hub/apps/<id>/)
   sunar. Kökten başlayan (/assets/...) adresler orada 404 olur; derleme bunu yakalasın. */
function absoluteRefs(indexHtml) {
  const html = fs.readFileSync(indexHtml, "utf8");
  return [...html.matchAll(/\s(?:src|href)="(\/(?!\/)[^"]*)"/g)].map((m) => m[1]);
}

const supabase = supabaseConfig();
const missing = [];

for (const [id, plugin] of Object.entries(registry.all())) {
  if (!plugin.dist) {
    console.log(`[build] ${id}: frontend yok, atlanıyor`);
    continue;
  }
  const indexHtml = path.join(plugin.dist, "index.html");
  const distRel = path.relative(process.cwd(), plugin.dist);
  const build = plugin.build || {};
  const hasBackend = !!(plugin.backend && plugin.backend.enabled);

  const sourceChanged = plugin.source ? syncSource(id, plugin) : false;

  if (!hasBuildScript(plugin.root)) {
    if (fs.existsSync(indexHtml)) {
      console.log(`[build] ${id}: statik (build adımı yok), ${distRel} hazır`);
    } else {
      missing.push(`${id}: ${distRel}/index.html yok (statik plugin — dosyalar commit edildi mi, .dockerignore dışlıyor mu?)`);
    }
    continue;
  }

  // Ayarını derlemeye gömen plugin: dist başka bir ayarla derlenmişse eskidir
  const info = build.supabase ? { supabase: supabase ? supabase.url : null } : null;
  const infoPath = path.join(plugin.dist, BUILD_INFO);
  const stale = info && JSON.stringify(readJson(infoPath)) !== JSON.stringify(info);

  if (!force && !sourceChanged && !stale && fs.existsSync(indexHtml)) {
    console.log(`[build] ${id}: dist mevcut, atlanıyor`);
    continue;
  }

  checkNode(id, plugin.root);
  const env = { ...process.env };
  if (build.supabase) {
    // Ayar yoksa değişkenler boş verilir: plugin kendi .env dosyasından başka bir projeye bağlanmasın
    env[build.supabase.url] = supabase ? supabase.url : "";
    env[build.supabase.key] = supabase ? supabase.key : "";
    console.log(`[build] ${id}: supabase: ${supabase ? supabase.url : "ayarlı değil"}`);
  }
  // Dış kaynağın kilit dosyası varsa birebir o sürümler kurulur
  const install = plugin.source && fs.existsSync(path.join(plugin.root, "package-lock.json")) ? "ci" : "install";
  console.log(`[build] ${id}: npm ${install} + build…`);
  execFileSync("npm", [install], { cwd: plugin.root, stdio: "inherit", env });
  execFileSync("npm", ["run", "build", ...(build.args && build.args.length ? ["--", ...build.args] : [])], { cwd: plugin.root, stdio: "inherit", env });
  if (!fs.existsSync(indexHtml)) {
    missing.push(`${id}: build bitti ama ${distRel}/index.html oluşmadı (plugins.json "dist" yolu doğru mu?)`);
    continue;
  }
  const absolute = absoluteRefs(indexHtml);
  if (absolute.length) {
    missing.push(`${id}: ${distRel}/index.html kökten başlayan adres içeriyor (${absolute[0]}); hub altında açılmaz. Göreli taban ile derle (Vite: "build": { "args": ["--base", "./"] })`);
    continue;
  }
  if (info) fs.writeFileSync(infoPath, JSON.stringify(info) + "\n");
  if (pruneDev) {
    if (hasBackend) {
      console.log(`[build] ${id}: devDependencies temizleniyor…`);
      execSync("npm prune --omit=dev", { cwd: plugin.root, stdio: "inherit" });
    } else {
      console.log(`[build] ${id}: backend yok, node_modules siliniyor…`);
      fs.rmSync(path.join(plugin.root, "node_modules"), { recursive: true, force: true });
      // Dış kaynağın git geçmişi de image'a gitmesin (klasör artık "elle konmuş" sayılır)
      if (plugin.source) fs.rmSync(path.join(plugin.root, ".git"), { recursive: true, force: true });
    }
  }
  console.log(`[build] ${id}: ✓`);
}

if (missing.length) {
  console.error("[build] HATA — frontend dosyaları eksik:");
  for (const m of missing) console.error(`  - ${m}`);
  process.exit(1);
}

console.log("[build] tüm plugin'ler hazır");
