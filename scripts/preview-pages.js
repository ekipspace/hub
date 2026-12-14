/* GitHub Pages çıktısını (dist/) yayındakiyle aynı biçimde, bir alt yolun altında sunar:
     http://localhost:4173/hub/
   Yolların göreli kaldığını yayınlamadan önce görmek için. Önce: npm run build:pages
   Kullanım: node scripts/preview-pages.js [--base /hub/] [--port 4173] */

const http = require("http");
const fs = require("fs");
const path = require("path");

const arg = (name, fallback) => {
  const i = process.argv.indexOf(name);
  return i > -1 ? process.argv[i + 1] : fallback;
};
const BASE = `/${arg("--base", "/hub/").replace(/^\/+|\/+$/g, "")}/`.replace("//", "/");
const PORT = Number(arg("--port", process.env.PORT || 4173));
const DIST = path.resolve(__dirname, "..", "dist");

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
};

if (!fs.existsSync(path.join(DIST, "index.html"))) {
  console.error("dist/ yok. Önce: npm run build:pages");
  process.exit(1);
}

http
  .createServer((req, res) => {
    const pathname = decodeURIComponent(new URL(req.url, "http://localhost").pathname);
    const notFound = () => {
      res.writeHead(404, { "Content-Type": MIME[".html"] });
      fs.createReadStream(path.join(DIST, "404.html")).pipe(res);
    };
    if (pathname === BASE.slice(0, -1)) {
      res.writeHead(301, { Location: BASE });
      return res.end();
    }
    if (!pathname.startsWith(BASE)) return notFound();

    let file = path.join(DIST, pathname.slice(BASE.length));
    if (!file.startsWith(DIST)) return notFound();
    fs.stat(file, (err, stat) => {
      if (!err && stat.isDirectory()) {
        // Pages gibi: dizin adresi sonda "/" olmadan gelirse yönlendir
        if (!pathname.endsWith("/")) {
          res.writeHead(301, { Location: pathname + "/" });
          return res.end();
        }
        file = path.join(file, "index.html");
      }
      fs.stat(file, (err2, stat2) => {
        if (err2 || !stat2.isFile()) return notFound();
        res.writeHead(200, { "Content-Type": MIME[path.extname(file).toLowerCase()] || "application/octet-stream" });
        fs.createReadStream(file).pipe(res);
      });
    });
  })
  .listen(PORT, () => console.log(`Pages önizleme → http://localhost:${PORT}${BASE}`));
