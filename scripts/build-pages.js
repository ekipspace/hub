/* GitHub Pages için statik kopya üretir: dist/
     dist/index.html        katalog (plugin listesi sayfaya gömülü, API yok)
     dist/assets/           ortak tasarım sistemi
     dist/apps/<id>/        tarayıcıda çalışan pluginlerin frontend'i
   Pages sadece dosya sunar: Node sunucusu, child process ve proxy yoktur. Bu yüzden
   her plugin plugins.json'daki "pages" alanına göre ele alınır:
     true     tarayıcıda tam çalışır, kopyalanır
     "local"  backend'i var ama onsuz da çalışır (tek cihaz modu), kopyalanır
     "supabase"       statik kopyada sunucu işini Supabase görür; Supabase ayarlı değilse "local" gibidir
     "supabase-only"  aynısı, ama tek cihaz modu yoktur: Supabase ayarlı değilse false gibidir
     false    backend şart, kopyalanmaz; katalogda "Sunucu gerekir" olarak görünür
   Alan yoksa: backend'i olmayan ve dist'i olan plugin true, diğerleri false sayılır.
   Bütün yollar göreli olduğu için çıktı herhangi bir alt yolda (/hub/ gibi) çalışır.

   Kullanım: node scripts/build-pages.js [--out dist] */

const fs = require("fs");
const path = require("path");

const { Registry } = require("../src/registry");
const { withReturnLink } = require("../src/return-link");

const ROOT = path.resolve(__dirname, "..");
const outArg = process.argv.indexOf("--out");
const OUT = path.resolve(ROOT, outArg > -1 ? process.argv[outArg + 1] : "dist");

const registry = new Registry();

/* Mock API motorunun Edge Function'daki kopyası kaynağından ayrışmışsa derleme dursun */
require("child_process").execFileSync(process.execPath, [path.join(__dirname, "sync-mock-engine.js"), "--check"], { stdio: "inherit" });

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });
fs.cpSync(path.join(ROOT, "public"), OUT, { recursive: true });

function pagesMode(plugin) {
  const hasBackend = !!(plugin.backend && plugin.backend.enabled);
  let mode = plugin.pages === undefined ? !hasBackend && !!plugin.dist : plugin.pages;
  if (mode === "supabase-only") mode = supabase ? "supabase" : false;
  if (mode && !plugin.dist) {
    throw new Error(`${plugin.id}: "pages" açık ama "dist" yok; statik kopyaya konacak dosya yok`);
  }
  return mode;
}

/* Kopyalanan HTML'lere, ortak kabuğu kullanmıyorlarsa hub'a dönüş bağlantısı eklenir
   (tam hub'da src/index.js aynı işi istek anında yapar). */
function addReturnLinks(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) addReturnLinks(full);
    else if (entry.name.endsWith(".html")) {
      const html = fs.readFileSync(full, "utf8");
      const next = withReturnLink(html, "../../");
      if (next !== html) fs.writeFileSync(full, next);
    }
  }
}

/* Ortak ayar: dist/assets/hub-config.json. Statik kopyada sunucu işini Supabase görür
   (README, "Supabase"); adres ve yayınlanabilir anahtar derleme ortamından gelir:
     SUPABASE_URL              https://<proje>.supabase.co
     SUPABASE_PUBLISHABLE_KEY  sb_publishable_... (ya da eski "anon" anahtarı)
   İkisi de tarayıcıya gider ve gizli değildir; veriyi veritabanındaki kurallar korur.
   Gizli anahtar (sb_secret_..., service_role) buraya konursa derleme durur.
   Değişkenler yoksa dosya boş kalır ve pluginler tek cihaz modunda çalışır. */
function supabaseConfig() {
  const url = (process.env.SUPABASE_URL || "").trim().replace(/\/+$/, "");
  const key = (process.env.SUPABASE_PUBLISHABLE_KEY || "").trim();
  if (!url && !key) return null;
  if (!url || !key) throw new Error("SUPABASE_URL ve SUPABASE_PUBLISHABLE_KEY birlikte verilmeli");
  if (!/^https?:\/\/[^/\s]+$/.test(url)) throw new Error(`SUPABASE_URL geçersiz: ${url}`);
  let role = "";
  try {
    role = JSON.parse(Buffer.from(key.split(".")[1], "base64url").toString("utf8")).role || "";
  } catch {
    // JWT değil: yeni biçimli anahtar
  }
  if (key.startsWith("sb_secret_") || role === "service_role") {
    throw new Error("SUPABASE_PUBLISHABLE_KEY gizli bir anahtar içeriyor; yayınlanabilir (publishable/anon) anahtarı ver");
  }
  return { url, key };
}

const supabase = supabaseConfig();
fs.writeFileSync(
  path.join(OUT, "assets", "hub-config.json"),
  JSON.stringify(supabase ? { supabase } : {}, null, 2) + "\n"
);
console.log(`[pages] supabase: ${supabase ? supabase.url : "ayarlı değil (tek cihaz modu)"}`);

/* Katalogdaki durum etiketi */
function status(mode) {
  if (mode === "supabase") return supabase ? "cloud" : "local";
  if (mode === "local") return "local";
  return mode ? "static" : "needs-server";
}

const list = [];
for (const plugin of Object.values(registry.all())) {
  const mode = pagesMode(plugin);
  const hasBackend = !!(plugin.backend && plugin.backend.enabled);
  if (mode) {
    if (!fs.existsSync(path.join(plugin.dist, "index.html"))) {
      throw new Error(`${plugin.id}: ${path.relative(ROOT, plugin.dist)}/index.html yok. Önce: node scripts/build-plugins.js`);
    }
    const target = path.join(OUT, "apps", plugin.id);
    fs.cpSync(plugin.dist, target, { recursive: true });
    addReturnLinks(target);
  }
  list.push({
    id: plugin.id,
    name: plugin.name,
    description: plugin.description,
    icon: plugin.icon,
    hasBackend,
    status: status(mode),
  });
  console.log(`[pages] ${plugin.id}: ${{ local: "kopyalandı (tek cihaz modu)", cloud: "kopyalandı (Supabase ile canlı)", static: "kopyalandı" }[status(mode)] || "sunucu gerekir, kopyalanmadı"}`);
}

/* Katalog: listeyi sayfaya göm. "<" kaçışı, JSON'un script etiketini kapatmasını önler. */
const indexPath = path.join(OUT, "index.html");
const data = JSON.stringify({ plugins: list }).replace(/</g, "\\u003c");
const html = fs.readFileSync(indexPath, "utf8");
if (!html.includes("</head>")) throw new Error("public/index.html içinde </head> bulunamadı");
fs.writeFileSync(indexPath, html.replace("</head>", () => `  <script>window.HUB_STATIC = ${data};</script>\n</head>`));

/* Bilinmeyen adresler için: Pages 404.html'i her derinlikte aynı dosyadan sunar,
   bu yüzden stil sayfaya gömülü ve katalog bağlantısı çalışma anında hesaplanır. */
fs.writeFileSync(
  path.join(OUT, "404.html"),
  `<!DOCTYPE html>
<html lang="tr">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Sayfa bulunamadı · POC Hub</title>
  <style>
    body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: #f3f5f7; color: #14213d; font: 15px/1.5 system-ui, -apple-system, "Segoe UI", sans-serif; }
    main { max-width: 420px; padding: 24px; }
    h1 { margin: 0 0 8px; font-size: 20px; font-weight: 600; }
    p { margin: 0 0 20px; color: #56617a; }
    a { display: inline-flex; align-items: center; height: 36px; padding: 0 14px; border-radius: 10px; background: #0f766e; color: #fff; font-weight: 500; text-decoration: none; }
    a:hover { background: #0c5f59; }
    a:focus-visible { outline: 2px solid #0f766e; outline-offset: 2px; }
  </style>
</head>
<body>
  <main>
    <h1>Bu adreste bir şey yok</h1>
    <p>Aradığın araç taşınmış ya da hub'ın bu statik kopyasında yer almıyor olabilir.</p>
    <a id="home" href="/">POC Hub kataloğuna dön</a>
  </main>
  <script>
    /* <kullanıcı>.github.io/<repo>/ altında kök, yolun ilk parçasıdır; özel alan adında "/" */
    var first = location.pathname.split("/")[1];
    if (location.hostname.endsWith(".github.io") && first) document.getElementById("home").href = "/" + first + "/";
  </script>
</body>
</html>
`
);

/* Jekyll'i kapat: dosyalar olduğu gibi yayınlansın */
fs.writeFileSync(path.join(OUT, ".nojekyll"), "");

console.log(`[pages] hazır: ${path.relative(ROOT, OUT)}/ (${list.filter((p) => p.status !== "needs-server").length}/${list.length} araç çalışır)`);
