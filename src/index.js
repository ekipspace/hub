/* POC Hub entrypoint:
   - /            : landing (plugin kataloğu)
   - /assets/*    : ortak tasarım sistemi (hub.css, fontlar, ikonlar)
   - /api/plugins : plugin listesi + durum
   - /apps/:id/*  : plugin frontend statik dosyaları
   - /apps/:id/api/* ve /apps/:id/ws : backend child process'e proxy */

const http = require("http");
const fs = require("fs");
const path = require("path");
const httpProxy = require("http-proxy");

const { Registry } = require("./registry");
const { PluginSupervisor } = require("./supervisor");
const { withReturnLink } = require("./return-link");

const PORT = process.env.PORT || 4100;

const registry = new Registry();
const supervisor = new PluginSupervisor(registry);
const proxy = httpProxy.createProxyServer({ ws: true });

proxy.on("error", (err, req, res) => {
  console.error("[proxy]", err.message);
  if (res && !res.headersSent) {
    res.writeHead(502, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ error: "plugin backend unavailable" }));
  }
});

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".map": "application/json",
};

function send(res, code, body, type = "application/json") {
  res.writeHead(code, { "Content-Type": type });
  res.end(body);
}

async function pluginStatus(id) {
  const plugin = registry.get(id);
  if (!plugin) return null;
  // statü sorgusu backend'i tetiklemez; supervisor ne biliyorsa onu döner
  // (stopped | starting | running | exited | unhealthy), backend yoksa "static"
  const hasBackend = !!(plugin.backend && plugin.backend.enabled);
  const status = hasBackend ? supervisor.status(id) : "static";
  return {
    id,
    name: plugin.name,
    description: plugin.description,
    icon: plugin.icon,
    status,
    url: `/apps/${id}/`,
    hasBackend,
  };
}

function serveStatic(req, res, plugin, pathname) {
  // /apps/:id/ → dist/index.html
  const distRoot = plugin.dist;
  let rel = decodeURIComponent(pathname);
  // pathname başındaki /apps/<id> kısmını at
  rel = rel.replace(/^\/apps\/[^/]+/, "");
  if (rel === "" || rel === "/") rel = "/index.html";

  const filePath = path.join(distRoot, rel);
  if (!filePath.startsWith(distRoot)) {
    return send(res, 403, JSON.stringify({ error: "forbidden" }));
  }

  const injectBar = (res, code, htmlPath) => {
    fs.readFile(htmlPath, (err, data) => {
      if (err) return send(res, 500, "500");
      res.writeHead(code, { "Content-Type": MIME[".html"] });
      res.end(withReturnLink(data.toString("utf8"), "/", { homeOnly: plugin.returnLink === "home" }));
    });
  };

  fs.stat(filePath, (err, stat) => {
    if (!err && stat.isFile()) {
      // HTML dosyalarına geri dönüş çubuğunu enjekte et; diğer dosyaları düz servis et
      if (path.extname(filePath).toLowerCase() === ".html") {
        return injectBar(res, 200, filePath);
      }
      const type = MIME[path.extname(filePath).toLowerCase()] || "application/octet-stream";
      res.writeHead(200, { "Content-Type": type });
      fs.createReadStream(filePath).pipe(res);
    } else if (!err && stat.isDirectory()) {
      // dizin ise index.html'e düş
      const indexPath = path.join(filePath, "index.html");
      if (fs.existsSync(indexPath)) {
        injectBar(res, 200, indexPath);
      } else {
        send(res, 404, "404");
      }
    } else {
      // SPA fallback: assets olmayan yollar index.html'e
      const indexPath = path.join(distRoot, "index.html");
      if (fs.existsSync(indexPath) && !rel.startsWith("/assets/")) {
        injectBar(res, 200, indexPath);
      } else {
        send(res, 404, "404");
      }
    }
  });
}

/* HTML response gövdesinde absolut yolları plugin prefix'iyle yeniden yazar.
   Backend'den gelen statik frontend'i hub altındayken çalışır yapmak için. */
function proxyHTML(req, res, plugin) {
  const prefix = `/apps/${plugin.id}`;
  const backendReq = http.request(
    {
      host: "127.0.0.1",
      port: plugin.backend.port,
      path: req.url,
      method: req.method,
      headers: { ...req.headers, host: `127.0.0.1:${plugin.backend.port}` },
    },
    (backendRes) => {
      const ctype = (backendRes.headers["content-type"] || "").toLowerCase();
      const chunks = [];

      if (ctype.includes("text/html")) {
        backendRes.on("data", (c) => chunks.push(c));
        backendRes.on("end", () => {
          let html = Buffer.concat(chunks)
            .toString("utf8")
            // fetch('/api/...'), fetch(`/api/...`) etc. → prefix'li
            .replace(/(['"`])\/api\//g, `$1${prefix}/api/`)
            // href="/..." / src="/..." kalıntıları
            .replace(/(href|src)=("|')\/(?!\/)/g, `$1=$2${prefix}/`);
          html = withReturnLink(html);
          res.writeHead(backendRes.statusCode, {
            ...backendRes.headers,
            "content-length": Buffer.byteLength(html),
          });
          res.end(html);
        });
      } else {
        // HTML değilse (JSON, statik dosya) olduğu gibi geç
        res.writeHead(backendRes.statusCode, backendRes.headers);
        backendRes.pipe(res);
      }
    }
  );
  backendReq.on("error", (e) => {
    console.error("[proxyHTML]", e.message);
    send(res, 502, JSON.stringify({ error: "backend unavailable" }));
  });
  req.pipe(backendReq);
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
  const pathname = url.pathname;

  /* ---- Hub API ---- */
  if (pathname === "/" || pathname === "/index.html") {
    res.writeHead(200, { "Content-Type": MIME[".html"] });
    return fs.createReadStream(path.resolve(__dirname, "../public/index.html")).pipe(res);
  }

  /* ---- Ortak tasarım sistemi: public/assets ---- */
  if (pathname.startsWith("/assets/")) {
    const root = path.resolve(__dirname, "../public/assets");
    const filePath = path.join(root, decodeURIComponent(pathname.slice("/assets/".length)));
    if (!filePath.startsWith(root + path.sep)) return send(res, 403, JSON.stringify({ error: "forbidden" }));
    return fs.stat(filePath, (err, stat) => {
      if (err || !stat.isFile()) return send(res, 404, "404", "text/plain");
      res.writeHead(200, {
        "Content-Type": MIME[path.extname(filePath).toLowerCase()] || "application/octet-stream",
        "Cache-Control": "public, max-age=300",
      });
      fs.createReadStream(filePath).pipe(res);
    });
  }

  if (pathname === "/api/plugins" && req.method === "GET") {
    const list = await Promise.all(registry.list().map((p) => pluginStatus(p.id)));
    return send(res, 200, JSON.stringify(list));
  }

  if (pathname === "/api/health" && req.method === "GET") {
    return send(res, 200, JSON.stringify({ ok: true, uptime: process.uptime() }));
  }

  /* ---- Plugin backend start (opsiyonel; ilk istekte de otomatik başlar) ---- */
  const startMatch = pathname.match(/^\/api\/plugins\/([^/]+)\/start$/);
  if (startMatch && req.method === "POST") {
    const id = startMatch[1];
    if (!registry.get(id)) return send(res, 404, JSON.stringify({ error: "unknown plugin" }));
    try {
      await supervisor.start(id);
      return send(res, 200, JSON.stringify({ ok: true, status: supervisor.status(id) }));
    } catch (e) {
      return send(res, 500, JSON.stringify({ error: e.message }));
    }
  }

  /* ---- Plugin backend log ---- */
  const logMatch = pathname.match(/^\/api\/plugins\/([^/]+)\/logs$/);
  if (logMatch && req.method === "GET") {
    return send(res, 200, JSON.stringify(supervisor.logs(logMatch[1])));
  }

  /* ---- Plugin durum geçmişi (timeline) ---- */
  const evMatch = pathname.match(/^\/api\/plugins\/([^/]+)\/events$/);
  if (evMatch && req.method === "GET") {
    const events = evMatch[1] === "all" ? supervisor.events : supervisor.eventsFor(evMatch[1]);
    return send(res, 200, JSON.stringify(events));
  }

  /* ---- Plugin frontend & backend proxy ---- */
  // appMatch'i req.url üzerinden al — query string'i korumak için
  const appMatch = pathname.match(/^\/apps\/([^/]+)(\/.*)?$/);
  if (appMatch) {
    const id = appMatch[1];
    const plugin = registry.get(id);
    if (!plugin) return send(res, 404, "unknown plugin");

    const subPath = appMatch[2] || "/";
    // Plugin'in backend'e giden alt yolları: /api, /ws ve (varsa) plugin'in
    // beyan ettiği ek ön ekler (ör. mock-api için mock endpoint yolu "/m")
    const backendRoutes = ["/api", "/ws", ...(plugin.backendRoutes || plugin.backend && plugin.backend.routes || [])];
    const isBackendRoute = plugin.backend && plugin.backend.enabled && backendRoutes.some((r) => subPath.startsWith(r));

    if (isBackendRoute) {
      // backend rotası (/api, /ws): child process lazy start, sonra düz proxy
      try {
        await supervisor.start(id);
      } catch (e) {
        return send(res, 502, JSON.stringify({ error: `backend start failed: ${e.message}` }));
      }
      // query string dahil tam alt yolu backend'e aktar
      req.url = (appMatch[2] || "/") + url.search;
      return proxy.web(req, res, { target: `http://127.0.0.1:${plugin.backend.port}` });
    }

    // /apps/<id> (sonda "/" yok): göreli yollar (./assets) bir üst klasöre çözülür, önce düzelt
    if (plugin.dist && !appMatch[2]) {
      res.writeHead(302, { Location: `${encodeURIComponent(id)}/${url.search}` });
      return res.end();
    }
    if (plugin.dist) return serveStatic(req, res, plugin, pathname);

    if (plugin.pathRewrite && plugin.backend && plugin.backend.enabled) {
      // Frontend dosyası backend'den gelen plugin'ler (dist yok):
      // HTML gövdesinde absolut yollar (/api/...) → (/apps/:id/api/...)
      try {
        await supervisor.start(id);
      } catch (e) {
        return send(res, 502, JSON.stringify({ error: `backend start failed: ${e.message}` }));
      }
      req.url = (appMatch[2] || "/") + url.search;
      return proxyHTML(req, res, plugin);
    }
    return send(res, 404, "plugin has no frontend");
  }

  send(res, 404, "not found");
});

/* ---- WebSocket upgrade /apps/:id/ws → plugin backend ---- */
server.on("upgrade", (req, socket, head) => {
  // url.match'i req.url üzerinden yapıp query'yi koru: /apps/:id/...?query
  const urlMatch = req.url.match(/^\/apps\/([^/]+)(\/[^?]*)?(\?.*)?$/);
  if (!urlMatch) {
    socket.destroy();
    return;
  }
  const [, id, pathPart = "/", query = ""] = urlMatch;
  const plugin = registry.get(id);
  if (!plugin || !plugin.backend || !plugin.backend.enabled) {
    socket.destroy();
    return;
  }
  supervisor
    .start(id)
    .then(() => {
      req.url = pathPart + query; // örn: "/ws?room=abc" + search
      proxy.ws(req, socket, head, { target: `http://127.0.0.1:${plugin.backend.port}` });
    })
    .catch(() => socket.destroy());
});

process.on("SIGTERM", () => {
  console.log("[hub] SIGTERM, backend'ler kapatılıyor");
  supervisor.stopAll();
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 3000);
});

server.listen(PORT, () => {
  console.log(`POC Hub → http://localhost:${PORT}`);
  console.log(`Plugins: ${Object.keys(registry.all()).join(", ")}`);
});
