/* Supabase taşıyıcısı: Node backend'inin (server.js) yaptığı işi Supabase ile yapar.
     odalar ve kartlar   Postgres, yalnızca retro_* fonksiyonları üzerinden (RPC)
     canlı senkron       Realtime Broadcast; yayını veritabanı yapar, istemci yalnızca dinler
     katılımcılar        Realtime Presence
     GIF araması         "gifs" Edge Function
   Şema ve fonksiyonlar: supabase/migrations. Bu dosya yalnızca Supabase modu seçilince yüklenir
   (stores/board.js içinde dinamik import), hub modunda pakete girmez. */

import { createClient } from "@supabase/supabase-js";

/* Hata sınıfları: store neyi yeniden deneyeceğine buna göre karar verir.
     gone     oda veritabanında yok (silinmiş ya da hiç olmamış)
     network  Supabase'e ulaşılamadı: sonra yeniden denenir
     full     oda kart sınırına ulaştı
   Diğer her şey geçersiz istektir ve yeniden denenmez. */
function toError(error) {
  const e = new Error(error.message || "Supabase hatası");
  const code = error.code || "";
  e.gone = code === "P0002";
  e.full = code === "54000";
  // Yalnızca retro yöneticisi (ya da kartın yazarı) yapabilir
  e.denied = code === "42501";
  // PostgREST ve Postgres hataları kod taşır; kodsuz hata, isteğin sunucuya varmadığını gösterir
  e.network = !code;
  return e;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function createTransport({ url, key }) {
  const base = url.replace(/\/+$/, "");
  const client = createClient(base, key, {
    // Hesap yok: oturum saklanmaz, yenilenmez, adresten okunmaz
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });

  async function rpc(fn, args) {
    const { data, error } = await client.rpc(fn, args);
    if (error) throw toError(error);
    return data;
  }

  let channel = null;

  return {
    /* Dönüş: { id, ownerKey }. Yönetici anahtarı yalnızca burada, odayı açana bir kez gelir. */
    createRoom(templateId, title, columns) {
      return rpc("retro_create_room", { p_template_id: templateId, p_title: title, p_columns: columns });
    },

    /* Oda yoksa null. Kimlik uuid değilse veritabanına sormaya gerek yok.
       key yöneticinin anahtarıysa isOwner, author bu tarayıcının belirteciyse kartlarda mine gelir. */
    getRoom(roomId, key, author) {
      if (!UUID.test(roomId)) return Promise.resolve(null);
      return rpc("retro_get_room", { p_room: roomId, p_key: key || null, p_author: author || null });
    },

    /* Yöneticisi olmayan (eski) odayı sahiplenir; dönüş yeni anahtar. */
    claimRoom(roomId) {
      return rpc("retro_claim_room", { p_room: roomId });
    },

    /* Store'un mesajını (server.js'in WebSocket protokolüyle aynı biçim) veritabanına uygular.
       Yayın veritabanından herkese gider; "add" ayrıca kartı döndürür ki kanal o an kopuk olsa
       bile ekleyen kişi kartını görsün. */
    async apply(roomId, msg, { name, key, author }) {
      const who = { p_room: roomId, p_key: key || null, p_author: author || null };
      switch (msg.type) {
        case "add": {
          const item = await rpc("retro_add_item", {
            p_room: roomId,
            p_col: msg.col,
            p_text: msg.text || "",
            p_author: name || null,
            p_gif: msg.gif || null,
            p_author_key: author || null,
          });
          return { type: "add", item };
        }
        case "update":
          await rpc("retro_update_item", {
            ...who,
            p_id: msg.id,
            p_text: typeof msg.text === "string" ? msg.text : null,
            p_done: typeof msg.done === "boolean" ? msg.done : null,
          });
          return null;
        case "removeGif":
          await rpc("retro_remove_gif", { ...who, p_id: msg.id });
          return null;
        case "delete":
          await rpc("retro_delete_item", { ...who, p_id: msg.id });
          return null;
        case "title":
          await rpc("retro_set_title", { p_room: roomId, p_key: key || null, p_title: msg.title });
          return null;
        case "clear":
          await rpc("retro_clear", { p_room: roomId, p_key: key || null });
          return null;
        case "description":
          await rpc("retro_set_description", { p_room: roomId, p_key: key || null, p_description: msg.description || "" });
          return null;
        case "react":
          await rpc("retro_react", { p_room: roomId, p_id: msg.id, p_voter: msg.voter, p_vote: msg.vote });
          return null;
        case "tea":
          await rpc("retro_set_tea", { p_room: roomId, p_voter: msg.voter, p_tea: msg.tea });
          return null;
        default:
          return null;
      }
    },

    /* Odanın kanalına bağlanır. Kopunca istemci kütüphanesi kendisi yeniden bağlanır;
       her başarılı bağlanışta onStatus(true) gelir, store o anda odayı baştan okur. */
    subscribe(roomId, { onMessage, onPresence, onStatus }) {
      channel = client.channel(`retro:${roomId}`);
      channel
        .on("broadcast", { event: "*" }, ({ event, payload }) => onMessage({ ...(payload || {}), type: event }))
        .on("presence", { event: "sync" }, () => {
          const seen = new Map();
          for (const metas of Object.values(channel.presenceState())) {
            for (const p of metas) {
              if (p && p.id && !seen.has(p.id)) seen.set(p.id, { id: p.id, name: p.name, color: p.color });
            }
          }
          onPresence([...seen.values()]);
        })
        .subscribe((status) => onStatus(status === "SUBSCRIBED"));
    },

    /* Katılımcıyı odada görünür yapar (kanal bağlıyken çağrılmalı). */
    async track(participant) {
      if (!channel) return;
      try {
        await channel.track(participant);
      } catch {
        // kanal o an kapalı: yeniden bağlanınca store tekrar çağırır
      }
    },

    async searchGifs(q) {
      const res = await fetch(`${base}/functions/v1/gifs?q=${encodeURIComponent(q)}`);
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error((data && data.error) || `Sunucu ${res.status} yanıtı verdi`);
      return Array.isArray(data) ? data : [];
    },

    /* GIF araması bu projede açık mı (Giphy anahtarı tanımlı mı)? Ulaşılamazsa kapalı say. */
    async gifsEnabled() {
      try {
        const res = await fetch(`${base}/functions/v1/gifs?features`);
        if (!res.ok) return false;
        const data = await res.json();
        return !!(data && data.gifs);
      } catch {
        return false;
      }
    },
  };
}
