/* Retro Board sunucusu - statik dosyalar + odalar (in-memory) + WebSocket senkron.
   DB yok: odalar sunucu belleğinde Map olarak tutulur, sunucu restart'ında sıfırlanır. */

const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const https = require("https");
const { WebSocketServer } = require("ws");

const PORT = process.env.PORT || 3000;
// Vue + Vite build çıktısını servis eder (`npm run build` ile oluşur)
const PUBLIC_DIR = path.join(__dirname, "dist");

/* ---------- GIF servisi (Giphy) ---------- */
// Giphy "public beta" api key - hızlı POC için yeterli; production'da kendi
// anahtarınla değiştir. Sunucu üzerinden proxy'lenir: key tarayıcıya sızmaz.
// VPN/intranet dağıtımı için: GIFS_ENABLED=false ile özellik tamamen kapanır.
const GIFS_ENABLED = process.env.GIFS_ENABLED !== "false";
const GIPHY_KEY = process.env.GIPHY_API_KEY || "GlVGYHkr3WSBnllca54iNt0yFbjz7L65";
const GIF_CACHE_TTL = 5 * 60 * 1000; // 5 dk
const gifCache = new Map();

function fetchGifs(url) {
  return new Promise((resolve, reject) => {
    https
      .get(url, { headers: { "User-Agent": "retro-board-poc" } }, (apiRes) => {
        let body = "";
        apiRes.on("data", (c) => (body += c));
        apiRes.on("end", () => {
          try {
            const parsed = JSON.parse(body);
            if (parsed.meta && parsed.meta.status !== 200) {
              return reject(new Error("Giphy error: " + parsed.meta.msg));
            }
            const gifs = (parsed.data || []).map((g) => ({
              id: g.id,
              preview: g.images?.fixed_width_small?.url || g.images?.preview_gif?.url,
              full: g.images?.downsized_medium?.url || g.images?.fixed_width?.url,
              width: g.images?.downsized_medium?.width || 200,
              height: g.images?.downsized_medium?.height || 200,
              title: g.title || "",
            }));
            resolve(gifs);
          } catch (e) {
            reject(e);
          }
        });
      })
      .on("error", reject);
  });
}

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
};

/* ---------- Şablonlar ---------- *
   Custom şablon POST /api/rooms ile: { columns: ["Adım 1", "Adım 2", ...] } şeklinde
   kullanıcı tarafından da tanımlanabilir. 2-5 kolon arasında, isimler 40 karakterle sınırlı. */
const CUSTOM_COLORS = ["#2e8b57", "#d9534f", "#16324f", "#7c3aed", "#b45309"];

const TEMPLATES = {
  classic: {
    id: "classic",
    name: "Klasik Retro",
    description: "Kısa format: iyi / kötü / aksiyon",
    columns: [
      { key: "wentwell", label: "İyi Gidenler", accent: "#2e8b57" },
      { key: "toimprove", label: "Geliştirilecekler", accent: "#d9534f" },
      { key: "action", label: "Action Items", accent: "#16324f" },
    ],
  },
  mad: {
    id: "mad",
    name: "Mad / Sad / Glad",
    description: "Duygu odaklı hızlı retro",
    columns: [
      { key: "glad", label: "Glad", accent: "#2e8b57" },
      { key: "mad", label: "Mad", accent: "#d9534f" },
      { key: "action", label: "Action Items", accent: "#16324f" },
    ],
  },
  sailed: {
    id: "sailed",
    name: "Speed Car / Anchor",
    description: "Hız ve frenleri tart",
    columns: [
      { key: "speed", label: "Speed Car (Hız verenler)", accent: "#2e8b57" },
      { key: "anchor", label: "Anchor (Yavaşlatanlar)", accent: "#d9534f" },
      { key: "action", label: "Action Items", accent: "#16324f" },
    ],
  },
  startstop: {
    id: "startstop",
    name: "Start / Stop / Continue",
    description: "Davranış odaklı klasik",
    columns: [
      { key: "start", label: "Start", accent: "#2e8b57" },
      { key: "stop", label: "Stop", accent: "#d9534f" },
      { key: "continue", label: "Continue", accent: "#16324f" },
    ],
  },
};

/* ---------- Odalar ---------- */
/** rooms: Map<roomId, { templateId, title, columns, items, participants, clients, ownerKey, authors }>

   Yetki (hesap yok, Supabase'teki retro_* fonksiyonlarıyla aynı kurallar):
     ownerKey  odayı açana POST /api/rooms yanıtında bir kez verilir. Başlık, açıklama, temizle ve
               herhangi bir kartı düzenleme/silme bunu ister.
     authors   kart id -> yazarın belirteci (tarayıcının odaya özel anonim belirteci). Kişi kendi
               kartını düzenler, siler, GIF'ini kaldırır.
   İkisi de hiçbir yanıtta ve yayında yer almaz. İstemci bağlanınca { type: "auth", key, author }
   gönderir; sunucu bunu bağlantıya bağlar ve kişiye özel bir "sync" döner. */
const rooms = new Map();

function getRoom(id) {
  return rooms.get(id);
}

function createRoom(templateId, customColumns) {
  // Custom şablon: kullanıcı kendi kolon isimlerini yazdıysa
  if (!templateId || templateId === "custom") {
    const labels = (Array.isArray(customColumns) ? customColumns : [])
      .map(String)
      .map((s) => s.trim().slice(0, 40))
      .filter(Boolean)
      .slice(0, 5);
    if (labels.length >= 2 && labels.length <= 5) {
      const id = crypto.randomBytes(4).toString("hex");
      const room = {
        templateId: "custom",
        title: "Özel Retro",
        columns: labels.map((label, i) => ({
          key: "c" + i,
          label,
          accent: CUSTOM_COLORS[i % CUSTOM_COLORS.length],
        })),
        items: [],
        description: "",
        ownerKey: newKey(),
        authors: new Map(),
        tea: new Map(),
        votes: new Map(),
        participants: new Map(),
        clients: new Set(),
      };
      rooms.set(id, room);
      return { id, room };
    }
    templateId = "classic"; // geçersizse varsayılana düş
  }

  const template = TEMPLATES[templateId] || TEMPLATES.classic;
  const id = crypto.randomBytes(4).toString("hex");
  const room = {
    templateId: template.id,
    title: template.name,
    columns: template.columns,
    items: [],
    description: "", // başlığın altındaki kısa açıklama (ör. Sprint Caps'i kazananı)
    ownerKey: newKey(), // retro yöneticisinin anahtarı
    authors: new Map(), // kart id -> yazarın belirteci
    votes: new Map(), // kart id -> (belirteç -> 1 | -1); kartta yalnızca likes/dislikes sayıları durur
    tea: new Map(), // "Bu sprint çayın nasıldı?": anonim oy belirteci -> çay. Dışarıya yalnızca sayılar çıkar.
    participants: new Map(), // ws -> {name, color}
    clients: new Set(),
  };
  rooms.set(id, room);
  return { id, room };
}

function newKey() {
  return crypto.randomBytes(24).toString("hex");
}

/* Anahtar karşılaştırması: uzunluk farkı ve zamanlama sızdırmasın */
function sameKey(a, b) {
  if (typeof a !== "string" || typeof b !== "string") return false;
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

/* who verilirse (bağlantının kimliği) kişiye özel alanlar eklenir: isOwner ve kartlarda mine */
function roomState(room, who) {
  const state = {
    templateId: room.templateId,
    title: room.title,
    description: room.description,
    tea: teaCounts(room),
    columns: room.columns,
    items: room.items,
    participants: [...room.participants.values()],
    hasOwner: true,
  };
  if (who) {
    state.isOwner = !!who.isOwner;
    state.items = room.items.map((i) => ({ ...i, mine: !!who.author && room.authors.get(i.id) === who.author }));
  }
  return state;
}

/* ---------- Bu sprint çayın nasıldı? ----------
   Anonim: her tarayıcı odaya özel rastgele bir belirteç üretir, oy onunla tutulur (fikrini
   değiştirebilsin, iki kez sayılmasın). Ad tutulmaz, yayına ve odanın durumuna yalnızca
   çay başına sayılar girer. Anahtarlar src/tea.js ile aynıdır. */
const TEAS = ["tavsan", "demsiz", "soguk", "kaynamis"];
const VOTER = /^[A-Za-z0-9-]{8,64}$/;

function teaCounts(room) {
  const counts = Object.fromEntries(TEAS.map((t) => [t, 0]));
  for (const tea of room.tea.values()) counts[tea] += 1;
  return counts;
}

function broadcast(roomId, sender, message, includeSender = false) {
  const room = getRoom(roomId);
  if (!room) return;
  const payload = JSON.stringify(message);
  for (const client of room.clients) {
    if (client === sender && !includeSender) continue;
    if (client.readyState === client.OPEN) client.send(payload);
  }
}

/* ---------- HTTP ---------- */
const server = http.createServer((req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);

  if (req.method === "POST" && url.pathname === "/api/rooms") {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      let templateId = "classic";
      let customColumns = null;
      try {
        const parsed = JSON.parse(body);
        if (parsed && TEMPLATES[parsed.templateId]) templateId = parsed.templateId;
        // Custom şablon: { templateId: "custom", columns: [...] } — korunur
        if (parsed && parsed.templateId === "custom" && Array.isArray(parsed.columns)) {
          templateId = "custom";
          customColumns = parsed.columns;
        }
      } catch {}
      const { id, room } = createRoom(templateId, customColumns);
      res.writeHead(201, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ id, ownerKey: room.ownerKey }));
    });
    return;
  }

  if (req.method === "GET" && url.pathname.startsWith("/api/rooms/")) {
    const id = url.pathname.split("/")[3];
    const room = getRoom(id);
    if (!room) {
      res.writeHead(404, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "Oda bulunamadı" }));
      return;
    }
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ id, ...roomState(room) }));
    return;
  }

  // Şablon listesi
  if (req.method === "GET" && url.pathname === "/api/templates") {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(
      JSON.stringify([
        ...Object.values(TEMPLATES).map(({ id, name, description, columns }) => ({
          id, name, description, columns,
        })),
        // Özel: kullanıcı kolon isimlerini kendisi yazar
        {
          id: "custom",
          name: "Kendi formatımı yazacağım",
          description: "Kolon adımlarını kendin belirle (2-5 kolon)",
          columns: null,
          custom: true,
        },
      ])
    );
    return;
  }

  // GIF arama proxy'si: Giphy public beta key kullanır, istemciye sadece
  // küçültülmüş alanlar döner (api key tarayıcıya sızmaz). Basit cache içerir.
  // GIFS_ENABLED=false (env) ile tamamen devre dışı bırakılabilir - VPN/intranet
  // arkasında dış çıkış olmadığında buton gizlenir, API 503 döner.
  if (req.method === "GET" && url.pathname === "/api/gifs") {
    if (!GIFS_ENABLED) {
      res.writeHead(503, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "GIF servisi bu ortamda devre dışı", disabled: true }));
      return;
    }

    const q = (url.searchParams.get("q") || "").trim();
    const cacheKey = q || "__trending__";
    const cached = gifCache.get(cacheKey);
    if (cached && Date.now() - cached.at < GIF_CACHE_TTL) {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify(cached.data));
      return;
    }

    const baseUrl = q
      ? `https://api.giphy.com/v1/gifs/search?api_key=${GIPHY_KEY}&q=${encodeURIComponent(q)}&limit=24&rating=pg`
      : `https://api.giphy.com/v1/gifs/trending?api_key=${GIPHY_KEY}&limit=24&rating=pg`;

    fetchGifs(baseUrl)
      .then((data) => {
        gifCache.set(cacheKey, { at: Date.now(), data });
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify(data));
      })
      .catch(() => {
        res.writeHead(502, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "GIF servisine ulaşılamadı" }));
      });
    return;
  }

  // Özellik bayrakları - frontend'in UI'ı buna göre ayarlanır
  if (req.method === "GET" && url.pathname === "/api/features") {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ gifs: GIFS_ENABLED }));
    return;
  }

  // Statik dosyalar - bilinmeyen yollar index.html'e düşer (board linki paylaşımı için)
  let filePath = url.pathname === "/" ? "/index.html" : url.pathname;
  filePath = path.normalize(path.join(PUBLIC_DIR, filePath));
  if (!filePath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    res.end("Forbidden");
    return;
  }
  fs.readFile(filePath, (err, data) => {
    if (err) {
      fs.readFile(path.join(PUBLIC_DIR, "index.html"), (err2, data2) => {
        if (err2) {
          res.writeHead(500);
          res.end("Server error");
          return;
        }
        res.writeHead(200, { "Content-Type": MIME[".html"] });
        res.end(data2);
      });
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, { "Content-Type": MIME[ext] || "application/octet-stream" });
    res.end(data);
  });
});

/* ---------- WebSocket ---------- */
const wss = new WebSocketServer({ server });

function participantsPayload(room) {
  return {
    type: "participants",
    participants: [...room.participants.values()],
  };
}

wss.on("connection", (ws, req) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const roomId = url.searchParams.get("room");
  const room = roomId && getRoom(roomId);

  if (!room) {
    ws.close(4004, "Oda bulunamadı");
    return;
  }

  ws.roomId = roomId;
  room.clients.add(ws);

  let participant = null;
  // Bağlantının kimliği: "auth" mesajıyla dolar
  const who = { isOwner: false, author: null };
  const canEdit = (itemId) => who.isOwner || (!!who.author && room.authors.get(itemId) === who.author);
  const deny = (message) => {
    ws.send(JSON.stringify({ type: "denied", message }));
    // İyimser değişikliği geri alsın diye odanın gerçek hali
    ws.send(JSON.stringify({ type: "sync", ...roomState(room, who) }));
  };
  const DENIED = "Bu işlem yalnızca retro yöneticisine açık";
  const NOT_YOURS = "Yalnızca kendi kartını değiştirebilirsin (yönetici hepsini değiştirebilir)";

  ws.send(JSON.stringify({ type: "sync", ...roomState(room) }));

  ws.on("message", (data) => {
    let msg;
    try {
      msg = JSON.parse(data.toString());
    } catch {
      return;
    }

    switch (msg.type) {
      case "auth": {
        who.isOwner = sameKey(msg.key, room.ownerKey);
        who.author = typeof msg.author === "string" && VOTER.test(msg.author) ? msg.author : null;
        ws.send(JSON.stringify({ type: "sync", ...roomState(room, who) }));
        break;
      }

      // Katılım: isim bildirimi
      case "join": {
        const name = String(msg.name || "").trim().slice(0, 40) || "İsimsiz";
        participant = { id: crypto.randomUUID(), name, color: colorFor(name) };
        room.participants.set(ws, participant);
        ws.send(JSON.stringify({ type: "you", participant }));
        broadcast(roomId, ws, {
          type: "joined",
          participant,
          participants: [...room.participants.values()],
        });
        break;
      }

      case "add": {
        const item = {
          id: crypto.randomUUID(),
          col: msg.col,
          text: String(msg.text || "").slice(0, 500),
          done: false,
          likes: 0,
          dislikes: 0,
          author: participant ? participant.name : null,
          gif: msg.gif && typeof msg.gif === "object"
            ? { url: String(msg.gif.url).slice(0, 500), width: Number(msg.gif.width) || 200, height: Number(msg.gif.height) || 200 }
            : null,
        };
        if (!room.columns.some((c) => c.key === item.col)) return;
        if (!item.text.trim() && !item.gif) return; // en az biri dolu olmalı
        room.items.push(item);
        if (who.author) room.authors.set(item.id, who.author);
        broadcast(roomId, ws, { type: "add", item });
        ws.send(JSON.stringify({ type: "add", item: { ...item, mine: !!who.author } }));
        break;
      }

      case "update": {
        const item = room.items.find((i) => i.id === msg.id);
        if (!item) return;
        if (!canEdit(item.id)) return deny(NOT_YOURS);
        if (typeof msg.text === "string") item.text = msg.text.slice(0, 500);
        if (typeof msg.done === "boolean") item.done = msg.done;
        broadcast(roomId, ws, {
          type: "update",
          id: item.id,
          text: item.text,
          done: item.done,
          col: item.col,
        }, true);
        break;
      }

      case "removeGif": {
        const item = room.items.find((i) => i.id === msg.id);
        if (!item) return;
        if (!canEdit(item.id)) return deny(NOT_YOURS);
        item.gif = null;
        broadcast(roomId, ws, { type: "gifRemoved", id: item.id }, true);
        break;
      }

      case "delete": {
        if (!room.items.some((i) => i.id === msg.id)) return;
        if (!canEdit(msg.id)) return deny(NOT_YOURS);
        room.items = room.items.filter((i) => i.id !== msg.id);
        room.votes.delete(msg.id);
        room.authors.delete(msg.id);
        broadcast(roomId, ws, { type: "delete", id: msg.id }, true);
        break;
      }

      case "title": {
        if (!who.isOwner) return deny(DENIED);
        room.title = String(msg.title || "Retro").slice(0, 120);
        broadcast(roomId, ws, { type: "title", title: room.title }, true);
        break;
      }

      case "description": {
        if (!who.isOwner) return deny(DENIED);
        room.description = String(msg.description || "").trim().slice(0, 280);
        broadcast(roomId, ws, { type: "description", description: room.description }, true);
        break;
      }

      // Karta 👍 / 👎: kişi başı bir oy (1, -1 ya da 0 = geri al). Çay gibi belirteçle tutulur,
      // dışarıya yalnızca sayılar çıkar.
      case "react": {
        const item = room.items.find((i) => i.id === msg.id);
        if (!item || typeof msg.voter !== "string" || !VOTER.test(msg.voter)) return;
        if (![1, -1, 0].includes(msg.vote)) return;
        let votes = room.votes.get(item.id);
        if (!votes) room.votes.set(item.id, (votes = new Map()));
        if (msg.vote === 0) votes.delete(msg.voter);
        else if (votes.has(msg.voter) || votes.size < 200) votes.set(msg.voter, msg.vote);
        item.likes = [...votes.values()].filter((v) => v === 1).length;
        item.dislikes = [...votes.values()].filter((v) => v === -1).length;
        broadcast(roomId, ws, { type: "react", id: item.id, likes: item.likes, dislikes: item.dislikes }, true);
        break;
      }

      case "tea": {
        if (typeof msg.voter !== "string" || !VOTER.test(msg.voter)) return;
        if (msg.tea === null) room.tea.delete(msg.voter);
        else if (TEAS.includes(msg.tea)) room.tea.set(msg.voter, msg.tea);
        else return;
        broadcast(roomId, ws, { type: "tea", tea: teaCounts(room) }, true);
        break;
      }

      case "clear": {
        if (!who.isOwner) return deny(DENIED);
        room.items = [];
        room.votes.clear();
        room.authors.clear();
        broadcast(roomId, ws, { type: "clear" }, true);
        break;
      }
    }
  });

  ws.on("close", () => {
    room.clients.delete(ws);
    if (participant) {
      room.participants.delete(ws);
      broadcast(roomId, ws, {
        type: "left",
        participantId: participant.id,
        participants: [...room.participants.values()],
      });
    }
  });
});

/* İsimden basit renk üretimi (katılımcı rozetleri için) */
function colorFor(name) {
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  const hue = hash % 360;
  return `hsl(${hue}, 45%, 45%)`;
}

server.listen(PORT, () => {
  console.log(`Retro Board → http://localhost:${PORT}`);
});
