/* Taşıyıcı: sunum ekranı (host) ile katılımcılar (player) arasındaki mesaj yolu.
   Topoloji her modda aynıdır: host'un mesajı bütün katılımcılara, katılımcının mesajı
   yalnızca host'a gider. Katılımcılar birbirinin cevabını görmez ve taşımaz.

     hub       tam hub: plugin backend'i (server.js) WebSocket rölesi
     supabase  statik kopya: Supabase Realtime Broadcast. Host "nabiz:<kod>" kanalına yayar,
               katılımcılar onu dinler; katılımcılar "nabiz:<kod>:in" kanalına REST ile yazar,
               onu yalnızca host dinler. Tablo, fonksiyon, migration yok.
     local     sunucu yok: BroadcastChannel, yalnızca aynı tarayıcının sekmeleri arasında

   Mod seçimi retro-board ile aynıdır: api/features backend'den gelirse "hub", statik kopyanın
   dosyasıysa assets/hub-config.json'daki Supabase ayarına bakılır. */

import { withBase, wsUrl } from "./base";
import { hostSigner, hostVerifier, canSign } from "./sign";

export async function detectMode() {
  try {
    const res = await fetch(withBase("/api/features"), { cache: "no-store" });
    if (!res.ok) throw new Error(String(res.status));
    const data = await res.json();
    if (!data || !data.static) return { mode: "hub" };
  } catch {
    // backend yok ya da yanıt vermiyor: statik kopya gibi davran
  }
  try {
    const res = await fetch(withBase("/../../assets/hub-config.json"), { cache: "no-store" });
    if (res.ok) {
      const cfg = (await res.json()).supabase;
      if (cfg && cfg.url && cfg.key) return { mode: "supabase", cfg };
    }
  } catch {}
  return { mode: "local" };
}

/* connect({ mode, cfg, code, role, onMessage, onStatus }) → { send(msg), close() } */
/* Host'un mesajları imzalıdır. Kanal (Realtime ya da WS rölesi) herkese açık olduğundan bir
   katılımcı host gibi "state" yayınlayabilirdi: sahte soru, sahte skor, sunumu ele geçirme.
   Host her oturum için bir ECDSA anahtarı tutar (sign.js); katılımcı ilk geçerli imzalı mesajın
   anahtarını sabitler ve sonra yalnızca o anahtarla imzalanmış mesajları kabul eder.
   crypto.subtle yalnızca güvenli bağlamda (https, localhost) vardır; yoksa imza atlanır. */
export async function connect(opts) {
  if (opts.mode === "local") return connectLocal(opts);
  const open = opts.mode === "hub" ? connectWs : connectSupabase;
  if (!canSign()) return open(opts);

  if (opts.role === "host") {
    const signer = await hostSigner(opts.code);
    const link = await open(opts);
    let chain = Promise.resolve();
    return {
      send(msg) {
        // Sıra korunur: imzalama async, mesajlar üretildiği sırayla gitsin
        chain = chain.then(() => signer.wrap(msg)).then((signed) => link.send(signed), () => {});
      },
      close: () => link.close(),
    };
  }

  const verifier = hostVerifier();
  let chain = Promise.resolve();
  const onMessage = opts.onMessage;
  return open({
    ...opts,
    onMessage(raw) {
      chain = chain.then(() => verifier.unwrap(raw)).then((msg) => msg && onMessage(msg), () => {});
    },
  });
}

function connectWs({ code, role, onMessage, onStatus }) {
  let ws = null;
  let closed = false;
  let retry = 0;
  let timer = null;

  function open() {
    ws = new WebSocket(wsUrl(`/ws?code=${encodeURIComponent(code)}&role=${role}`));
    ws.onopen = () => {
      retry = 0;
      onStatus(true);
    };
    ws.onmessage = (e) => {
      try {
        onMessage(JSON.parse(e.data));
      } catch {}
    };
    ws.onclose = () => {
      onStatus(false);
      if (closed) return;
      const wait = Math.min(8000, 500 * 2 ** retry++);
      timer = setTimeout(open, wait);
    };
  }
  open();

  return {
    send(msg) {
      if (ws && ws.readyState === 1) ws.send(JSON.stringify(msg));
    },
    close() {
      closed = true;
      clearTimeout(timer);
      if (ws) ws.close();
    },
  };
}

async function connectSupabase({ cfg, code, role, onMessage, onStatus }) {
  const { createClient } = await import("@supabase/supabase-js");
  const client = createClient(cfg.url.replace(/\/+$/, ""), cfg.key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const out = `nabiz:${code}`;
  const inbox = `nabiz:${code}:in`;
  const opts = { config: { broadcast: { self: false, ack: false } } };

  if (role === "host") {
    // Host katılımcıların gelen kutusunu dinler, kendi kanalına yayar
    const listen = client.channel(inbox, opts);
    const speak = client.channel(out, opts);
    let up = { listen: false, speak: false };
    const status = () => onStatus(up.listen && up.speak);
    listen.on("broadcast", { event: "m" }, ({ payload }) => payload && onMessage(payload));
    listen.subscribe((s) => {
      up.listen = s === "SUBSCRIBED";
      status();
    });
    speak.subscribe((s) => {
      up.speak = s === "SUBSCRIBED";
      status();
    });
    return {
      send(msg) {
        if (up.speak) speak.send({ type: "broadcast", event: "m", payload: msg }).catch(() => {});
      },
      close() {
        client.removeAllChannels();
      },
    };
  }

  // Katılımcı host'un kanalını dinler; gelen kutusuna abone olmadan REST ile yazar
  const listen = client.channel(out, opts);
  const speak = client.channel(inbox, opts);
  listen.on("broadcast", { event: "m" }, ({ payload }) => payload && onMessage(payload));
  listen.subscribe((s) => onStatus(s === "SUBSCRIBED"));
  return {
    send(msg) {
      speak.httpSend("m", msg).catch(() => {});
    },
    close() {
      client.removeAllChannels();
    },
  };
}

function connectLocal({ code, role, onMessage, onStatus }) {
  const bc = new BroadcastChannel(`nabiz:${code}`);
  const mine = role === "host" ? "h" : "p";
  bc.onmessage = (e) => {
    const m = e.data;
    // Kendi tarafımızın mesajını alma: katılımcılar birbirini, host kendini duymaz
    if (m && m.from !== mine) onMessage(m.msg);
  };
  setTimeout(() => onStatus(true), 0);
  return {
    send(msg) {
      // Vue reactive proxy yapılandırılmış kopyalamaya girmez: düz JSON olarak yolla
      bc.postMessage({ from: mine, msg: JSON.parse(JSON.stringify(msg)) });
    },
    close() {
      bc.close();
    },
  };
}
