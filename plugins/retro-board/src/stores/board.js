import { defineStore } from "pinia";
import { withBase, wsUrl, HOME_URL } from "../base";
import { buildLocalBoard } from "../templates";
import { emptyTea, teaVoter, savedTea, saveTea, savedVotes, saveVotes, TEA_KEYS } from "../tea";
import { showToast } from "../toast";
import { withEmoji } from "../emoji";

const NAME_KEY = "retro-board-name";
const LOCAL_KEY = "retro-board-local-v1";
const ownerKeyFor = (id) => `retro-board-owner:${id}`;

/* Yalnızca retro yöneticisinin yapabildiği işlemler ve kartın yazarı ya da yöneticinin yapabildikleri.
   Asıl kontrol sunucudadır (server.js, retro_* fonksiyonları); burası düğmeleri gizler ve boşuna
   istek atılmasını önler. */
const DENIED = "Bu işlem yalnızca retro yöneticisine açık";
const NOT_YOURS = "Yalnızca kendi kartını değiştirebilirsin (yönetici hepsini değiştirebilir)";

/* Supabase'te bu yayınlar yıkıcıdır: içeriğine güvenmek yerine oda veritabanından yeniden okunur.
   Kanal herkese açık olduğu için biri sahte bir "clear" yayınlasa bile board boşalmaz. */
const VERIFY_EVENTS = new Set(["clear", "delete", "title", "description", "owner"]);

function makeId() {
  return crypto.randomUUID ? crypto.randomUUID() : String(Date.now() + Math.random());
}

/* localStorage kapalı olabilir (gizli pencere, kurum politikası): hata sayfayı düşürmesin */
function readStorage(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

/* İsimden renk: katılımcı rozetleri için (server.js'teki colorFor ile aynı) */
function colorFor(name) {
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  return `hsl(${hash % 360}, 45%, 45%)`;
}

/* Sunucudan ya da yerelden gelen çay sayıları: bilinmeyen anahtar atılır, eksik olan 0 olur. */
function normalizeTea(raw) {
  const out = emptyTea();
  if (raw && typeof raw === "object") {
    for (const k of TEA_KEYS) out[k] = Math.max(0, Number(raw[k]) || 0);
  }
  return out;
}

/* Supabase taşıyıcısı (src/supabase.js). Reaktif durumda tutulmaz: istemci nesnesi büyüktür. */
let transport = null;

function writeStorage(key, value) {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

/* Yönetici linki: ?room=<id>#key=<anahtar>. Anahtar bu tarayıcıya kaydedilir ve adresten silinir
   (ekran paylaşırken görünmesin, katılımcı linki olarak yanlışlıkla gitmesin). */
function adoptOwnerKey(roomId) {
  const m = /(?:^|[#&])key=([A-Za-z0-9_-]+)/.exec(location.hash);
  if (m) {
    writeStorage(ownerKeyFor(roomId), m[1]);
    history.replaceState(null, "", location.pathname + location.search);
  }
  return readStorage(ownerKeyFor(roomId));
}

export const useBoardStore = defineStore("board", {
  state: () => ({
    roomId: new URLSearchParams(location.search).get("room") || null,
    title: "Retro Board",
    description: "",
    /* "Bu sprint çayın nasıldı?": çay başına kaç kişi (anonim) ve bu tarayıcının seçimi */
    tea: emptyTea(),
    myTea: null,
    /* Bu tarayıcının kart oyları: kart id -> 1 (👍) | -1 (👎) */
    myVotes: {},
    /* Retro yöneticisi: odayı açan tarayıcının anahtarı. isOwner sunucunun onayıdır;
       hasOwner false ise oda bu özellikten önce açılmıştır ve yöneticiliği ilk alan olur. */
    ownerKey: null,
    isOwner: false,
    hasOwner: true,
    columns: [],
    items: [],
    participants: [],
    me: null,
    myName: "",
    ready: false,
    /* Sunucu durumu:
         "hub"       plugin backend'i var (tam hub)
         "supabase"  statik kopya, canlı odalar Supabase üzerinden (assets/hub-config.json)
         "static"    statik kopya, Supabase ayarlı değil: yalnızca tek cihaz
         "offline"   sunucu olmalıydı ama yanıt vermiyor
         "unknown"   henüz bakılmadı */
    mode: "unknown",
    connected: false,
    reconnecting: false,
    roomGone: false,
    notFound: false,
    gif: { open: false, colKey: null, list: [], loading: false, error: "", picked: null },
    features: { gifs: true },
    queue: [],
    ws: null,
  }),

  getters: {
    /* Canlı oda açılabilir mi (hangi sunucuyla olursa olsun) */
    backend: (s) => s.mode === "hub" || s.mode === "supabase",
    hasBoard: (s) => s.columns.length > 0,
    isActionCol: (s) => (colKey) => {
      const col = s.columns.find((c) => c.key === colKey);
      return !!col && /action/i.test(col.label);
    },
    itemsByCol: (s) => (colKey) => s.items.filter((i) => i.col === colKey),
    /* Board'u yönetebilir mi (başlık, açıklama, temizle). Tek cihaz board'unda herkes yöneticidir. */
    canAdmin: (s) => !s.roomId || s.isOwner,
    /* Kartı düzenleyip silebilir mi: kendi kartı ya da yönetici */
    canEdit: (s) => (item) => !s.roomId || s.isOwner || !!item.mine,
    pickedGifFor: (s) => (colKey) => (s.gif.picked && s.gif.picked.colKey === colKey ? s.gif.picked : null),
  },

  actions: {
    /* ---------- Başlatma ---------- */
    async init() {
      this.myVotes = savedVotes(this.roomId);
      if (this.roomId) {
        this.ownerKey = adoptOwnerKey(this.roomId);
        // Sunucu onaylayana kadar anahtarı olan yönetici sayılır (düğmeler hemen görünsün)
        this.isOwner = !!this.ownerKey;
      }
      await this.loadFeatures();
      try {
        if (!this.roomId) {
          this.loadLocal();
          return;
        }
        // Oda linki sunucu ister; sunucu yoksa arayüz bunu açıkça söyler (App.vue)
        if (!this.backend) return;
        await this.loadRoom();
      } finally {
        this.ready = true;
      }
    },

    /* Backend var mı? Hub'da /api/features backend'e gider ve { gifs } döner.
       Statik kopyada aynı adres public/api/features dosyasıdır ve { static: true } döner;
       böylece sunucusuz ortamda tek bir başarısız istek bile atılmaz. */
    async loadFeatures() {
      try {
        const res = await fetch(withBase("/api/features"), { cache: "no-store" });
        if (!res.ok) throw new Error(String(res.status));
        const data = await res.json();
        if (data && data.static) {
          this.mode = "static";
          this.features = { ...this.features, gifs: false };
          await this.loadSupabase();
          return;
        }
        this.mode = "hub";
        this.features = { ...this.features, ...data };
      } catch {
        this.mode = "offline";
        this.features = { ...this.features, gifs: false };
      }
    },

    /* Statik kopyada hub'ın ortak ayarına bakar (assets/hub-config.json, Pages derlemesi yazar).
       Supabase tanımlıysa canlı odalar onun üzerinden çalışır; değilse tek cihaz modu kalır. */
    async loadSupabase() {
      try {
        const res = await fetch(withBase("/../../assets/hub-config.json"), { cache: "no-store" });
        if (!res.ok) return;
        const cfg = (await res.json()).supabase;
        if (!cfg || !cfg.url || !cfg.key) return;
        const { createTransport } = await import("../supabase");
        transport = createTransport(cfg);
        this.mode = "supabase";
        // GIF araması Giphy anahtarı tanımlıysa açılır; yanıtı beklemek board'u geciktirmesin
        transport.gifsEnabled().then((on) => {
          this.features = { ...this.features, gifs: on };
        });
      } catch {
        // ayar okunamadı: tek cihaz modu
      }
    },

    loadLocal() {
      try {
        const raw = readStorage(LOCAL_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          this.title = parsed.title || this.title;
          this.description = typeof parsed.description === "string" ? parsed.description : "";
          this.tea = normalizeTea(parsed.tea);
          this.myTea = TEA_KEYS.includes(parsed.myTea) ? parsed.myTea : null;
          this.columns = Array.isArray(parsed.columns) ? parsed.columns : [];
          this.items = Array.isArray(parsed.items) ? parsed.items : [];
        }
      } catch {}
    },

    async loadRoom() {
      if (this.mode === "supabase") return this.loadSupabaseRoom();
      try {
        const res = await fetch(withBase(`/api/rooms/${encodeURIComponent(this.roomId)}`));
        if (res.status === 404) {
          this.notFound = true;
          return;
        }
        if (!res.ok) throw new Error(String(res.status));
        const data = await res.json();
        this.title = data.title || "Retro";
        this.description = data.description || "";
        this.tea = normalizeTea(data.tea);
        this.myTea = savedTea(this.roomId);
        this.columns = data.columns || [];
        this.items = data.items || [];
        this.participants = data.participants || [];
      } catch {
        // geçici hata: WebSocket yeniden dener, "sync" mesajı durumu getirir
      }
      this.connectWs();
    },

    /* Sunucudan gelen bir değişikliği board'a uygular. Hub'da WebSocket mesajı, Supabase'te
       Realtime yayını aynı biçimdedir; hepsi tekrarlanabilir (aynı mesaj iki kez gelebilir). */
    applyMessage(m) {
      switch (m.type) {
        case "sync":
          if (typeof m.isOwner === "boolean") this.isOwner = m.isOwner;
          if (typeof m.hasOwner === "boolean") this.hasOwner = m.hasOwner;
          this.title = m.title;
          this.description = m.description || "";
          this.tea = normalizeTea(m.tea);
          this.columns = m.columns;
          this.items = m.items;
          this.participants = m.participants;
          break;
        case "you":
          this.me = m.participant;
          // Sunucu "joined" mesajını katılana göndermez: kendimizi listeye ekle
          if (!this.participants.some((p) => p.id === m.participant.id)) {
            this.participants = [...this.participants, m.participant];
          }
          break;
        case "joined":
        case "left":
          this.participants = m.participants;
          break;
        case "add": {
          // Kendi kartımın yankısı (mine) yayından sonra da gelebilir: işareti kaybetme
          const it = this.items.find((i) => i.id === m.item.id);
          if (!it) this.items.push(m.item);
          else if (m.item.mine) it.mine = true;
          break;
        }
        case "owner":
          this.hasOwner = true;
          break;
        case "denied":
          showToast(m.message || DENIED);
          break;
        case "update": {
          const it = this.items.find((i) => i.id === m.id);
          if (it) {
            it.text = m.text;
            if (m.done !== undefined) it.done = m.done;
          }
          break;
        }
        case "react": {
          const it = this.items.find((i) => i.id === m.id);
          if (it) {
            it.likes = Number(m.likes) || 0;
            it.dislikes = Number(m.dislikes) || 0;
          }
          break;
        }
        case "gifRemoved": {
          const it = this.items.find((i) => i.id === m.id);
          if (it) it.gif = null;
          break;
        }
        case "delete":
          this.items = this.items.filter((i) => i.id !== m.id);
          break;
        case "title":
          this.title = m.title;
          break;
        case "description":
          this.description = m.description || "";
          break;
        case "tea":
          this.tea = normalizeTea(m.tea);
          break;
        case "clear":
          this.items = [];
          break;
      }
    },

    /* ---------- Supabase ---------- */
    /* İlk okuma odanın var olup olmadığını söyler; sonra kanala bağlanılır. Her (yeniden)
       bağlanışta oda baştan okunur, böylece kopukken kaçan değişiklikler de gelir. */
    async loadSupabaseRoom() {
      try {
        const room = await transport.getRoom(this.roomId, this.ownerKey, teaVoter());
        if (!room) {
          this.notFound = true;
          return;
        }
        this.setRoom(room);
      } catch {
        // Supabase'e ulaşılamadı (ör. kurum ağı engelliyor): arayüz bunu söyler ve tek cihaz modunu önerir
        this.mode = "offline";
        return;
      }
      transport.subscribe(this.roomId, {
        onMessage: (m) => (VERIFY_EVENTS.has(m.type) ? this.verifySoon() : this.applyMessage(m)),
        onPresence: (list) => {
          this.participants = list;
        },
        onStatus: (up) => {
          if (this.roomGone) return;
          this.connected = up;
          this.reconnecting = !up;
          if (up) this.resyncSupabase();
        },
      });
    },

    setRoom(room) {
      this.title = room.title || "Retro";
      this.description = room.description || "";
      this.tea = normalizeTea(room.tea);
      this.myTea = savedTea(this.roomId);
      this.columns = room.columns || [];
      this.items = room.items || [];
      this.hasOwner = room.hasOwner !== false;
      this.isOwner = !!room.isOwner;
    },

    /* Yıkıcı bir yayın geldi: odayı veritabanından oku (aynı anda gelenler tek okumada birleşir). */
    verifySoon() {
      clearTimeout(this._verify);
      this._verify = setTimeout(async () => {
        try {
          const room = await transport.getRoom(this.roomId, this.ownerKey, teaVoter());
          if (!room) return this.markRoomGone();
          if (!this.queue.length) this.setRoom(room);
        } catch {
          // geçici: bir sonraki yayında ya da yeniden bağlanışta düzelir
        }
      }, 250);
    },

    async resyncSupabase() {
      if (this.me) transport.track(this.me);
      try {
        const room = await transport.getRoom(this.roomId, this.ownerKey, teaVoter());
        if (!room) return this.markRoomGone();
        // Gönderilmeyi bekleyen yerel değişiklik varsa üstüne yazma; onlar gidince yayınla gelir
        if (!this.queue.length) this.setRoom(room);
      } catch {
        // geçici: bir sonraki bağlanışta yeniden denenir
      }
      this.flushSupabase();
    },

    /* Kuyruğu sırayla veritabanına yazar. Ağ hatasında durur ve sonra yeniden dener;
       geçersiz istek atılır; oda silinmişse board salt okunur kalır. */
    async flushSupabase() {
      if (this._flushing) return;
      this._flushing = true;
      try {
        while (this.queue.length && !this.roomGone) {
          const msg = this.queue[0];
          try {
            const echo = await transport.apply(this.roomId, msg, {
              name: this.myName,
              key: this.ownerKey,
              author: teaVoter(),
            });
            this.queue.shift();
            if (echo) this.applyMessage(echo);
          } catch (e) {
            if (e.gone) return this.markRoomGone();
            if (e.network) {
              if (!this._retry) {
                this._retry = setTimeout(() => {
                  this._retry = null;
                  this.flushSupabase();
                }, 3000);
              }
              return;
            }
            this.queue.shift();
            if (e.full) showToast("Bu oda kart sınırına ulaştı, yeni kart eklenemedi");
            if (e.denied) {
              // Sunucu reddetti: iyimser değişikliği geri almak için odayı yeniden oku
              showToast(["title", "description", "clear"].includes(msg.type) ? DENIED : NOT_YOURS);
              this.verifySoon();
            }
          }
        }
      } finally {
        this._flushing = false;
      }
    },

    /* Oda sunucuda yok. Board ekrandaysa içerik kalsın (PDF alınabilsin), değilse "bulunamadı". */
    markRoomGone() {
      this.connected = false;
      this.reconnecting = false;
      this.queue = [];
      if (this.columns.length) {
        this.roomGone = true;
        this.participants = [];
        this.me = null;
      } else {
        this.notFound = true;
      }
    },

    saveLocal() {
      if (!this.roomId) {
        writeStorage(
          LOCAL_KEY,
          JSON.stringify({
            title: this.title,
            description: this.description,
            tea: this.tea,
            myTea: this.myTea,
            columns: this.columns,
            items: this.items,
          }),
        );
      }
    },

    /* ---------- WebSocket ---------- */
    connectWs() {
      let ws;
      try {
        ws = new WebSocket(wsUrl(`/ws?room=${encodeURIComponent(this.roomId)}`));
      } catch {
        this.scheduleReconnect();
        return;
      }
      this.ws = ws;

      ws.onopen = () => {
        this.connected = true;
        this.reconnecting = false;
        // Kim olduğumuzu bildir: sunucu yönetici anahtarını ve kart yazarlığını buna göre tanır,
        // kişiye özel bir "sync" ile isOwner ve kendi kartlarımızı (mine) döner
        ws.send(JSON.stringify({ type: "auth", key: this.ownerKey || null, author: teaVoter() }));
        // Yeniden bağlanınca sunucu katılımcıyı unutmuştur: adı tekrar bildir
        if (this.myName) ws.send(JSON.stringify({ type: "join", name: this.myName }));
        this.flushQueue();
      };

      ws.onmessage = (e) => {
        let m;
        try {
          m = JSON.parse(e.data);
        } catch {
          return;
        }
        this.applyMessage(m);
      };

      ws.onclose = (e) => {
        if (this.ws !== ws) return;
        this.connected = false;
        if (e.code === 4004) {
          this.markRoomGone();
          return;
        }
        this.scheduleReconnect();
      };
      ws.onerror = () => ws.close();
    },

    scheduleReconnect() {
      this.reconnecting = true;
      if (!this._reconnect) {
        this._reconnect = setTimeout(() => {
          this._reconnect = null;
          this.connectWs();
        }, 2000);
      }
    },

    send(msg) {
      if (this.roomGone) return; // oda kapandı: gönderilecek yer yok
      if (this.mode === "supabase") {
        this.queue.push(msg);
        this.flushSupabase();
        return;
      }
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        this.ws.send(JSON.stringify(msg));
      } else {
        this.queue.push(msg);
      }
    },

    flushQueue() {
      while (this.queue.length && this.ws && this.ws.readyState === WebSocket.OPEN) {
        this.ws.send(JSON.stringify(this.queue.shift()));
      }
    },

    /* ---------- Katılım ---------- */
    joinAs(name) {
      this.me = null;
      this.myName = name;
      if (this.mode === "supabase") {
        // Sunucu yok: katılımcı kimliğini bu sekme üretir, Presence odaya duyurur
        this.me = { id: makeId(), name, color: colorFor(name) };
        if (this.connected) transport.track(this.me);
        return;
      }
      // Bağlantı henüz açık değilse ad, bağlantı açılınca bildirilir (ws.onopen)
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        this.ws.send(JSON.stringify({ type: "join", name }));
      }
    },

    getSavedName() {
      return readStorage(NAME_KEY) || "";
    },

    saveName(name) {
      writeStorage(NAME_KEY, name);
      this.joinAs(name);
    },

    /* ---------- Item aksiyonları ---------- */
    addItem(colKey, rawText, gif) {
      const text = withEmoji(rawText);
      if (!text && !gif) return;
      if (this.roomId) {
        this.send({ type: "add", col: colKey, text, gif });
      } else {
        this.items.push({ id: makeId(), col: colKey, text, done: false, likes: 0, dislikes: 0, author: "Ben", gif: gif || null });
        this.saveLocal();
      }
    },

    /* İzin yoksa kullanıcıya söyler ve false döner */
    allowedFor(item) {
      if (this.canEdit(item)) return true;
      showToast(NOT_YOURS);
      return false;
    },

    allowedAdmin() {
      if (this.canAdmin) return true;
      showToast(DENIED);
      return false;
    },

    updateItem(item, rawText) {
      const newText = withEmoji(rawText);
      if (!newText || newText === item.text) return;
      if (!this.allowedFor(item)) return;
      item.text = newText;
      if (this.roomId) this.send({ type: "update", id: item.id, text: newText, done: item.done });
      else this.saveLocal();
    },

    toggleDone(item) {
      if (!this.allowedFor(item)) return;
      item.done = !item.done;
      if (this.roomId) this.send({ type: "update", id: item.id, text: item.text, done: item.done });
      else this.saveLocal();
    },

    /* 👍 ya da 👎. Aynısına yeniden basmak oyu geri alır, ötekine basmak çevirir.
       Sayılar hemen burada güncellenir; sunucunun yayını gelince onunkiyle düzelir. */
    react(item, vote) {
      if (vote !== 1 && vote !== -1) return;
      const before = this.myVotes[item.id] || 0;
      const next = before === vote ? 0 : vote;
      const likes = (item.likes || 0) - (before === 1 ? 1 : 0) + (next === 1 ? 1 : 0);
      const dislikes = (item.dislikes || 0) - (before === -1 ? 1 : 0) + (next === -1 ? 1 : 0);
      item.likes = Math.max(0, likes);
      item.dislikes = Math.max(0, dislikes);
      const votes = { ...this.myVotes };
      if (next) votes[item.id] = next;
      else delete votes[item.id];
      this.myVotes = votes;
      saveVotes(this.roomId, votes);
      if (this.roomId) this.send({ type: "react", id: item.id, voter: teaVoter(), vote: next });
      else this.saveLocal();
    },

    removeGif(item) {
      if (!this.allowedFor(item)) return;
      item.gif = null;
      if (this.roomId) this.send({ type: "removeGif", id: item.id });
      else this.saveLocal();
    },

    deleteItem(item) {
      if (!this.allowedFor(item)) return;
      this.items = this.items.filter((i) => i.id !== item.id);
      if (this.roomId) this.send({ type: "delete", id: item.id });
      else this.saveLocal();
    },

    setTitle(t) {
      if (t === this.title) return;
      if (!this.allowedAdmin()) return;
      this.title = t;
      if (this.roomId) this.send({ type: "title", title: t });
      else this.saveLocal();
    },

    setDescription(d) {
      const text = String(d || "").trim().slice(0, 280);
      if (text === this.description) return;
      if (!this.allowedAdmin()) return;
      this.description = text;
      if (this.roomId) this.send({ type: "description", description: text });
      else this.saveLocal();
    },

    /* Çay seçimi anonimdir: sunucuya ad değil, bu tarayıcının rastgele belirteci gider.
       Aynı çaya yeniden basmak seçimi geri alır. Sayılar sunucudan gelene kadar burada güncellenir. */
    pickTea(key) {
      if (!TEA_KEYS.includes(key)) return;
      const next = this.myTea === key ? null : key;
      const counts = { ...this.tea };
      if (this.myTea) counts[this.myTea] = Math.max(0, counts[this.myTea] - 1);
      if (next) counts[next] += 1;
      this.tea = counts;
      this.myTea = next;
      if (this.roomId) {
        saveTea(this.roomId, next);
        this.send({ type: "tea", voter: teaVoter(), tea: next });
      } else {
        this.saveLocal();
      }
    },

    clearAll() {
      if (!this.allowedAdmin()) return;
      this.items = [];
      if (this.roomId) this.send({ type: "clear" });
      else this.saveLocal();
    },

    /* ---------- Board / oda ---------- */
    /* Sunucu varsa paylaşılan oda açar ve o odaya gider; yoksa board'u bu cihazda kurar.
       Sunucu hatasında exception fırlatır, çağıran (TemplateDialog) mesajı gösterir. */
    async createRoom(templateId, customColumns) {
      if (!this.backend) {
        this.createLocalBoard(templateId, customColumns);
        return "local";
      }
      if (this.mode === "supabase") {
        const board = buildLocalBoard(templateId, customColumns);
        let id;
        try {
          const created = await transport.createRoom(templateId, board.title, board.columns);
          id = created && created.id;
          if (created && created.ownerKey) writeStorage(ownerKeyFor(id), created.ownerKey);
        } catch (e) {
          if (!e.network) throw e;
          // Supabase'e ulaşılamıyor: bundan sonra tek cihaz modu önerilsin (TemplateDialog notu)
          this.mode = "offline";
          throw new TypeError("network");
        }
        location.href = `${HOME_URL}?room=${encodeURIComponent(id)}`;
        return "room";
      }
      const body = { templateId };
      if (templateId === "custom" && Array.isArray(customColumns)) body.columns = customColumns;
      const res = await fetch(withBase("/api/rooms"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) throw new Error(`sunucu ${res.status} yanıtı verdi`);
      const { id, ownerKey } = await res.json();
      if (!id) throw new Error("sunucu oda numarası döndürmedi");
      if (ownerKey) writeStorage(ownerKeyFor(id), ownerKey);
      location.href = `${HOME_URL}?room=${encodeURIComponent(id)}`;
      return "room";
    },

    /* Tek cihaz modu: board localStorage'ta tutulur, başkası göremez. */
    createLocalBoard(templateId, customColumns) {
      const board = buildLocalBoard(templateId, customColumns);
      const saved = writeStorage(LOCAL_KEY, JSON.stringify({ title: board.title, description: "", columns: board.columns, items: [] }));
      if (this.roomId) {
        // Bir oda adresindeysek yerel board'a geçmek için adresi temizle
        if (saved) location.href = HOME_URL;
        return;
      }
      this.title = board.title;
      this.description = "";
      this.tea = emptyTea();
      this.myTea = null;
      this.columns = board.columns;
      this.items = [];
      this.gif.picked = null;
    },

    async shareLink(withKey = false) {
      let url = `${location.origin}${HOME_URL}?room=${encodeURIComponent(this.roomId)}`;
      if (withKey && this.ownerKey) url += `#key=${this.ownerKey}`;
      try {
        await navigator.clipboard.writeText(url);
        return true;
      } catch {
        prompt(withKey ? "Yönetici linki (yalnızca kendine sakla):" : "Bu linki takımınla paylaş:", url);
        return false;
      }
    },

    /* Yöneticisi olmayan eski odayı sahiplen (yalnızca Supabase odaları; ilk alan olur). */
    async claimOwner() {
      if (this.mode !== "supabase" || this.hasOwner) return false;
      try {
        const key = await transport.claimRoom(this.roomId);
        writeStorage(ownerKeyFor(this.roomId), key);
        this.ownerKey = key;
        this.isOwner = true;
        this.hasOwner = true;
        // Bu tarayıcıdaki kartlar artık "mine" değil ama yönetici hepsini düzenleyebilir
        return true;
      } catch (e) {
        if (e.denied) {
          this.hasOwner = true;
          showToast("Bu odanın yöneticisi az önce belirlendi");
        } else {
          showToast("Yöneticilik alınamadı, biraz sonra yeniden dene");
        }
        return false;
      }
    },

    /* ---------- GIF ---------- */
    openGifPicker(colKey) {
      if (!this.features.gifs) return;
      this.gif.colKey = colKey;
      this.gif.open = true; // arama, pencere açılınca GifPicker tarafından başlatılır
    },

    async searchGifs(q) {
      const seq = (this._gifSeq = (this._gifSeq || 0) + 1);
      this.gif.loading = true;
      this.gif.error = "";
      let list = [];
      let error = "";
      try {
        if (this.mode === "supabase") {
          list = await transport.searchGifs(q);
        } else {
          const res = await fetch(withBase("/api/gifs?q=") + encodeURIComponent(q));
          const data = await res.json().catch(() => null);
          if (!res.ok) throw new Error((data && data.error) || `Sunucu ${res.status} yanıtı verdi`);
          list = Array.isArray(data) ? data : [];
        }
      } catch (e) {
        error = e instanceof TypeError ? "GIF servisine ulaşılamadı" : e.message;
      }
      if (seq !== this._gifSeq) return; // daha yeni bir arama var
      this.gif.list = list;
      this.gif.error = error;
      this.gif.loading = false;
    },

    selectGif(g) {
      this.gif.picked = { colKey: this.gif.colKey, url: g.full, width: g.width, height: g.height, title: g.title };
      this.gif.open = false;
    },

    clearPickedGif(colKey) {
      if (this.gif.picked && this.gif.picked.colKey === colKey) this.gif.picked = null;
    },
  },
});
