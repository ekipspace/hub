/* File Drop plugin - iki kişi arasında dosya alışverişi.
   Akış: biri dosyayı parolayla yükler → link + parolayı paylaşır → diğeri parolayla indirir.
   Dosya en çok 50 MB, 7 gün saklanır; süresi dolanlar saatlik temizlikte silinir.

   Depolama diskte (FILE_DROP_DIR, yoksa plugins/file-drop/data/):
     <id>.bin    dosyanın kendisi
     <id>.json   meta: ad, boyut, tür, parola özeti (scrypt + salt), bitiş zamanı
     <id>.part   yüklenmekte olan dosya (bitince .bin olur)
   Meta diske yazıldığı için sunucu yeniden başlayınca dosyalar kaybolmaz. Hatalı parola sayacı
   ve indirme token'ları bellekte durur (restart'ta sıfırlanmaları zararsız).

   Uçlar (hub altında /apps/file-drop/api/...):
     POST /api/files                  gövde ham dosya; X-File-Name, X-Password (URI-encoded)
     GET  /api/files/:id              ad, boyut, bitiş (parola istemez)
     POST /api/files/:id/download     { password } → 60 sn'lik tek kullanımlık token
     GET  /api/files/:id/blob?t=...   dosyayı indirir (attachment) */

const http = require("http");
const fs = require("fs");
const fsp = require("fs/promises");
const path = require("path");
const crypto = require("crypto");
const { promisify } = require("util");

const scrypt = promisify(crypto.scrypt);

const PORT = process.env.PORT || 4104;
const PUBLIC_DIR = path.join(__dirname, "public");
/* Hub'ın ortak tasarım sistemi; tek başına çalışırken (`node server.js`) bu sunucu verir. */
const HUB_ASSETS_DIR = path.join(__dirname, "..", "..", "public", "assets");
const DATA_DIR = path.resolve(process.env.FILE_DROP_DIR || path.join(__dirname, "data"));

const MAX_BYTES = 50 * 1024 * 1024;
const TTL_MS = 7 * 24 * 60 * 60 * 1000;
/* Diskin dolmaması için toplam sınır (k8s'te PVC 5Gi). */
const MAX_TOTAL_BYTES = Number(process.env.FILE_DROP_MAX_TOTAL_BYTES) || 4 * 1024 * 1024 * 1024;
const PASSWORD_MIN = 4;
const PASSWORD_MAX = 128;
const NAME_MAX = 200;
const MAX_FAILURES = 5;
const FAILURE_WINDOW_MS = 10 * 60 * 1000;
const TOKEN_TTL_MS = 60 * 1000;
const PART_STALE_MS = 60 * 60 * 1000;
const CLEANUP_EVERY_MS = 60 * 60 * 1000;

const ID_RE = /^[a-f0-9]{32}$/;

fs.mkdirSync(DATA_DIR, { recursive: true });

/* id -> { count, since } : pencere içindeki hatalı parola denemeleri */
const failures = new Map();
/* token -> { id, exp } */
const tokens = new Map();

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

function fail(res, code, error, extra = {}) {
  return send(res, code, JSON.stringify({ error }), "application/json", { "Cache-Control": "no-store", ...extra });
}

function readJsonBody(req, limit = 4096) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on("data", (c) => {
      size += c.length;
      if (size > limit) {
        reject(Object.assign(new Error("too large"), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on("end", () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}"));
      } catch {
        reject(Object.assign(new Error("bad json"), { status: 400 }));
      }
    });
    req.on("error", reject);
  });
}

const filePath = (id, ext) => path.join(DATA_DIR, id + ext);

function decodeHeader(value) {
  if (typeof value !== "string") return "";
  try {
    return decodeURIComponent(value);
  } catch {
    return null;
  }
}

/* Ad yalnızca gösterilir ve indirmede önerilir; diskte dosya adı her zaman id'dir. */
function cleanName(raw) {
  const base = String(raw).split(/[\\/]/).pop();
  // kontrol karakterleri ve yön değiştiren Unicode işaretleri atılır
  const name = base.replace(/[\u0000-\u001f\u007f\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, "").trim();
  return name.slice(0, NAME_MAX) || "dosya";
}

async function hashPassword(password, salt = crypto.randomBytes(16)) {
  const hash = await scrypt(password, salt, 32);
  return { salt: salt.toString("hex"), hash: hash.toString("hex") };
}

async function checkPassword(password, meta) {
  const { hash } = await hashPassword(password, Buffer.from(meta.salt, "hex"));
  const a = Buffer.from(hash, "hex");
  const b = Buffer.from(meta.hash, "hex");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

async function readMeta(id) {
  try {
    return JSON.parse(await fsp.readFile(filePath(id, ".json"), "utf8"));
  } catch {
    return null;
  }
}

async function removeFile(id) {
  await Promise.all([".bin", ".json", ".part"].map((ext) => fsp.rm(filePath(id, ext), { force: true })));
  failures.delete(id);
}

/* Süresi dolmuşsa siler ve null döner */
async function liveMeta(id) {
  const meta = await readMeta(id);
  if (!meta) return null;
  if (Date.parse(meta.expiresAt) <= Date.now()) {
    await removeFile(id);
    return null;
  }
  return meta;
}

const publicInfo = (id, meta) => ({ id, name: meta.name, size: meta.size, expiresAt: meta.expiresAt });

async function usedBytes() {
  let total = 0;
  for (const entry of await fsp.readdir(DATA_DIR)) {
    if (!entry.endsWith(".bin") && !entry.endsWith(".part")) continue;
    try {
      total += (await fsp.stat(path.join(DATA_DIR, entry))).size;
    } catch {
      // bu arada silinmiş
    }
  }
  return total;
}

/* ---------- Yükleme ---------- */
async function handleUpload(req, res) {
  const rawName = decodeHeader(req.headers["x-file-name"]);
  const password = decodeHeader(req.headers["x-password"]);
  if (!rawName) return fail(res, 400, "Dosya adı eksik.");
  if (password === null || password.length < PASSWORD_MIN || password.length > PASSWORD_MAX) {
    return fail(res, 400, `Parola ${PASSWORD_MIN}-${PASSWORD_MAX} karakter olmalı.`);
  }
  const declared = Number(req.headers["content-length"]);
  if (req.headers["content-length"] !== undefined && declared > MAX_BYTES) {
    return fail(res, 413, "Dosya 50 MB'tan büyük olamaz.", { Connection: "close" });
  }
  if (req.headers["content-length"] !== undefined && declared === 0) {
    return fail(res, 400, "Dosya boş.");
  }
  if ((await usedBytes()) + (declared || 0) > MAX_TOTAL_BYTES) {
    return fail(res, 507, "Sunucudaki paylaşım alanı dolu. Bir süre sonra yeniden dene.", { Connection: "close" });
  }

  const id = crypto.randomBytes(16).toString("hex");
  const part = filePath(id, ".part");
  const out = fs.createWriteStream(part, { flags: "wx" });
  let size = 0;
  let aborted = false;

  const abort = async (code, message) => {
    if (aborted) return;
    aborted = true;
    req.unpipe(out);
    out.destroy();
    await fsp.rm(part, { force: true });
    if (code && !res.headersSent) {
      fail(res, code, message, { Connection: "close" });
      // kalan gövdeyi okumadan bağlantıyı kapat
      res.on("finish", () => req.destroy());
    }
  };

  req.on("data", (chunk) => {
    size += chunk.length;
    if (size > MAX_BYTES) abort(413, "Dosya 50 MB'tan büyük olamaz.");
  });
  req.on("aborted", () => abort());
  req.on("error", () => abort());
  out.on("error", (e) => {
    console.error("[file-drop] yazma hatası:", e.message);
    abort(500, "Dosya kaydedilemedi.");
  });

  out.on("finish", async () => {
    if (aborted) return;
    if (size === 0) return abort(400, "Dosya boş.");
    try {
      const { salt, hash } = await hashPassword(password);
      const now = Date.now();
      const meta = {
        name: cleanName(rawName),
        size,
        mime: String(req.headers["content-type"] || "application/octet-stream").slice(0, 100),
        salt,
        hash,
        createdAt: new Date(now).toISOString(),
        expiresAt: new Date(now + TTL_MS).toISOString(),
      };
      await fsp.rename(part, filePath(id, ".bin"));
      const tmp = filePath(id, ".json.tmp");
      await fsp.writeFile(tmp, JSON.stringify(meta));
      await fsp.rename(tmp, filePath(id, ".json"));
      console.log(`[file-drop] yüklendi ${id} (${size} bayt)`);
      send(res, 201, JSON.stringify(publicInfo(id, meta)), "application/json", { "Cache-Control": "no-store" });
    } catch (e) {
      console.error("[file-drop] kayıt hatası:", e.message);
      await removeFile(id);
      if (!res.headersSent) fail(res, 500, "Dosya kaydedilemedi.");
    }
  });

  req.pipe(out);
}

/* ---------- Parola doğrulama → indirme token'ı ---------- */
async function handleDownload(req, res, id) {
  let body;
  try {
    body = await readJsonBody(req);
  } catch (e) {
    return fail(res, e.status || 400, "İstek okunamadı.");
  }
  const meta = await liveMeta(id);
  if (!meta) return fail(res, 404, "Dosya bulunamadı ya da süresi doldu.");

  const now = Date.now();
  let f = failures.get(id);
  if (f && now - f.since > FAILURE_WINDOW_MS) {
    failures.delete(id);
    f = null;
  }
  if (f && f.count >= MAX_FAILURES) {
    const retry = Math.ceil((f.since + FAILURE_WINDOW_MS - now) / 1000);
    return fail(res, 429, "Çok fazla hatalı deneme. Birkaç dakika sonra yeniden dene.", { "Retry-After": String(retry) });
  }

  const password = typeof body.password === "string" ? body.password : "";
  if (!password || password.length > PASSWORD_MAX || !(await checkPassword(password, meta))) {
    if (f) f.count += 1;
    else failures.set(id, { count: 1, since: now });
    const left = MAX_FAILURES - failures.get(id).count;
    return fail(res, 401, left > 0 ? `Parola yanlış. ${left} deneme hakkın kaldı.` : "Parola yanlış. Deneme hakkın doldu; birkaç dakika sonra yeniden dene.");
  }

  failures.delete(id);
  const token = crypto.randomBytes(24).toString("hex");
  tokens.set(token, { id, exp: now + TOKEN_TTL_MS });
  return send(res, 200, JSON.stringify({ url: `api/files/${id}/blob?t=${token}`, name: meta.name }), "application/json", { "Cache-Control": "no-store" });
}

/* ---------- Dosyayı akıt ---------- */
async function handleBlob(req, res, id, token) {
  const entry = token && tokens.get(token);
  if (!entry || entry.id !== id || entry.exp < Date.now()) {
    if (entry) tokens.delete(token);
    return fail(res, 404, "İndirme bağlantısının süresi doldu. Parolayı yeniden gir.");
  }
  tokens.delete(token); // tek kullanımlık
  const meta = await liveMeta(id);
  if (!meta) return fail(res, 404, "Dosya bulunamadı ya da süresi doldu.");

  const ascii = meta.name.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
  res.writeHead(200, {
    "Content-Type": "application/octet-stream",
    "Content-Length": meta.size,
    "Content-Disposition": `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(meta.name)}`,
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  });
  const stream = fs.createReadStream(filePath(id, ".bin"));
  stream.on("error", () => res.destroy());
  stream.pipe(res);
}

/* ---------- Ortak tasarım sistemi (/assets/*), mock-api'deki ile aynı ---------- */
function serveAsset(req, res, pathname) {
  if (req.method !== "GET" && req.method !== "HEAD") {
    return send(res, 405, JSON.stringify({ error: "method not allowed" }), "application/json", { Allow: "GET, HEAD" });
  }
  let rel;
  try { rel = decodeURIComponent(pathname.slice("/assets/".length)); }
  catch { return send(res, 400, JSON.stringify({ error: "bad path" })); }
  const full = path.join(HUB_ASSETS_DIR, rel);
  if (rel.includes("\0") || (full !== HUB_ASSETS_DIR && !full.startsWith(HUB_ASSETS_DIR + path.sep))) {
    return send(res, 403, JSON.stringify({ error: "forbidden" }));
  }
  fs.stat(full, (err, stat) => {
    if (err || !stat.isFile()) return send(res, 404, JSON.stringify({ error: "not found" }));
    res.writeHead(200, {
      "Content-Type": MIME[path.extname(full).toLowerCase()] || "application/octet-stream",
      "Content-Length": stat.size,
      "Cache-Control": "public, max-age=300",
    });
    if (req.method === "HEAD") return res.end();
    fs.createReadStream(full).pipe(res);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
  const pathname = url.pathname;

  try {
    if (pathname === "/api/files" && req.method === "POST") return await handleUpload(req, res);

    const m = pathname.match(/^\/api\/files\/([^/]+)(\/download|\/blob)?$/);
    if (m) {
      const id = m[1];
      if (!ID_RE.test(id)) return fail(res, 404, "Dosya bulunamadı ya da süresi doldu.");
      if (!m[2] && req.method === "GET") {
        const meta = await liveMeta(id);
        if (!meta) return fail(res, 404, "Dosya bulunamadı ya da süresi doldu.");
        return send(res, 200, JSON.stringify(publicInfo(id, meta)), "application/json", { "Cache-Control": "no-store" });
      }
      if (m[2] === "/download" && req.method === "POST") return await handleDownload(req, res, id);
      if (m[2] === "/blob" && req.method === "GET") return await handleBlob(req, res, id, url.searchParams.get("t"));
      return fail(res, 405, "method not allowed");
    }

    if (pathname.startsWith("/assets/")) return serveAsset(req, res, pathname);

    /* Statik arayüz (tek başına çalışırken; hub altında dist'ten hub verir). Supervisor'ın
       sağlık yoklaması da GET / ister. */
    if (req.method === "GET" && (pathname === "/" || pathname === "/index.html")) {
      res.writeHead(200, { "Content-Type": MIME[".html"] });
      return fs.createReadStream(path.join(PUBLIC_DIR, "index.html")).pipe(res);
    }

    return fail(res, 404, "not found");
  } catch (e) {
    console.error("[file-drop]", e);
    if (!res.headersSent) fail(res, 500, "Sunucu hatası.");
    else res.destroy();
  }
});

/* ---------- Temizlik: süresi dolan dosyalar, yarım kalan yüklemeler, sahipsiz parçalar ---------- */
async function cleanup() {
  const now = Date.now();
  let removed = 0;
  let entries;
  try {
    entries = await fsp.readdir(DATA_DIR);
  } catch (e) {
    console.error("[file-drop] temizlik:", e.message);
    return;
  }
  const ids = new Set(entries.map((e) => e.split(".")[0]).filter((id) => ID_RE.test(id)));
  for (const id of ids) {
    const meta = await readMeta(id);
    if (meta && Date.parse(meta.expiresAt) > now) continue;
    if (!meta) {
      // meta yoksa: ya yükleme sürüyordur (.part, yeni) ya da yarım kalmıştır
      try {
        const st = await fsp.stat(filePath(id, entries.includes(id + ".part") ? ".part" : ".bin"));
        if (now - st.mtimeMs < PART_STALE_MS) continue;
      } catch {
        // dosya yok, kalanları sil
      }
    }
    await removeFile(id);
    await fsp.rm(filePath(id, ".json.tmp"), { force: true });
    removed += 1;
  }
  for (const [t, entry] of tokens) if (entry.exp < now) tokens.delete(t);
  for (const [id, f] of failures) if (now - f.since > FAILURE_WINDOW_MS) failures.delete(id);
  if (removed) console.log(`[file-drop] temizlik: ${removed} dosya silindi`);
}

cleanup().finally(() => {
  setInterval(cleanup, CLEANUP_EVERY_MS).unref();
  server.listen(PORT, () => {
    console.log(`File Drop → http://localhost:${PORT} (depo: ${DATA_DIR})`);
  });
});
