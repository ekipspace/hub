/* Nabız sunucusu (tam hub): yalnızca bir WebSocket rölesi.
   Oturumun hakemi sunum ekranını açan tarayıcıdır (src/host.js): oyun durumu orada tutulur.
   Sunucu oturum kodu başına iki grup bağlantı tutar ve mesajı içeriğine bakmadan aktarır:
     sunum (role=host)     → aynı koddaki bütün katılımcılara
     katılımcı (role=player) → aynı koddaki sunum ekran(lar)ına
   Statik kopyada aynı işi Supabase Realtime görür (src/transport.js). DB yok, durum yok. */

const http = require("http");
const { WebSocketServer } = require("ws");

const PORT = process.env.PORT || 4104;
const MAX_MESSAGE = 256 * 1024;
const CODE = /^[0-9]{6}$/;

/* code → { hosts: Set<ws>, players: Set<ws> } */
const rooms = new Map();

function room(code) {
  let r = rooms.get(code);
  if (!r) {
    r = { hosts: new Set(), players: new Set() };
    rooms.set(code, r);
  }
  return r;
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, "http://localhost");
  if (url.pathname === "/api/features") {
    res.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "no-store" });
    res.end(JSON.stringify({ static: false }));
    return;
  }
  if (url.pathname === "/api/health") {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ ok: true, rooms: rooms.size }));
    return;
  }
  res.writeHead(404, { "Content-Type": "application/json" });
  res.end(JSON.stringify({ error: "not found" }));
});

const wss = new WebSocketServer({ server, path: "/ws", maxPayload: MAX_MESSAGE });

wss.on("connection", (ws, req) => {
  const url = new URL(req.url, "http://localhost");
  const code = url.searchParams.get("code") || "";
  const role = url.searchParams.get("role") === "host" ? "host" : "player";
  if (!CODE.test(code)) {
    ws.close(1008, "invalid code");
    return;
  }
  const r = room(code);
  const own = role === "host" ? r.hosts : r.players;
  const targets = role === "host" ? r.players : r.hosts;
  own.add(ws);

  ws.isAlive = true;
  ws.on("pong", () => (ws.isAlive = true));

  ws.on("message", (data, isBinary) => {
    if (isBinary) return;
    const text = data.toString();
    for (const t of targets) {
      if (t.readyState === 1) t.send(text);
    }
  });

  ws.on("close", () => {
    own.delete(ws);
    if (!r.hosts.size && !r.players.size) rooms.delete(code);
  });
});

/* Kopmuş bağlantıları temizle (proxy'ler boşta bağlantıyı sessizce düşürebilir) */
setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.isAlive) {
      ws.terminate();
      continue;
    }
    ws.isAlive = false;
    ws.ping();
  }
}, 25000).unref();

server.listen(PORT, () => {
  console.log(`Nabız → http://localhost:${PORT}`);
});
