/* GIF araması (Giphy). Retro Board'un Node backend'indeki /api/gifs ile aynı sözleşme:
     GET /functions/v1/gifs?q=kedi   → [{ id, preview, full, width, height, title }]
     GET /functions/v1/gifs?features → { gifs: true | false }  (anahtar tanımlı mı)
   Giphy anahtarı tarayıcıya gitmez; proje secret'ında durur:
     supabase secrets set GIPHY_API_KEY=...
   Anahtar yoksa özellik kapalıdır: features { gifs: false } döner, arama 503 verir. */

const GIPHY_KEY = Deno.env.get("GIPHY_API_KEY") ?? "";
const CACHE_TTL = 5 * 60 * 1000;
const CACHE_MAX = 200;
const cache = new Map<string, { at: number; data: unknown }>();

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "authorization, apikey, x-client-info, content-type",
};

function json(body: unknown, status = 200, extra: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, "Content-Type": "application/json", ...extra },
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  if (req.method !== "GET") return json({ error: "Yalnızca GET" }, 405);

  const url = new URL(req.url);
  if (url.searchParams.has("features")) return json({ gifs: GIPHY_KEY !== "" });
  if (!GIPHY_KEY) return json({ error: "GIF servisi bu ortamda devre dışı", disabled: true }, 503);

  const q = (url.searchParams.get("q") ?? "").trim().slice(0, 80);
  const cacheKey = q.toLowerCase() || "__trending__";
  const hit = cache.get(cacheKey);
  if (hit && Date.now() - hit.at < CACHE_TTL) return json(hit.data, 200, { "Cache-Control": "public, max-age=300" });

  const api = new URL(`https://api.giphy.com/v1/gifs/${q ? "search" : "trending"}`);
  api.searchParams.set("api_key", GIPHY_KEY);
  api.searchParams.set("limit", "24");
  api.searchParams.set("rating", "pg");
  if (q) api.searchParams.set("q", q);

  try {
    const res = await fetch(api, { signal: AbortSignal.timeout(8000) });
    const parsed = await res.json();
    if (!res.ok || (parsed.meta && parsed.meta.status !== 200)) throw new Error("giphy");
    // deno-lint-ignore no-explicit-any
    const data = (parsed.data ?? []).map((g: any) => ({
      id: g.id,
      preview: g.images?.fixed_width_small?.url ?? g.images?.preview_gif?.url,
      full: g.images?.downsized_medium?.url ?? g.images?.fixed_width?.url,
      width: Number(g.images?.downsized_medium?.width) || 200,
      height: Number(g.images?.downsized_medium?.height) || 200,
      title: g.title ?? "",
    }));
    if (cache.size >= CACHE_MAX) cache.clear();
    cache.set(cacheKey, { at: Date.now(), data });
    return json(data, 200, { "Cache-Control": "public, max-age=300" });
  } catch {
    return json({ error: "GIF servisine ulaşılamadı" }, 502);
  }
});
