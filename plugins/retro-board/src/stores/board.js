import { defineStore } from "pinia";

const NAME_KEY = "retro-board-name";

function makeId() {
  return crypto.randomUUID ? crypto.randomUUID() : String(Date.now() + Math.random());
}

export const useBoardStore = defineStore("board", {
  state: () => ({
    roomId: new URLSearchParams(location.search).get("room") || null,
    title: "Retro Board",
    columns: [],
    items: [],
    participants: [],
    me: null,
    connected: false,
    notFound: false,
    gif: { open: false, colKey: null, list: [], loading: false, picked: null },
    queue: [],
    ws: null,
    pendingName: null,
  }),

  getters: {
    isActionCol: (s) => (colKey) => {
      const col = s.columns.find((c) => c.key === colKey);
      return !!col && /action/i.test(col.label);
    },
    itemsByCol: (s) => (colKey) => s.items.filter((i) => i.col === colKey),
    accentOf: (s) => (colKey) => {
      const col = s.columns.find((c) => c.key === colKey);
      return col ? col.accent : "#3b76c4";
    },
  },

  actions: {
    /* ---------- Başlatma ---------- */
    async init() {
      if (!this.roomId) {
        // Yerel mod: localStorage'tan yükle
        try {
          const raw = localStorage.getItem("retro-board-local-v1");
          if (raw) {
            const parsed = JSON.parse(raw);
            this.title = parsed.title || this.title;
            this.columns = parsed.columns || [];
            this.items = parsed.items || [];
          }
        } catch {}
        return;
      }
      try {
        const res = await fetch(`/api/rooms/${this.roomId}`);
        if (res.status === 404) {
          this.notFound = true;
          return;
        }
        const data = await res.json();
        this.title = data.title || "Retro";
        this.columns = data.columns || [];
        this.items = data.items || [];
        this.participants = data.participants || [];
        this.connectWs();
      } catch {
        this.connectWs(); // hata olsa da WS'i dene
      }
    },

    saveLocal() {
      if (!this.roomId) {
        localStorage.setItem(
          "retro-board-local-v1",
          JSON.stringify({ title: this.title, columns: this.columns, items: this.items })
        );
      }
    },

    /* ---------- WebSocket ---------- */
    connectWs() {
      const proto = location.protocol === "https:" ? "wss" : "ws";
      this.ws = new WebSocket(`${proto}://${location.host}/ws?room=${this.roomId}`);

      this.ws.onopen = () => {
        this.connected = true;
        if (this.pendingName) {
          this.joinAs(this.pendingName);
          this.pendingName = null;
        }
        this.flushQueue();
      };

      this.ws.onmessage = (e) => {
        const m = JSON.parse(e.data);
        switch (m.type) {
          case "sync":
            this.title = m.title;
            this.columns = m.columns;
            this.items = m.items;
            this.participants = m.participants;
            break;
          case "you":
            this.me = m.participant;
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

      this.ws.onclose = (e) => {
        this.connected = false;
        if (e.code === 4004) return;
        if (!this._reconnect) {
          this._reconnect = setTimeout(() => {
            this._reconnect = null;
            this.connectWs();
          }, 2000);
        }
      };
      this.ws.onerror = () => this.ws.close();
    },

    send(msg) {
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
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        this.send({ type: "join", name });
      } else {
        this.pendingName = name;
      }
    },

    getSavedName() {
      return localStorage.getItem(NAME_KEY) || "";
    },

    saveName(name) {
      localStorage.setItem(NAME_KEY, name);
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
      this.title = t;
      if (this.roomId) this.send({ type: "title", title: t });
      else this.saveLocal();
    },

    clearAll() {
      this.items = [];
      if (this.roomId) this.send({ type: "clear" });
      else this.saveLocal();
    },

    /* ---------- Oda ---------- */
    async createRoom(templateId) {
      const res = await fetch("/api/rooms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ templateId }),
      });
      const { id } = await res.json();
      location.href = `/?room=${id}`;
    },

    async shareLink() {
      const url = `${location.origin}/?room=${this.roomId}`;
      try {
        await navigator.clipboard.writeText(url);
        return true;
      } catch {
        prompt("Bu linki takımınla paylaş:", url);
        return false;
      }
    },

    /* ---------- GIF ---------- */
    async openGifPicker(colKey) {
      this.gif.open = true;
      this.gif.colKey = colKey;
      await this.searchGifs("");
    },

    async searchGifs(q) {
      this.gif.loading = true;
      try {
        const res = await fetch("/api/gifs?q=" + encodeURIComponent(q));
        this.gif.list = res.ok ? await res.json() : [];
      } catch {
        this.gif.list = [];
      } finally {
        this.gif.loading = false;
      }
    },

    selectGif(g) {
      this.gif.picked = { url: g.full, width: g.width, height: g.height, title: g.title };
      this.gif.open = false;
    },

    clearPickedGif(colKey) {
      if (this.gif.colKey === colKey) this.gif.picked = null;
    },
  },
});
