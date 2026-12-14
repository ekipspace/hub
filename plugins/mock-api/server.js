/* Mock API plugin - frontend ekibinin beklemeden çalışması için sahte endpoint'ler.
   Odalar gibi in-memory: restart'ta sıfırlanır (POC davranışı; kalıcılık istenirse dosyaya yazılır).
   Akış: UI'da endpoint tanımla → dönen JSON/şablonu yaz → /apps/mock-api/m/<id> üzerinden servisle. */

const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const PORT = process.env.PORT || 4103;
const PUBLIC_DIR = path.join(__dirname, "public");
/* Hub'ın ortak tasarım sistemi (hub.css, ikonlar, fontlar). Panel hub altında açıldığında
   /assets/* isteğini hub karşılar; `node server.js` ile tek başına çalışırken bu sunucu verir. */
const HUB_ASSETS_DIR = path.join(__dirname, "..", "..", "public", "assets");

/* ---------- Endpoint store ---------- */
// id -> { id, name, method, path, status, delayMs, body (string), latencyHistory }
const endpoints = new Map();

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
};

function send(res, code, body, type = "application/json", extra = {}) {
  res.writeHead(code, { "Content-Type": type, ...extra });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve) => {
    let b = "";
    req.on("data", (c) => (b += c));
    req.on("end", () => resolve(b));
  });
}

/* ---------- Şablon + alan generator kütüphanesi ----------
   body içinde {{ }} ifadeleri desteklenir (renderTemplate) VEYA alan şeması verilir (generateRow).
   Şema alan tipleri: name, surname, fullname, email, phone, tckn, birthdate, int, money,
   percent, word, sentence, paragraph, enum, bool, city, uuid, ip, date, timestamp, avatar.
   Her tipin ürettiği değerler Türkçe odaklı ve VPN/iç ağ uyumlu (dış URL üretmez). */

const NAMES = ["Ahmet", "Ayşe", "Mehmet", "Fatma", "Mustafa", "Zeynep", "Emre", "Elif", "Burak", "Merve", "Can", "Deniz", "Kerem", "Selin", "Yusuf", "Ece", "Onur", "Buse", "Barış", "Nur"];
const SURNAMES = ["Yılmaz", "Kaya", "Demir", "Şahin", "Çelik", "Yıldız", "Yıldırım", "Öztürk", "Aydın", "Özdemir", "Arslan", "Doğan", "Kılıç", "Aslan", "Çetin", "Kara", "Koç", "Kurt", "Özkan", "Şimşek"];
const CITIES = ["Adana", "Adıyaman", "Afyonkarahisar", "Ankara", "Antalya", "Aydın", "Balıkesir", "Bursa", "Çanakkale", "Denizli", "Diyarbakır", "Edirne", "Erzurum", "Eskişehir", "Gaziantep", "Hatay", "İstanbul", "İzmir", "Kayseri", "Kocaeli", "Konya", "Malatya", "Manisa", "Mardin", "Mersin", "Muğla", "Nevşehir", "Niğde", "Ordu", "Rize", "Sakarya", "Samsun", "Sivas", "Tekirdağ", "Trabzon", "Şanlıurfa", "Van", "Yozgat", "Zonguldak"];
const LOREM_WORDS = ["lorem", "ipsum", "dolor", "sit", "amet", "consectetur", "adipiscing", "elit", "sed", "do", "eiusmod", "tempor", "incididunt", "ut", "labore", "et", "dolore", "magna", "aliqua", "enim", "ad", "minim", "veniam", "quis", "nostrud", "exercitation", "ullamco", "laboris", "nisi", "aliquip", "ex", "ea", "commodo", "consequat", "duis", "aute", "irure", "in", "reprehenderit", "voluptate", "velit", "esse", "cillum", "eu", "fugiat", "nulla", "pariatur", "excepteur", "sint", "occaecat", "cupidatat", "non", "proident", "sunt", "culpa", "qui", "officia", "deserunt", "mollit", "anim", "id", "est", "laborum"];
const AVATAR_EMOJIS = [" 😀", "😎", "🤓", "👩‍💻", "👨‍💻", "🧑‍🎨", "👩‍🔬", "👨‍🍳", "🙋", "🧑‍🚀", "🐻", "🦊", "🐧", "🦉", "🐙", "🌟"];

const rnd = (arr) => arr[Math.floor(Math.random() * arr.length)];
const rndInt = (min, max) => min + Math.floor(Math.random() * (max - min + 1));

/* Geçerli TC Kimlik No üretimi (11 hane: ilk hane 1-9, son hane çift kuralı,
   10. hane checksum'ı her iki parça için) */
function genTckn() {
  const d = [rndInt(1, 9)];
  for (let i = 1; i < 9; i++) d.push(rndInt(0, 9));
  const oddSum = d[0] + d[2] + d[4] + d[6] + d[8];
  const evenSum = d[1] + d[3] + d[5] + d[7];
  d.push((oddSum * 7 - evenSum) % 10);
  d.push((oddSum + evenSum + d[9]) % 10);
  return d.join("");
}

function genEmail(name, surname) {
  const domains = ["gmail.com", "hotmail.com", "outlook.com", "yandex.com", "ornek.com.tr", "firma.com.tr"];
  const styles = [
    `${name}.${surname}`.toLowerCase().replace(/[çğıöşü]/g, (c) => ({ ç: "c", ğ: "g", ı: "i", ö: "o", ş: "s", ü: "u" }[c] || c)),
    `${name[0]}${surname}`.toLowerCase().replace(/[çğıöşü]/g, (c) => ({ ç: "c", ğ: "g", ı: "i", ö: "o", ş: "s", ü: "u" }[c] || c)),
    `${name.toLowerCase().replace(/[çğıöşü]/g, (c) => ({ ç: "c", ğ: "g", ı: "i", ö: "o", ş: "s", ü: "u" }[c] || c))}${rndInt(1, 999)}`,
  ];
  return `${rnd(styles)}@${rnd(domains)}`;
}

function genPhone() {
  const op = rnd(["501", "505", "506", "507", "521", "522", "523", "524", "530", "531", "532", "533", "534", "535", "536", "537", "538", "539", "540", "541", "542", "543", "544", "545", "546", "547", "548", "549"]);
  return `+90 ${op} ${rndInt(100, 999)} ${rndInt(10, 99)} ${rndInt(10, 99)}`;
}

function genMoney(min = 10, max = 100000) {
  const v = (min + Math.random() * (max - min)).toFixed(2);
  return `${Number(v).toLocaleString("tr-TR")} ₺`;
}

function genWord() {
  return rnd(LOREM_WORDS);
}
function genSentence(words = 8) {
  const s = Array.from({ length: words }, genWord).join(" ");
  return s[0].toUpperCase() + s.slice(1) + ".";
}
function genParagraph(sentences = 3) {
  return Array.from({ length: sentences }, () => genSentence()).join(" ");
}

/* Alan tipi -> değer üretici.
   opts: { min, max, values (enum), from, to (tarih) } */
function genValue(type, opts = {}, ctx = {}) {
  switch (type) {
    // {{id}}: panelin ve varsayılan body'nin önerdiği şablon; kısa rastgele kimlik
    case "id": return crypto.randomBytes(4).toString("hex");
    case "name": return ctx._name || (ctx._name = rnd(NAMES));
    case "surname": return ctx._surname || (ctx._surname = rnd(SURNAMES));
    case "fullname": {
      const n = ctx._name || (ctx._name = rnd(NAMES));
      const s = ctx._surname || (ctx._surname = rnd(SURNAMES));
      return `${n} ${s}`;
    }
    case "email": return genEmail(
      ctx._name || (ctx._name = rnd(NAMES)),
      ctx._surname || (ctx._surname = rnd(SURNAMES))
    );
    case "phone": return genPhone();
    case "tckn": return genTckn();
    case "birthdate": {
      const y = rndInt(1950, 2005), m = rndInt(1, 12), d = rndInt(1, 28);
      return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    }
    case "int": return rndInt(opts.min ?? 1, opts.max ?? 100);
    case "money": return genMoney(opts.min, opts.max);
    case "percent": return `${rndInt(0, 100)}%`;
    case "word": return genWord();
    case "sentence": return genSentence(opts.words);
    case "paragraph": return genParagraph(opts.sentences);
    case "enum": {
      if (!Array.isArray(opts.values) || !opts.values.length) return null;
      return rnd(opts.values);
    }
    case "bool": return Math.random() > 0.5;
    case "city": return rnd(CITIES);
    case "uuid": return crypto.randomUUID();
    case "ip": return `${rndInt(10, 223)}.${rndInt(0, 255)}.${rndInt(0, 255)}.${rndInt(1, 254)}`;
    case "date": {
      const from = opts.from ? new Date(opts.from).getTime() : Date.now() - 365 * 864e5;
      const to = opts.to ? new Date(opts.to).getTime() : Date.now();
      return new Date(from + Math.random() * (to - from)).toISOString().slice(0, 10);
    }
    case "timestamp": return new Date().toISOString();
    case "avatar": return rnd(AVATAR_EMOJIS).trim();
    case "given": return opts.value !== undefined ? String(opts.value) : null;
    default: return null;
  }
}

/* Şema -> satır üretimi.
   schema: { "alanAdı": { type: "email" }, "puan": { type: "int", min: 0, max: 10 }, ... }
   ctx aynı satırdaki alanlar arasında tutarlılık sağlar (ad+soyad+email aynı kişi). */
function generateRow(schema) {
  const ctx = {};
  const row = {};
  for (const [key, def] of Object.entries(schema)) {
    row[key] = genValue(def.type, def, ctx);
  }
  return row;
}

/* Şema -> mevcut {{ }} şablon diline çevirme (endpoint body'si için):
   { "ad": {type:"name"} }  ->  '{ "ad": "{{name}}" }'
   enum: values listesi şablona gömülemez; generateRow kullanmak gerekir. */
function schemaToTemplate(schema) {
  const parts = [];
  for (const [key, def] of Object.entries(schema)) {
    const raw = def.type === "int" ? genValueTemplate(def) : `{{${def.type}}}`;
    if (typeof genValue(def.type, def, {}) === "string") parts.push(`"${key}": "${raw}"`);
    else parts.push(`"${key}": ${raw}`);
  }
  return `{ ${parts.join(", ")} }`;
}
function genValueTemplate(def) {
  if (def.min !== undefined || def.max !== undefined) return `{{int ${def.min ?? 1}-${def.max ?? 100}}}`;
  return "{{int 1-100}}";
}

/* ---------- Eski renderTemplate ({{ }} ifadeleri) - geriye dönük uyumluluk ---------- */
function renderTemplate(body) {
  return body.replace(/\{\{\s*(\w+)\s*(?:(\d+)-(\d+))?\s*\}\}/g, (_, fn, a, b) => {
    // eski yerleşikler + yeni generator tipleri (argümansız kullanılabilenler)
    const val = genValue(fn, { min: a ? parseInt(a, 10) : undefined, max: b ? parseInt(b, 10) : undefined, values: null }, {});
    if (val === null) {
      // wrap edilemeyenler (enum gibi) boş dönmek yerine tip adını bırak
      return fn === "int" ? String(rndInt(parseInt(a || "1", 10), parseInt(b || "100", 10))) : "";
    }
    return typeof val === "string" ? val : JSON.stringify(val);
  });
}

/* Dizi çoğaltma: body JSON array ve elemanı {{xN}} ile bitiyorsa N kopya üret.
   Tek-nesne şablonunda {{int ...}} gibi tırnaksız ifadeler JSON.parse'i bozduğu
   için önce şablon işlenir, sonuç JSON olduysa pretty-print edilir. */
function renderBody(raw) {
  // 1) dizi-şablonu biçimi: ["<dize>{{xN}}"]
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length === 1 && typeof parsed[0] === "string" && /\{\{x(\d+)\}\}$/.test(parsed[0])) {
      const m = parsed[0].match(/\{\{x(\d+)\}\}$/);
      const n = parseInt(m[1], 10);
      const tmpl = parsed[0].replace(/\{\{x(\d+)\}\}$/, "");
      const arr = [];
      for (let i = 0; i < n; i++) arr.push(JSON.parse(renderTemplate(tmpl)));
      return JSON.stringify(arr, null, 2);
    }
  } catch { /* dizi-şablonu değil - devam */ }

  // 2) tek-nesne/serbest metin: şablon işaretlerini üret, sonra JSON'laştır
  const rendered = renderTemplate(raw);
  try {
    return JSON.stringify(JSON.parse(rendered), null, 2);
  } catch {
    return rendered; // JSON değilse olduğu gibi (plain text mock'lar için)
  }
}

/* ---------- Veri üretici API ----------
   POST /api/generate { schema, count, format }
   - schema: { alanAdı: { type, min?, max?, values?, from?, to? } }
   - count: satır sayısı (1-1000)
   - format: "json" (dizi) | "csv" | "ndjson"
   - fields de desteklenir: { "ad": "name", "puan": "int" } kısa gösterim */
   /* Ayrıca şema -> endpoint şablonu:
   POST /api/schema-to-template { schema }  -> mevcut {{ }} body formatına çevirir */
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const pathname = url.pathname;

  /* Alan tipi kataloğu (UI select'i bunu çizer) */
  if (req.method === "GET" && pathname === "/api/field-types") {
    return send(res, 200, JSON.stringify({
      types: [
        { type: "name", label: "Ad", group: "Kişi" },
        { type: "surname", label: "Soyad", group: "Kişi" },
        { type: "fullname", label: "Ad Soyad", group: "Kişi" },
        { type: "email", label: "E-posta", group: "Kişi" },
        { type: "phone", label: "Telefon (+90)", group: "Kişi" },
        { type: "tckn", label: "TC Kimlik No (geçerli)", group: "Kişi" },
        { type: "birthdate", label: "Doğum tarihi", group: "Kişi" },
        { type: "int", label: "Sayı (aralık)", group: "Sayı" },
        { type: "money", label: "Para (₺)", group: "Sayı" },
        { type: "percent", label: "Yüzde", group: "Sayı" },
        { type: "word", label: "Kelime", group: "Metin" },
        { type: "sentence", label: "Cümle", group: "Metin" },
        { type: "paragraph", label: "Paragraf", group: "Metin" },
        { type: "given", label: "Sabit değer", group: "Metin" },
        { type: "enum", label: "Seçim listesi", group: "Metin" },
        { type: "bool", label: "Doğru/Yanlış", group: "Diğer" },
        { type: "city", label: "Şehir (TR)", group: "Konum" },
        { type: "uuid", label: "UUID", group: "Teknik" },
        { type: "ip", label: "IP adresi", group: "Teknik" },
        { type: "date", label: "Tarih (aralık)", group: "Teknik" },
        { type: "timestamp", label: "Timestamp (ISO)", group: "Teknik" },
        { type: "avatar", label: "Avatar (emoji)", group: "Diğer" },
      ],
    }));
  }

  if (req.method === "POST" && pathname === "/api/generate") {
    const payload = JSON.parse((await readBody(req)) || "{}");
    const schema = payload.schema || payload.fields || {};
    const count = Math.min(Math.max(Number(payload.count) || 1, 1), 1000);
    const format = ["json", "csv", "ndjson"].includes(payload.format) ? payload.format : "json";

    if (!Object.keys(schema).length) {
      return send(res, 400, JSON.stringify({ error: "şema boş olamaz" }));
    }

    try {
      const rows = Array.from({ length: count }, () => generateRow(schema));

      if (format === "csv") {
        const keys = Object.keys(schema);
        const csvEsc = (v) => {
          const s = v === null || v === undefined ? "" : String(v);
          return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
        };
        const csv = [keys.join(","), ...rows.map((r) => keys.map((k) => csvEsc(r[k])).join(","))].join("\n");
        return send(res, 200, csv, "text/csv; charset=utf-8");
      }

      if (format === "ndjson") {
        return send(res, 200, rows.map((r) => JSON.stringify(r)).join("\n"), "text/plain; charset=utf-8");
      }

      return send(res, 200, JSON.stringify(rows, null, 2));
    } catch (e) {
      return send(res, 400, JSON.stringify({ error: "üretim hatası: " + e.message }));
    }
  }

  if (req.method === "POST" && pathname === "/api/schema-to-template") {
    const payload = JSON.parse((await readBody(req)) || "{}");
    const schema = payload.schema || {};
    if (!Object.keys(schema).length) {
      return send(res, 400, JSON.stringify({ error: "şema boş olamaz" }));
    }
    // enum/given gibi şablona sığmayan tipler varsa uyarı ver, yine de çevir (null düşer)
    const unsupported = Object.entries(schema)
      .filter(([, d]) => ["enum", "given"].includes(d.type))
      .map(([k]) => k);
    return send(res, 200, JSON.stringify({
      template: schemaToTemplate(schema),
      warning: unsupported.length ? `Şu alanlar şablonda üretilemez (endpoint yanlış değer döner): ${unsupported.join(", ")}. Bu alanlar için Mock data üreticinin çıktısını kullan.` : null,
    }));
  }

  /* Ortak tasarım sistemi: /assets/* (salt okunur; sadece tek başına çalışmada kullanılır) */
  if (pathname.startsWith("/assets/")) {
    if (req.method !== "GET" && req.method !== "HEAD") {
      return send(res, 405, JSON.stringify({ error: "method not allowed" }), "application/json", { Allow: "GET, HEAD" });
    }
    let rel;
    try { rel = decodeURIComponent(pathname.slice("/assets/".length)); }
    catch { return send(res, 400, JSON.stringify({ error: "bad path" })); }
    const filePath = path.join(HUB_ASSETS_DIR, rel);
    // dizin dışına çıkma (../) ve NUL baytı engeli
    if (rel.includes("\0") || (filePath !== HUB_ASSETS_DIR && !filePath.startsWith(HUB_ASSETS_DIR + path.sep))) {
      return send(res, 403, JSON.stringify({ error: "forbidden" }));
    }
    return fs.stat(filePath, (err, stat) => {
      if (err || !stat.isFile()) return send(res, 404, JSON.stringify({ error: "not found" }));
      res.writeHead(200, {
        "Content-Type": MIME[path.extname(filePath).toLowerCase()] || "application/octet-stream",
        "Content-Length": stat.size,
        "Cache-Control": "public, max-age=300",
      });
      if (req.method === "HEAD") return res.end();
      fs.createReadStream(filePath).pipe(res);
    });
  }

  /* Statik frontend (yönetim paneli) */
  if (req.method === "GET" && (pathname === "/" || pathname === "/index.html")) {
    res.writeHead(200, { "Content-Type": MIME[".html"] });
    return fs.createReadStream(path.join(PUBLIC_DIR, "index.html")).pipe(res);
  }

  /* Endpoint CRUD */
  if (pathname === "/api/endpoints") {
    if (req.method === "GET") {
      return send(res, 200, JSON.stringify([...endpoints.values()]));
    }
    if (req.method === "POST") {
      const body = JSON.parse((await readBody(req)) || "{}");
      const id = crypto.randomBytes(4).toString("hex");
      const ep = {
        id,
        name: String(body.name || "Adsız").slice(0, 60),
        method: ["GET", "POST", "PUT", "PATCH", "DELETE"].includes(body.method) ? body.method : "GET",
        path: ("/" + String(body.path || "yeni-endpoint").replace(/^\/+/, "")).slice(0, 120),
        status: [200, 201, 204, 400, 401, 403, 404, 418, 500].includes(Number(body.status)) ? Number(body.status) : 200,
        delayMs: Math.min(Number(body.delayMs) || 0, 10000),
        body: String(body.body || "{}").slice(0, 20000),
        createdAt: new Date().toISOString(),
      };
      // path benzersizliği: aynı method+path varsa reddet
      for (const e of endpoints.values()) {
        if (e.method === ep.method && e.path === ep.path) {
          return send(res, 409, JSON.stringify({ error: `${ep.method} ${ep.path} zaten tanımlı` }));
        }
      }
      endpoints.set(id, ep);
      return send(res, 201, JSON.stringify(ep));
    }
  }

  const epMatch = pathname.match(/^\/api\/endpoints\/([a-f0-9]+)$/);
  if (epMatch) {
    const ep = endpoints.get(epMatch[1]);
    if (!ep) return send(res, 404, JSON.stringify({ error: "endpoint bulunamadı" }));

    if (req.method === "PUT") {
      const body = JSON.parse((await readBody(req)) || "{}");
      Object.assign(ep, {
        name: body.name !== undefined ? String(body.name).slice(0, 60) : ep.name,
        method: body.method && ["GET", "POST", "PUT", "PATCH", "DELETE"].includes(body.method) ? body.method : ep.method,
        path: body.path !== undefined ? ("/" + String(body.path).replace(/^\/+/, "")).slice(0, 120) : ep.path,
        status: body.status !== undefined && [200, 201, 204, 400, 401, 403, 404, 418, 500].includes(Number(body.status)) ? Number(body.status) : ep.status,
        delayMs: body.delayMs !== undefined ? Math.min(Number(body.delayMs) || 0, 10000) : ep.delayMs,
        body: body.body !== undefined ? String(body.body).slice(0, 20000) : ep.body,
      });
      return send(res, 200, JSON.stringify(ep));
    }

    if (req.method === "DELETE") {
      endpoints.delete(epMatch[1]);
      return send(res, 200, JSON.stringify({ ok: true }));
    }
  }

  /* ---------- Mock endpoint'ler: /m/<id> ----------
     Herhangi bir method ile çağrılabilir; tanımlı method + status + delay + şablon ile yanıt verir. */
  const mockMatch = pathname.match(/^\/m\/([a-f0-9]+)(\/.*)?$/);
  if (mockMatch) {
    const ep = endpoints.get(mockMatch[1]);
    if (!ep) return send(res, 404, JSON.stringify({ error: "böyle bir mock yok" }));

    // delay simülasyonu
    const t = setTimeout(() => {
      const rendered = renderBody(ep.body);
      // JSON mu kontrol et - Content-Type buna göre
      let isJson = true;
      try { JSON.parse(rendered); } catch { isJson = false; }
      const headers = { "Access-Control-Allow-Origin": "*" };
      if (isJson) headers["Content-Type"] = "application/json; charset=utf-8";
      // son çağrı bilgisini kaydet (UI'da gösterilir)
      ep.lastHit = { at: new Date().toISOString(), method: req.method, from: req.headers["x-forwarded-for"] || req.socket.remoteAddress || "?" };
      ep.hitCount = (ep.hitCount || 0) + 1;
      send(res, ep.status, rendered, isJson ? "application/json; charset=utf-8" : "text/plain; charset=utf-8", headers);
    }, ep.delayMs);

    // istek iptal edilirse timer'ı temizle
    res.on("close", () => clearTimeout(t));
    return;
  }

  /* OPTIONS: mock'lara dışarıdan (VPN içindeki başka tool'lardan) CORS için izin */
  if (req.method === "OPTIONS" && mockMatch) {
    return send(res, 204, "", "text/plain", {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET,POST,PUT,PATCH,DELETE,OPTIONS",
      "Access-Control-Allow-Headers": "*",
    });
  }

  return send(res, 404, JSON.stringify({ error: "not found" }));
});

server.listen(PORT, () => {
  console.log(`Mock API → http://localhost:${PORT} (yönetim paneli)`);
});
