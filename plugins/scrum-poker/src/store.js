import { reactive, computed } from "vue";
import { withBase, wsUrl, HOME_URL } from "./base";
import { showToast } from "./toast";
import { voterIdFrom } from "./sha256";

/* Oda durumu ve sunucuyla konuşma. İki taşıyıcı aynı mesaj biçimini kullanır:
     "hub"       plugin backend'i (server.js), WebSocket
     "supabase"  statik kopya (GitHub Pages), Postgres fonksiyonları + Realtime
   Ekran yalnızca bu store'u okur, hangi sunucuyla konuşulduğunu bilmez. */

const NAME_KEY = "scrum-poker-name";
// Gizli oy belirteci. Eski "scrum-poker-voter" kimliği herkese görünüyordu, bu yüzden yenisi ayrı tutulur.
const SECRET_KEY = "scrum-poker-secret";
const SPECTATOR_KEY = "scrum-poker-spectator";
const RECENT_KEY = "scrum-poker-recent";
const ownerKeyFor = (id) => `scrum-poker-owner:${id}`;

function read(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function write(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch {}
}
function makeId() {
  return crypto.randomUUID ? crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

/* Bu tarayıcının kalıcı, gizli oy belirteci: sayfa yenilense de aynı kişi sayılır. Sunucuya
   yalnızca bu gider; odada görünen kimlik onun özetidir (voterIdFrom), geri çevrilemez. Böylece
   oy listesindeki kimliği bilen biri başkasının gizli oyunu göremez, onun yerine oy veremez. */
function voterSecret() {
  let secret = read(SECRET_KEY);
  if (!secret || !/^[A-Za-z0-9_-]{16,64}$/.test(secret)) {
    secret = makeId();
    if (!/^[A-Za-z0-9_-]{16,64}$/.test(secret)) secret = `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}x0000000000000000`.slice(0, 40);
    write(SECRET_KEY, secret);
  }
  return secret;
}
const SECRET = voterSecret();

let transport = null; // Supabase istemcisi; reaktif değil
let ws = null;
let reconnectTimer = null;
let flushing = false;
let retryTimer = null;

const params = new URLSearchParams(location.search);

export const store = reactive({
  mode: "unknown", // hub | supabase | static | offline | unknown
  ready: false,
  roomId: params.get("room") || null,
  notFound: false,
  roomGone: false,
  connected: false,
  reconnecting: false,

  title: "",
  scale: { id: "", name: "", cards: [] },
  currentTaskId: null,
  tasks: [],
  participants: [],

  me: { id: voterIdFrom(SECRET), name: read(NAME_KEY) || "", spectator: read(SPECTATOR_KEY) === "1" },
  joined: false,
  myVotes: {}, // taskId -> kart (yalnızca kendi oyum)
  ownerKey: null,
  queue: [],
});

export const backend = computed(() => store.mode === "hub" || store.mode === "supabase");
export const isOwner = computed(() => !!store.ownerKey);
export const currentTask = computed(() => store.tasks.find((t) => t.id === store.currentTaskId) || null);

/* ---------- Başlatma ---------- */
export async function init() {
  await detectMode();
  try {
    if (!store.roomId || !backend.value) return;
    adoptOwnerKey();
    if (store.mode === "supabase") await loadSupabaseRoom();
    else await loadHubRoom();
  } finally {
    store.ready = true;
  }
}

/* Hub'da /api/features backend'e gider; statik kopyada aynı adres public/api/features
   dosyasıdır ve { static: true } döner. Statikte Supabase ayarı hub-config.json'dadır. */
async function detectMode() {
  try {
    const res = await fetch(withBase("/api/features"), { cache: "no-store" });
    if (!res.ok) throw new Error(String(res.status));
    const data = await res.json();
    if (!data || !data.static) {
      store.mode = "hub";
      return;
    }
    store.mode = "static";
    const cfgRes = await fetch(withBase("/../../assets/hub-config.json"), { cache: "no-store" });
    if (!cfgRes.ok) return;
    const cfg = (await cfgRes.json()).supabase;
    if (!cfg || !cfg.url || !cfg.key) return;
    const { createTransport } = await import("./supabase");
    transport = createTransport(cfg);
    store.mode = "supabase";
  } catch {
    if (store.mode === "unknown") store.mode = "offline";
  }
}

/* Yönetici linki: ?room=<id>#key=<anahtar>. Anahtar bu tarayıcıya kaydedilir ve adresten
   silinir (ekran paylaşırken görünmesin, katılımcı linki olarak yanlışlıkla gitmesin). */
function adoptOwnerKey() {
  const m = /(?:^|[#&])key=([A-Za-z0-9_-]+)/.exec(location.hash);
  if (m) {
    write(ownerKeyFor(store.roomId), m[1]);
    history.replaceState(null, "", location.pathname + location.search);
  }
  store.ownerKey = read(ownerKeyFor(store.roomId));
}

/* ---------- Gelen olaylar (WebSocket ve Realtime aynı biçimde) ---------- */
function upsertTask(task) {
  const i = store.tasks.findIndex((t) => t.id === task.id);
  if (i === -1) store.tasks.push(task);
  else store.tasks[i] = task;
  // Kendi oyum: sunucu gizli gönderdiyse yereldeki kalır; oy listesinde yoksam silinir
  const mine = task.votes.find((v) => v.voter === store.me.id);
  if (!mine) delete store.myVotes[task.id];
  else if (mine.value != null) store.myVotes[task.id] = mine.value;
}

function setRoom(room) {
  store.title = room.title;
  store.scale = room.scale;
  store.currentTaskId = room.currentTaskId;
  store.tasks = [];
  for (const t of room.tasks || []) upsertTask(t);
  rememberRoom();
}

export function applyMessage(m) {
  switch (m.type) {
    case "sync":
      setRoom(m.room);
      if (m.participants) store.participants = m.participants;
      break;
    case "participants":
      store.participants = m.participants;
      break;
    case "title":
      store.title = m.title;
      rememberRoom();
      break;
    case "tasks":
      for (const t of m.tasks) if (!store.tasks.some((x) => x.id === t.id)) upsertTask(t);
      break;
    case "task":
      upsertTask(m.task);
      break;
    case "taskDeleted":
      store.tasks = store.tasks.filter((t) => t.id !== m.id);
      delete store.myVotes[m.id];
      break;
    case "current":
      store.currentTaskId = m.taskId;
      break;
    case "voted": {
      const task = store.tasks.find((t) => t.id === m.taskId);
      if (!task) break;
      const others = task.votes.filter((v) => v.voter !== m.voter);
      if (m.has) {
        const prev = task.votes.find((v) => v.voter === m.voter);
        others.push({ voter: m.voter, name: m.name, value: prev ? prev.value : null });
      }
      task.votes = others;
      if (m.voter === store.me.id && !m.has) delete store.myVotes[m.taskId];
      break;
    }
    case "error":
      showToast(m.message || "İşlem yapılamadı");
      break;
  }
}

/* ---------- Hub (WebSocket) ---------- */
async function loadHubRoom() {
  try {
    const res = await fetch(withBase(`/api/rooms/${encodeURIComponent(store.roomId)}?voter=${encodeURIComponent(SECRET)}`));
    if (res.status === 404) {
      store.notFound = true;
      return;
    }
    if (res.ok) setRoom(await res.json());
  } catch {
    // geçici hata: WebSocket yeniden dener, "sync" durumu getirir
  }
  connectWs();
}

function connectWs() {
  let sock;
  try {
    sock = new WebSocket(wsUrl(`/ws?room=${encodeURIComponent(store.roomId)}`));
  } catch {
    scheduleReconnect();
    return;
  }
  ws = sock;
  sock.onopen = () => {
    store.connected = true;
    store.reconnecting = false;
    if (store.joined) sendJoin();
    while (store.queue.length && sock.readyState === WebSocket.OPEN) sock.send(JSON.stringify(store.queue.shift()));
  };
  sock.onmessage = (e) => {
    try {
      applyMessage(JSON.parse(e.data));
    } catch {}
  };
  sock.onclose = (e) => {
    if (ws !== sock) return;
    store.connected = false;
    if (e.code === 4004) return markRoomGone();
    scheduleReconnect();
  };
  sock.onerror = () => sock.close();
}

function scheduleReconnect() {
  store.reconnecting = true;
  if (reconnectTimer) return;
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    connectWs();
  }, 2000);
}

function sendJoin() {
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify({ type: "join", voter: SECRET, name: store.me.name, spectator: store.me.spectator }));
  }
}

/* ---------- Supabase ---------- */
async function loadSupabaseRoom() {
  try {
    const room = await transport.getRoom(store.roomId, SECRET);
    if (!room) {
      store.notFound = true;
      return;
    }
    setRoom(room);
  } catch {
    store.mode = "offline";
    return;
  }
  transport.subscribe(store.roomId, {
    onMessage: applyMessage,
    onPresence: (list) => (store.participants = list),
    onStatus: (up) => {
      if (store.roomGone) return;
      store.connected = up;
      store.reconnecting = !up;
      if (up) resyncSupabase();
    },
  });
}

async function resyncSupabase() {
  if (store.joined) transport.track({ ...store.me });
  try {
    const room = await transport.getRoom(store.roomId, SECRET);
    if (!room) return markRoomGone();
    if (!store.queue.length) setRoom(room);
  } catch {}
  flushSupabase();
}

async function flushSupabase() {
  if (flushing) return;
  flushing = true;
  try {
    while (store.queue.length && !store.roomGone) {
      const msg = store.queue[0];
      try {
        await transport.apply(store.roomId, msg, { ...store.me, secret: SECRET });
        store.queue.shift();
        // Kanal kopuksa yayın gelmez: değişikliği veritabanından okuyarak göster
        if (!store.connected) scheduleResync();
      } catch (e) {
        if (e.gone) return markRoomGone();
        if (e.network) {
          if (!retryTimer) {
            retryTimer = setTimeout(() => {
              retryTimer = null;
              flushSupabase();
            }, 3000);
          }
          return;
        }
        store.queue.shift();
        showToast(e.message);
        // Reddedilen oy: seçili kart geri alınsın
        if (msg.type === "vote") resyncSupabase();
      }
    }
  } finally {
    flushing = false;
  }
}

let resyncTimer = null;
function scheduleResync() {
  clearTimeout(resyncTimer);
  resyncTimer = setTimeout(async () => {
    try {
      const room = await transport.getRoom(store.roomId, SECRET);
      if (room && !store.queue.length) setRoom(room);
    } catch {}
  }, 300);
}

function markRoomGone() {
  store.connected = false;
  store.reconnecting = false;
  store.queue = [];
  if (store.tasks.length || store.title) store.roomGone = true;
  else store.notFound = true;
}

/* ---------- Gönderme ---------- */
function send(msg) {
  if (store.roomGone) return;
  if (store.mode === "supabase") {
    store.queue.push(msg);
    flushSupabase();
    return;
  }
  if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg));
  else store.queue.push(msg);
}

function ownerSend(msg) {
  if (!store.ownerKey) {
    showToast("Bu işlem için odanın yönetici linki gerekir");
    return;
  }
  send({ ...msg, key: store.ownerKey });
}

/* ---------- Katılım ---------- */
export function join(name, spectator) {
  store.me.name = name;
  store.me.spectator = !!spectator;
  store.joined = true;
  write(NAME_KEY, name);
  write(SPECTATOR_KEY, spectator ? "1" : "0");
  if (store.mode === "supabase") {
    if (store.connected) transport.track({ ...store.me });
  } else {
    sendJoin();
  }
}

/* ---------- Aksiyonlar ---------- */
export function vote(value) {
  const task = currentTask.value;
  if (!task || task.status !== "voting" || store.me.spectator) return;
  const same = store.myVotes[task.id] === value;
  const next = same ? null : value;
  // İyimser güncelleme: kart hemen seçili görünsün, masadaki yerim dolsun
  if (next == null) delete store.myVotes[task.id];
  else store.myVotes[task.id] = next;
  applyMessage({ type: "voted", taskId: task.id, voter: store.me.id, name: store.me.name, has: next != null });
  send({ type: "vote", taskId: task.id, value: next });
}

export const setTitle = (title) => ownerSend({ type: "title", title });
export const addTasks = (tasks) => ownerSend({ type: "addTasks", tasks });
export const updateTask = (task) => ownerSend({ type: "updateTask", ...task });
export const deleteTask = (id) => ownerSend({ type: "deleteTask", id });
export const startTask = (id) => ownerSend({ type: "start", id });
export const reveal = (id) => ownerSend({ type: "reveal", id });
export const revote = (id) => ownerSend({ type: "revote", id });
export const finalize = (id, estimate) => ownerSend({ type: "finalize", id, estimate });

/* ---------- Oda açma ---------- */
export async function createRoom(title, scale) {
  let result;
  if (store.mode === "supabase") {
    try {
      result = await transport.createRoom(title, scale);
    } catch (e) {
      throw new Error(e.network ? "Sunucuya ulaşılamadı" : e.message);
    }
  } else {
    const res = await fetch(withBase("/api/rooms"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title, scale }),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) throw new Error((data && data.error) || `Sunucu ${res.status} yanıtı verdi`);
    result = data;
  }
  write(ownerKeyFor(result.id), result.ownerKey);
  addRecent({ id: result.id, title: title || "Planlama", owner: true });
  location.href = `${HOME_URL}?room=${encodeURIComponent(result.id)}`;
}

/* ---------- Linkler ---------- */
export function roomUrl(withKey) {
  const url = `${location.origin}${HOME_URL}?room=${encodeURIComponent(store.roomId)}`;
  return withKey && store.ownerKey ? `${url}#key=${store.ownerKey}` : url;
}

export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/* ---------- Son odalar (bu tarayıcıda) ---------- */
export function recentRooms() {
  try {
    const list = JSON.parse(read(RECENT_KEY) || "[]");
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

function addRecent(entry) {
  const list = recentRooms().filter((r) => r.id !== entry.id);
  const prev = recentRooms().find((r) => r.id === entry.id);
  list.unshift({ ...prev, ...entry, at: Date.now() });
  write(RECENT_KEY, JSON.stringify(list.slice(0, 8)));
}

function rememberRoom() {
  if (store.roomId && store.title) addRecent({ id: store.roomId, title: store.title, owner: !!store.ownerKey });
}
