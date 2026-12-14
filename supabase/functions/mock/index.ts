/* Mock API'nin herkese açık ucu. Node backend'indeki /m/<id> ile aynı iş:
     <her method> /functions/v1/mock/<id>[/herhangi/bir/yol]
   Tanım veritabanından okunur (mock_hit: aynı anda çağrıyı da sayar), gecikme beklenir, şablon
   işlenir ve tanımlı durum koduyla dönülür. CORS her kaynağa açıktır: mock'u başka sitelerdeki
   frontend'ler çağırır. Tanımları panel yönetir (mock_* fonksiyonları); bu fonksiyon yalnızca okur.

   Not: Supabase, özel alan adı olmayan projelerde text/html yanıtlarını text/plain'e çevirir.
   JSON ve düz metin mock'ları etkilenmez. */

import { renderResponse } from "./engine.mjs";

const SUPABASE_URL = (Deno.env.get("SUPABASE_URL") ?? "").replace(/\/+$/, "");

/* Veritabanı fonksiyonunu çağırmak için yayınlanabilir anahtar yeter (mock_hit anon'a açık).
   Yeni projelerde anahtarlar SUPABASE_PUBLISHABLE_KEYS sözlüğünde, eskilerde SUPABASE_ANON_KEY'de. */
function publishableKey(): string {
  try {
    const keys = JSON.parse(Deno.env.get("SUPABASE_PUBLISHABLE_KEYS") ?? "{}");
    const key = keys.default ?? Object.values(keys)[0];
    if (typeof key === "string" && key) return key;
  } catch {
    // sözlük yok ya da bozuk: eski anahtara düş
  }
  return Deno.env.get("SUPABASE_ANON_KEY") ?? "";
}
const KEY = publishableKey();

const CORS = { "Access-Control-Allow-Origin": "*" };

function json(body: unknown, status: number) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, "Content-Type": "application/json; charset=utf-8" },
  });
}

Deno.serve(async (req) => {
  // Yol, ağ geçidine göre "/mock/<id>/..." ya da "/functions/v1/mock/<id>/..." gelebilir
  const match = new URL(req.url).pathname.match(/\/mock\/([a-f0-9]{8,32})(?:\/|$)/);

  if (req.method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: {
        ...CORS,
        "Access-Control-Allow-Methods": "GET,POST,PUT,PATCH,DELETE,OPTIONS",
        "Access-Control-Allow-Headers": req.headers.get("Access-Control-Request-Headers") ?? "*",
        "Access-Control-Max-Age": "86400",
      },
    });
  }
  if (!match) return json({ error: "böyle bir mock yok" }, 404);

  let ep: { status: number; delayMs: number; body: string } | null;
  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/mock_hit`, {
      method: "POST",
      headers: { apikey: KEY, Authorization: `Bearer ${KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ p_id: match[1], p_method: req.method }),
    });
    if (!res.ok) throw new Error(`mock_hit ${res.status}`);
    ep = await res.json();
  } catch (e) {
    console.error(e);
    return json({ error: "mock tanımı okunamadı" }, 502);
  }
  if (!ep) return json({ error: "böyle bir mock yok" }, 404);

  if (ep.delayMs > 0) await new Promise((r) => setTimeout(r, Math.min(ep!.delayMs, 10000)));

  const out = renderResponse(ep.body);
  // 204 ve 304 gövde taşıyamaz
  const bodyless = ep.status === 204 || ep.status === 304;
  return new Response(bodyless ? null : out.text, {
    status: ep.status,
    headers: bodyless ? CORS : { ...CORS, "Content-Type": out.type },
  });
});
