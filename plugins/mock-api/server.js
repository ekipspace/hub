/* Mock API plugin - frontend ekibinin beklemeden çalışması için sahte endpoint'ler.
   Odalar gibi in-memory: restart'ta sıfırlanır (POC davranışı; kalıcılık istenirse dosyaya yazılır).
   Akış: UI'da endpoint tanımla → dönen JSON/şablonu yaz → /apps/mock-api/m/<id> üzerinden servisle. */

const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

/* Veri üretici ve şablon motoru tek kaynaktan gelir: public/engine.mjs (tarayıcı ve Supabase
   Edge Function da aynı dosyayı kullanır). ES modülü olduğu için dinamik import ile yüklenir;
   sunucu, yükleme bitince dinlemeye başlar (dosyanın sonu). */
let engine = null;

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
    return send(res, 200, JSON.stringify({ types: engine.FIELD_TYPES }));
  }

  if (req.method === "POST" && pathname === "/api/generate") {
    const payload = JSON.parse((await readBody(req)) || "{}");
    const schema = payload.schema || payload.fields || {};
    const format = ["json", "csv", "ndjson"].includes(payload.format) ? payload.format : "json";
    if (!Object.keys(schema).length) {
      return send(res, 400, JSON.stringify({ error: "şema boş olamaz" }));
    }
    try {
      const out = engine.generate(schema, payload.count, format);
      return send(res, 200, out.text, out.type);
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
    return send(res, 200, JSON.stringify(engine.templateFromSchema(schema)));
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
      const out = engine.renderResponse(ep.body);
      const headers = { "Access-Control-Allow-Origin": "*" };
      // son çağrı bilgisini kaydet (UI'da gösterilir)
      ep.lastHit = { at: new Date().toISOString(), method: req.method, from: req.headers["x-forwarded-for"] || req.socket.remoteAddress || "?" };
      ep.hitCount = (ep.hitCount || 0) + 1;
      send(res, ep.status, out.text, out.type, headers);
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

import("./public/engine.mjs")
  .then((mod) => {
    engine = mod;
    server.listen(PORT, () => {
      console.log(`Mock API → http://localhost:${PORT} (yönetim paneli)`);
    });
  })
  .catch((e) => {
    console.error("Mock API: public/engine.mjs yüklenemedi:", e.message);
    process.exit(1);
  });
