import { defineStore } from "pinia";
import { withBase, wsUrl, HOME_URL } from "../base";
import { buildLocalBoard } from "../templates";

const NAME_KEY = "retro-board-name";
const LOCAL_KEY = "retro-board-local-v1";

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

function writeStorage(key, value) {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

export const useBoardStore = defineStore("board", {
  state: () => ({
    roomId: new URLSearchParams(location.search).get("room") || null,
    title: "Retro Board",
    columns: [],
    items: [],
    participants: [],
    me: null,
    myName: "",
    ready: false,
    /* Sunucu durumu: "hub" (backend var), "static" (GitHub Pages kopyası, backend hiç yok),
       "offline" (backend olmalıydı ama yanıt vermiyor), "unknown" (henüz bakılmadı) */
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
    backend: (s) => s.mode === "hub",
    hasBoard: (s) => s.columns.length > 0,
    isActionCol: (s) => (colKey) => {
      const col = s.columns.find((c) => c.key === colKey);
      return !!col && /action/i.test(col.label);
    },
    itemsByCol: (s) => (colKey) => s.items.filter((i) => i.col === colKey),
    pickedGifFor: (s) => (colKey) => (s.gif.picked && s.gif.picked.colKey === colKey ? s.gif.picked : null),
  },

  actions: {
    /* ---------- Başlatma ---------- */
    async init() {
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
          return;
        }
        this.mode = "hub";
        this.features = { ...this.features, ...data };
      } catch {
        this.mode = "offline";
        this.features = { ...this.features, gifs: false };
      }
    },

    loadLocal() {
      try {
        const raw = readStorage(LOCAL_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          this.title = parsed.title || this.title;
          this.columns = Array.isArray(parsed.columns) ? parsed.columns : [];
          this.items = Array.isArray(parsed.items) ? parsed.items : [];
        }
      } catch {}
    },

    async loadRoom() {
      try {
        const res = await fetch(withBase(`/api/rooms/${encodeURIComponent(this.roomId)}`));
        if (res.status === 404) {
          this.notFound = true;
          return;
        }
        if (!res.ok) throw new Error(String(res.status));
        const data = await res.json();
        this.title = data.title || "Retro";
        this.columns = data.columns || [];
        this.items = data.items || [];
        this.participants = data.participants || [];
      } catch {
        // geçici hata: WebSocket yeniden dener, "sync" mesajı durumu getirir
      }
      this.connectWs();
    },

    saveLocal() {
      if (!this.roomId) {
        writeStorage(LOCAL_KEY, JSON.stringify({ title: this.title, columns: this.columns, items: this.items }));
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
        switch (m.type) {
          case "sync":
            this.title = m.title;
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
          case "add":
            if (!this.items.some((i) => i.id === m.item.id)) this.items.push(m.item);
            break;
          case "update": {
            const it = this.items.find((i) => i.id === m.id);
            if (it) {
              it.text = m.text;
              if (m.done !== undefined) it.done = m.done;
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
          case "clear":
            this.items = [];
            break;
        }
      };

      ws.onclose = (e) => {
        if (this.ws !== ws) return;
        this.connected = false;
        if (e.code === 4004) {
          // Oda sunucuda yok. Board ekrandaysa içerik kalsın (PDF alınabilsin), değilse "bulunamadı".
          this.reconnecting = false;
          this.queue = [];
          if (this.columns.length) {
            this.roomGone = true;
            this.participants = [];
            this.me = null;
          } else {
            this.notFound = true;
          }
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
    addItem(colKey, text, gif) {
      if (!text && !gif) return;
      if (this.roomId) {
        this.send({ type: "add", col: colKey, text, gif });
      } else {
        this.items.push({ id: makeId(), col: colKey, text, done: false, author: "Ben", gif: gif || null });
        this.saveLocal();
      }
    },

    updateItem(item, newText) {
      if (!newText || newText === item.text) return;
      item.text = newText;
      if (this.roomId) this.send({ type: "update", id: item.id, text: newText, done: item.done });
      else this.saveLocal();
    },

    toggleDone(item) {
      item.done = !item.done;
      if (this.roomId) this.send({ type: "update", id: item.id, text: item.text, done: item.done });
      else this.saveLocal();
    },

    removeGif(item) {
      item.gif = null;
      if (this.roomId) this.send({ type: "removeGif", id: item.id });
      else this.saveLocal();
    },

    deleteItem(item) {
      this.items = this.items.filter((i) => i.id !== item.id);
      if (this.roomId) this.send({ type: "delete", id: item.id });
      else this.saveLocal();
    },

    setTitle(t) {
      if (t === this.title) return;
      this.title = t;
      if (this.roomId) this.send({ type: "title", title: t });
      else this.saveLocal();
    },

    clearAll() {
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
      const body = { templateId };
      if (templateId === "custom" && Array.isArray(customColumns)) body.columns = customColumns;
      const res = await fetch(withBase("/api/rooms"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) throw new Error(`sunucu ${res.status} yanıtı verdi`);
      const { id } = await res.json();
      if (!id) throw new Error("sunucu oda numarası döndürmedi");
      location.href = `${HOME_URL}?room=${encodeURIComponent(id)}`;
      return "room";
    },

    /* Tek cihaz modu: board localStorage'ta tutulur, başkası göremez. */
    createLocalBoard(templateId, customColumns) {
      const board = buildLocalBoard(templateId, customColumns);
      const saved = writeStorage(LOCAL_KEY, JSON.stringify({ title: board.title, columns: board.columns, items: [] }));
      if (this.roomId) {
        // Bir oda adresindeysek yerel board'a geçmek için adresi temizle
        if (saved) location.href = HOME_URL;
        return;
      }
      this.title = board.title;
      this.columns = board.columns;
      this.items = [];
      this.gif.picked = null;
    },

    async shareLink() {
      const url = `${location.origin}${HOME_URL}?room=${encodeURIComponent(this.roomId)}`;
      try {
        await navigator.clipboard.writeText(url);
        return true;
      } catch {
        prompt("Bu linki takımınla paylaş:", url);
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
        const res = await fetch(withBase("/api/gifs?q=") + encodeURIComponent(q));
        const data = await res.json().catch(() => null);
        if (!res.ok) throw new Error((data && data.error) || `Sunucu ${res.status} yanıtı verdi`);
        list = Array.isArray(data) ? data : [];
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
