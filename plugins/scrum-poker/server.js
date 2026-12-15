/* Scrum Poker sunucusu: statik dosyalar + odalar (bellekte) + WebSocket senkron.
   DB yok: odalar sunucu belleğinde tutulur, sunucu yeniden başlayınca sıfırlanır.
   GitHub Pages kopyasında aynı işi Supabase görür (supabase/migrations/*_scrum_poker.sql);
   iki taraf aynı mesaj biçimini kullanır, arayüz (src/store.js) hangisiyle konuştuğunu bilmez.

   Erişim: hesap yok. Oda kimliğini bilen odaya girer ve oy verir. Odayı açan kişiye bir
   "yönetici anahtarı" verilir; task eklemek, oylamayı başlatmak, kartları açmak ve sonucu
   kaydetmek bu anahtarı ister. */

const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { WebSocketServer } = require("ws");

const PORT = process.env.PORT || 4105;
const PUBLIC_DIR = path.join(__dirname, "dist");

const LIMITS = {
  title: 120,
  taskTitle: 200,
  description: 2000,
  link: 500,
  tasks: 200,
  batch: 50,
  name: 40,
  estimate: 10,
  card: 6,
};

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".svg": "image/svg+xml",
};

const clean = (v, max) => String(v == null ? "" : v).trim().slice(0, max);
const cleanLink = (v) => {
  const s = clean(v, LIMITS.link);
  return /^https?:\/\/\S+$/i.test(s) ? s : "";
};

/* Ölçek: { id, name, cards: [..] }. Kartlar istemcide tanımlıdır (src/scales.js); burada
   yalnızca biçim denetlenir: 2-20 kart, her biri 1-6 karakter, tekrarsız. */
function cleanScale(scale) {
  if (!scale || !Array.isArray(scale.cards)) return null;
  const cards = scale.cards.map((c) => clean(c, LIMITS.card)).filter(Boolean);
  if (cards.length < 2 || cards.length > 20 || new Set(cards).size !== cards.length) return null;
  return {
    id: clean(scale.id, 24) || "custom",
    name: clean(scale.name, 40) || "Özel",
    cards,
  };
}

/* ---------- Odalar ---------- */
/** rooms: Map<id, { id, title, scale, ownerKey, currentTaskId, tasks: [], clients: Set, participants: Map<ws, p> }>
    task:  { id, title, description, link, status: pending|voting|revealed|done, estimate, votes: Map<voter, {name, value}> } */
const rooms = new Map();

function createRoom(title, scale) {
  const id = crypto.randomBytes(5).toString("hex");
  const ownerKey = crypto.randomBytes(18).toString("base64url");
  rooms.set(id, {
    id,
    title: clean(title, LIMITS.title) || "Planlama",
    scale,
    ownerKey,
    currentTaskId: null,
    tasks: [],
    clients: new Set(),
    participants: new Map(),
  });
  return { id, ownerKey };
}

/* Oylar açılmadıkça değerler gizlidir: kimin oy verdiği görünür, ne verdiği görünmez.
   forVoter verilirse o kişinin kendi oyu açık gelir (sayfa yenilenince seçtiği kart dursun). */
function taskJson(task, forVoter) {
  const open = task.status === "revealed" || task.status === "done";
  return {
    id: task.id,
    title: task.title,
    description: task.description,
    link: task.link,
    status: task.status,
    estimate: task.estimate,
    votes: [...task.votes.entries()].map(([voter, v]) => ({
      voter,
      name: v.name,
      value: open || voter === forVoter ? v.value : null,
    })),
  };
}

/* İstemci gizli belirtecini gönderir; odada görünen kimlik onun SHA-256 özetinin ilk 32 hanesidir
   (src/sha256.js ve Supabase'teki poker_voter_id ile aynı). Kimliği bilen, belirteci bilemez. */
const SECRET = /^[A-Za-z0-9_-]{16,64}$/;
function voterIdFrom(secret) {
  if (typeof secret !== "string" || !SECRET.test(secret)) return null;
  return crypto.createHash("sha256").update(secret).digest("hex").slice(0, 32);
}

function roomState(room, forVoter) {
  return {
    id: room.id,
    title: room.title,
    scale: room.scale,
    currentTaskId: room.currentTaskId,
    tasks: room.tasks.map((t) => taskJson(t, forVoter)),
  };
}

function participants(room) {
  const seen = new Map();
  for (const p of room.participants.values()) if (!seen.has(p.id)) seen.set(p.id, p);
  return [...seen.values()];
}

function broadcast(room, message) {
  const payload = JSON.stringify(message);
  for (const client of room.clients) {
    if (client.readyState === client.OPEN) client.send(payload);
  }
}

class RoomError extends Error {}

/* Bir isteği odaya uygular, odaya yayınlanacak olayları döner. Supabase'teki poker_*
   fonksiyonları aynı kuralları uygular. */
function apply(room, msg, voter) {
  const owner = () => {
    if (typeof msg.key !== "string" || msg.key !== room.ownerKey) {
      throw new RoomError("Bu işlem için odanın yönetici linki gerekir");
    }
  };
  const findTask = (id) => {
    const t = room.tasks.find((x) => x.id === id);
    if (!t) throw new RoomError("Task bulunamadı");
    return t;
  };

  switch (msg.type) {
    case "title": {
      owner();
      room.title = clean(msg.title, LIMITS.title) || "Planlama";
      return [{ type: "title", title: room.title }];
    }

    case "addTasks": {
      owner();
      const list = (Array.isArray(msg.tasks) ? msg.tasks : []).slice(0, LIMITS.batch);
      const added = [];
      for (const raw of list) {
        const title = clean(raw && raw.title, LIMITS.taskTitle);
        if (!title) continue;
        if (room.tasks.length >= LIMITS.tasks) throw new RoomError(`Bir odada en çok ${LIMITS.tasks} task olabilir`);
        const task = {
          id: crypto.randomUUID(),
          title,
          description: clean(raw.description, LIMITS.description),
          link: cleanLink(raw.link),
          status: "pending",
          estimate: null,
          votes: new Map(),
        };
        room.tasks.push(task);
        added.push(taskJson(task));
      }
      if (!added.length) throw new RoomError("Task başlığı boş olamaz");
      return [{ type: "tasks", tasks: added }];
    }

    case "updateTask": {
      owner();
      const task = findTask(msg.id);
      const title = clean(msg.title, LIMITS.taskTitle);
      if (!title) throw new RoomError("Task başlığı boş olamaz");
      task.title = title;
      task.description = clean(msg.description, LIMITS.description);
      task.link = cleanLink(msg.link);
      return [{ type: "task", task: taskJson(task) }];
    }

    case "deleteTask": {
      owner();
      room.tasks = room.tasks.filter((t) => t.id !== msg.id);
      const events = [{ type: "taskDeleted", id: msg.id }];
      if (room.currentTaskId === msg.id) {
        room.currentTaskId = null;
        events.push({ type: "current", taskId: null });
      }
      return events;
    }

    case "start": {
      owner();
      const task = findTask(msg.id);
      room.currentTaskId = task.id;
      if (task.status === "pending") task.status = "voting";
      return [{ type: "task", task: taskJson(task) }, { type: "current", taskId: task.id }];
    }

    case "vote": {
      const task = findTask(msg.taskId);
      if (room.currentTaskId !== task.id || task.status !== "voting") {
        throw new RoomError("Bu task için oylama kapalı");
      }
      if (!voter) throw new RoomError("Oy vermek için odaya katıl");
      if (msg.value == null) {
        task.votes.delete(voter.id);
        return [{ type: "voted", taskId: task.id, voter: voter.id, name: voter.name, has: false }];
      }
      const value = clean(msg.value, LIMITS.card);
      if (!room.scale.cards.includes(value)) throw new RoomError("Bu kart destede yok");
      task.votes.set(voter.id, { name: voter.name, value });
      return [{ type: "voted", taskId: task.id, voter: voter.id, name: voter.name, has: true }];
    }

    case "reveal": {
      owner();
      const task = findTask(msg.id);
      if (task.status !== "voting") return [];
      task.status = "revealed";
      return [{ type: "task", task: taskJson(task) }];
    }

    case "revote": {
      owner();
      const task = findTask(msg.id);
      task.votes.clear();
      task.status = "voting";
      task.estimate = null;
      room.currentTaskId = task.id;
      return [{ type: "task", task: taskJson(task) }, { type: "current", taskId: task.id }];
    }

    case "finalize": {
      owner();
      const task = findTask(msg.id);
      const estimate = clean(msg.estimate, LIMITS.estimate);
      if (!estimate) throw new RoomError("Kaydedilecek bir tahmin seç");
      task.estimate = estimate;
      task.status = "done";
      return [{ type: "task", task: taskJson(task) }];
    }

    default:
      return [];
  }
}

/* ---------- HTTP ---------- */
function json(res, code, body) {
  res.writeHead(code, { "Content-Type": "application/json" });
  res.end(JSON.stringify(body));
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);

  if (req.method === "POST" && url.pathname === "/api/rooms") {
    let body = "";
    req.on("data", (c) => {
      body += c;
      if (body.length > 20000) req.destroy();
    });
    req.on("end", () => {
      let parsed = null;
      try {
        parsed = JSON.parse(body);
      } catch {}
      const scale = cleanScale(parsed && parsed.scale);
      if (!scale) return json(res, 400, { error: "Geçersiz kart destesi (2-20 kart, tekrarsız)" });
      json(res, 201, createRoom(parsed.title, scale));
    });
    return;
  }

  if (req.method === "GET" && url.pathname.startsWith("/api/rooms/")) {
    const room = rooms.get(url.pathname.split("/")[3]);
    if (!room) return json(res, 404, { error: "Oda bulunamadı" });
    return json(res, 200, roomState(room, voterIdFrom(url.searchParams.get("voter"))));
  }

  if (req.method === "GET" && url.pathname === "/api/features") {
    return json(res, 200, {});
  }

  // Statik dosyalar (plugin tek başına çalıştırılırsa); bilinmeyen yollar index.html'e düşer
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
          res.writeHead(404);
          res.end("Not found");
          return;
        }
        res.writeHead(200, { "Content-Type": MIME[".html"] });
        res.end(data2);
      });
      return;
    }
    res.writeHead(200, { "Content-Type": MIME[path.extname(filePath).toLowerCase()] || "application/octet-stream" });
    res.end(data);
  });
});

/* ---------- WebSocket ---------- */
const wss = new WebSocketServer({ server });

wss.on("connection", (ws, req) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const room = rooms.get(url.searchParams.get("room") || "");
  if (!room) {
    ws.close(4004, "Oda bulunamadı");
    return;
  }
  room.clients.add(ws);
  let voter = null;

  ws.send(JSON.stringify({ type: "sync", room: roomState(room), participants: participants(room) }));

  ws.on("message", (data) => {
    let msg;
    try {
      msg = JSON.parse(data.toString());
    } catch {
      return;
    }
    if (!msg || typeof msg !== "object") return;

    if (msg.type === "join") {
      const id = voterIdFrom(msg.voter);
      if (!id) return;
      voter = { id, name: clean(msg.name, LIMITS.name) || "İsimsiz", spectator: !!msg.spectator };
      room.participants.set(ws, voter);
      // Katılan kendi oyunu görsün (sayfa yenilendiyse seçtiği kart geri gelir)
      ws.send(JSON.stringify({ type: "sync", room: roomState(room, voter.id), participants: participants(room) }));
      broadcast(room, { type: "participants", participants: participants(room) });
      return;
    }

    try {
      for (const event of apply(room, msg, voter)) broadcast(room, event);
    } catch (e) {
      if (!(e instanceof RoomError)) console.error("[scrum-poker]", e);
      ws.send(JSON.stringify({ type: "error", message: e instanceof RoomError ? e.message : "Sunucu hatası" }));
    }
  });

  ws.on("close", () => {
    room.clients.delete(ws);
    if (room.participants.delete(ws)) {
      broadcast(room, { type: "participants", participants: participants(room) });
    }
  });
});

// 3 gün kimsenin bağlı olmadığı odaları bellekten at
const lastSeen = new Map();
setInterval(() => {
  const now = Date.now();
  for (const [id, room] of rooms) {
    if (room.clients.size) lastSeen.set(id, now);
    else if (now - (lastSeen.get(id) || now) > 3 * 24 * 3600 * 1000) {
      rooms.delete(id);
      lastSeen.delete(id);
    } else if (!lastSeen.has(id)) lastSeen.set(id, now);
  }
}, 60 * 60 * 1000).unref();

server.listen(PORT, () => {
  console.log(`Scrum Poker → http://localhost:${PORT}`);
});
