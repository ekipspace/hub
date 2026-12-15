/* Supabase taşıyıcısı: Node backend'inin (server.js) yaptığı işi Supabase ile yapar.
     odalar, tasklar, oylar  Postgres, yalnızca poker_* fonksiyonları üzerinden (RPC)
     canlı senkron           Realtime Broadcast; yayını veritabanı yapar, istemci yalnızca dinler
     katılımcılar            Realtime Presence
   Şema: supabase/migrations/*_scrum_poker.sql. Bu dosya yalnızca Supabase modunda yüklenir
   (store.js içinde dinamik import), hub modunda pakete girmez. */

import { createClient } from "@supabase/supabase-js";

const MESSAGES = {
  "42501": "Bu işlem için odanın yönetici linki gerekir",
  "55000": "Bu task için oylama kapalı",
  "54000": "Oda sınırına ulaşıldı",
  "22023": "Geçersiz istek",
};

function toError(error) {
  const code = error.code || "";
  const e = new Error(MESSAGES[code] || error.message || "Supabase hatası");
  e.gone = code === "P0002" && error.hint !== "task";
  if (code === "P0002" && error.hint === "task") e.message = "Task bulunamadı";
  // Kodsuz hata, isteğin sunucuya varmadığını gösterir: sonra yeniden denenir
  e.network = !code;
  return e;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function createTransport({ url, key }) {
  const client = createClient(url.replace(/\/+$/, ""), key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });

  async function rpc(fn, args) {
    const { data, error } = await client.rpc(fn, args);
    if (error) throw toError(error);
    return data;
  }

  let channel = null;

  return {
    createRoom(title, scale) {
      return rpc("poker_create_room", { p_title: title, p_scale: scale });
    },

    getRoom(roomId, voter) {
      if (!UUID.test(roomId)) return Promise.resolve(null);
      return rpc("poker_get_room", { p_room: roomId, p_voter: voter || null });
    },

    /* Store'un mesajını (server.js'in WebSocket protokolüyle aynı biçim) veritabanına uygular.
       Değişikliğin yayını veritabanından herkese gider. */
    async apply(roomId, msg, me) {
      const room = roomId;
      const key = msg.key || null;
      switch (msg.type) {
        case "title":
          return rpc("poker_set_title", { p_room: room, p_key: key, p_title: msg.title });
        case "addTasks":
          return rpc("poker_add_tasks", { p_room: room, p_key: key, p_tasks: msg.tasks });
        case "updateTask":
          return rpc("poker_update_task", {
            p_room: room, p_key: key, p_id: msg.id, p_title: msg.title, p_description: msg.description, p_link: msg.link,
          });
        case "deleteTask":
          return rpc("poker_delete_task", { p_room: room, p_key: key, p_id: msg.id });
        case "start":
          return rpc("poker_start", { p_room: room, p_key: key, p_id: msg.id });
        case "reveal":
          return rpc("poker_reveal", { p_room: room, p_key: key, p_id: msg.id });
        case "revote":
          return rpc("poker_revote", { p_room: room, p_key: key, p_id: msg.id });
        case "finalize":
          return rpc("poker_finalize", { p_room: room, p_key: key, p_id: msg.id, p_estimate: msg.estimate });
        case "vote":
          return rpc("poker_vote", {
            p_room: room, p_task: msg.taskId, p_voter: me.secret, p_name: me.name, p_value: msg.value,
          });
        default:
          return null;
      }
    },

    subscribe(roomId, { onMessage, onPresence, onStatus }) {
      channel = client.channel(`poker:${roomId}`);
      channel
        .on("broadcast", { event: "*" }, ({ event, payload }) => onMessage({ ...(payload || {}), type: event }))
        .on("presence", { event: "sync" }, () => {
          const seen = new Map();
          for (const metas of Object.values(channel.presenceState())) {
            for (const p of metas) {
              if (p && p.id && !seen.has(p.id)) seen.set(p.id, { id: p.id, name: p.name, spectator: !!p.spectator });
            }
          }
          onPresence([...seen.values()]);
        })
        .subscribe((status) => onStatus(status === "SUBSCRIBED"));
    },

    async track(participant) {
      if (!channel) return;
      try {
        await channel.track(participant);
      } catch {
        // kanal o an kapalı: yeniden bağlanınca store tekrar çağırır
      }
    },
  };
}
