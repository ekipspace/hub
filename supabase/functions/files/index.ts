/* File Drop'un Supabase tarafı. Node backend'indeki /api/files uçlarının karşılığı:
     POST /functions/v1/files/upload          { name, size, mime, password }
          → satır açar, Storage'a imzalı yükleme yolu döner; tarayıcı dosyayı oraya doğrudan
            gönderir (dosya bu fonksiyondan geçmez, gövde sınırına takılmaz)
     POST /functions/v1/files/<id>/download   { password }
          → parolayı denetler (5 hatalı denemede 10 dk kilit), 60 sn'lik imzalı indirme yolu döner
   İmzalı yollar "/storage/v1/..." biçiminde, adressiz döner; tarayıcı kendi bildiği Supabase
   adresinin önüne ekler. Fonksiyonun gördüğü SUPABASE_URL lokal yığında iç ağ adresidir
   (http://kong:8000) ve tarayıcıdan erişilemez.
   Dosyanın bilgisi (ad, boyut, bitiş) için tarayıcı doğrudan file_drop_info'yu çağırır.

   Dosyalar özel "file-drop" bucket'ındadır; bu fonksiyon gizli anahtarla (service role) çalışır.
   Gizli anahtar Edge ortamında hazırdır ve tarayıcıya hiç gitmez. Süresi dolan dosyalar her
   yüklemede küçük partiler hâlinde silinir: Storage nesneleri SQL'den silinemediği için temizlik
   cron'da değil buradadır (supabase/migrations/*_file_drop.sql). */

const SUPABASE_URL = (Deno.env.get("SUPABASE_URL") ?? "").replace(/\/+$/, "");
const BUCKET = "file-drop";
const MAX_BYTES = 50 * 1024 * 1024;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/* Gizli anahtar: yeni projelerde SUPABASE_SECRET_KEYS sözlüğünde, eskilerde SUPABASE_SERVICE_ROLE_KEY'de
   (mock fonksiyonundaki publishableKey() ile aynı düzen). */
function secretKey(): string {
  try {
    const keys = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}");
    const key = keys.default ?? Object.values(keys)[0];
    if (typeof key === "string" && key) return key;
  } catch {
    // sözlük yok ya da bozuk: eski anahtara düş
  }
  return Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
}
const KEY = secretKey();
const AUTH = { apikey: KEY, Authorization: `Bearer ${KEY}` };

/* CORS: istenirse FILE_DROP_ALLOWED_ORIGINS (virgülle ayrılmış, ör. https://ekip.github.io) ile
   Pages kaynağına daraltılır; verilmezse her kaynağa açık. Erişimi parola korur, kaynak değil. */
const ALLOWED = (Deno.env.get("FILE_DROP_ALLOWED_ORIGINS") ?? "")
  .split(",").map((s) => s.trim().replace(/\/+$/, "")).filter(Boolean);

function cors(req: Request): Record<string, string> {
  const origin = req.headers.get("Origin") ?? "";
  if (!ALLOWED.length) return { "Access-Control-Allow-Origin": "*" };
  return ALLOWED.includes(origin) ? { "Access-Control-Allow-Origin": origin, Vary: "Origin" } : { Vary: "Origin" };
}

function json(req: Request, body: unknown, status: number, extra: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors(req), "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...extra },
  });
}

async function rpc(fn: string, args: unknown): Promise<{ ok: boolean; status: number; data: any }> {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, {
    method: "POST",
    headers: { ...AUTH, "Content-Type": "application/json" },
    body: JSON.stringify(args),
  });
  const text = await res.text();
  let data: any = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  return { ok: res.ok, status: res.status, data };
}

const objectPath = (path: string) => path.split("/").map(encodeURIComponent).join("/");

/* Süresi dolan paylaşımları siler: önce Storage nesneleri, sonra satırlar. Hata yüklemeyi durdurmaz. */
async function cleanup() {
  try {
    const expired = await rpc("file_drop_expired", { p_limit: 20 });
    // id null: satırı olmayan (sahipsiz) nesne; yalnızca Storage'dan silinir
    const list: { id: string | null; path: string }[] = expired.ok && Array.isArray(expired.data) ? expired.data : [];
    if (!list.length) return;
    const del = await fetch(`${SUPABASE_URL}/storage/v1/object/${BUCKET}`, {
      method: "DELETE",
      headers: { ...AUTH, "Content-Type": "application/json" },
      body: JSON.stringify({ prefixes: list.map((d) => d.path) }),
    });
    if (!del.ok) throw new Error(`storage delete ${del.status}`);
    const ids = list.map((d) => d.id).filter(Boolean);
    if (ids.length) await rpc("file_drop_forget", { p_ids: ids });
  } catch (e) {
    console.error("cleanup", e);
  }
}

async function upload(req: Request) {
  let body: any;
  try { body = await req.json(); } catch { return json(req, { error: "İstek okunamadı." }, 400); }
  const name = typeof body?.name === "string" ? body.name : "";
  const size = Number(body?.size);
  const mime = typeof body?.mime === "string" ? body.mime : "application/octet-stream";
  const password = typeof body?.password === "string" ? body.password : "";
  if (!name) return json(req, { error: "Dosya adı eksik." }, 400);
  if (!Number.isFinite(size) || size <= 0) return json(req, { error: "Dosya boş." }, 400);
  if (size > MAX_BYTES) return json(req, { error: "Dosya 50 MB'tan büyük olamaz." }, 413);
  if (password.length < 4 || password.length > 128) return json(req, { error: "Parola 4-128 karakter olmalı." }, 400);

  await cleanup();

  const created = await rpc("file_drop_create", { p_name: name, p_size: size, p_mime: mime, p_password: password });
  if (!created.ok) {
    if (created.data?.code === "54000") return json(req, { error: "Paylaşım alanı dolu. Bir süre sonra yeniden dene." }, 507);
    if (created.data?.code === "22023") return json(req, { error: "Dosya ya da parola geçersiz." }, 400);
    console.error("file_drop_create", created.status, created.data);
    return json(req, { error: "Paylaşım açılamadı." }, 502);
  }
  const row = created.data as { id: string; name: string; path: string; expiresAt: string };

  const signed = await fetch(`${SUPABASE_URL}/storage/v1/object/upload/sign/${BUCKET}/${objectPath(row.path)}`, {
    method: "POST",
    headers: AUTH,
  });
  const sdata = await signed.json().catch(() => null);
  if (!signed.ok || !sdata?.url) {
    console.error("upload/sign", signed.status, sdata);
    await rpc("file_drop_forget", { p_ids: [row.id] });
    return json(req, { error: "Yükleme adresi alınamadı." }, 502);
  }
  return json(req, {
    id: row.id,
    name: row.name,
    expiresAt: row.expiresAt,
    uploadPath: `/storage/v1${sdata.url}`,
  }, 200);
}

async function download(req: Request, id: string) {
  let body: any;
  try { body = await req.json(); } catch { return json(req, { error: "İstek okunamadı." }, 400); }
  const password = typeof body?.password === "string" ? body.password : "";

  const checked = await rpc("file_drop_check", { p_id: id, p_password: password });
  if (!checked.ok) {
    console.error("file_drop_check", checked.status, checked.data);
    return json(req, { error: "Parola denetlenemedi." }, 502);
  }
  const r = checked.data as { status: string; left?: number; retryAfter?: number; name?: string; path?: string };
  if (r.status === "gone") return json(req, { error: "Dosya bulunamadı ya da süresi doldu." }, 404);
  if (r.status === "locked") {
    return json(req, { error: "Çok fazla hatalı deneme. Birkaç dakika sonra yeniden dene." }, 429, { "Retry-After": String(r.retryAfter ?? 600) });
  }
  if (r.status !== "ok") {
    const left = r.left ?? 0;
    return json(req, { error: left > 0 ? `Parola yanlış. ${left} deneme hakkın kaldı.` : "Parola yanlış. Deneme hakkın doldu; birkaç dakika sonra yeniden dene." }, 401);
  }

  const signed = await fetch(`${SUPABASE_URL}/storage/v1/object/sign/${BUCKET}/${objectPath(r.path!)}`, {
    method: "POST",
    headers: { ...AUTH, "Content-Type": "application/json" },
    body: JSON.stringify({ expiresIn: 60 }),
  });
  const sdata = await signed.json().catch(() => null);
  if (!signed.ok || !sdata?.signedURL) {
    if (signed.status === 400 || signed.status === 404) return json(req, { error: "Dosya bulunamadı ya da süresi doldu." }, 404);
    console.error("object/sign", signed.status, sdata);
    return json(req, { error: "İndirme adresi alınamadı." }, 502);
  }
  // ?download=<ad>: Storage dosyayı "attachment" olarak, bu adla verir
  const path = `/storage/v1${sdata.signedURL}&download=${encodeURIComponent(r.name ?? "dosya")}`;
  return json(req, { path, name: r.name }, 200);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: {
        ...cors(req),
        "Access-Control-Allow-Methods": "POST,OPTIONS",
        "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
        "Access-Control-Max-Age": "86400",
      },
    });
  }
  if (!KEY) return json(req, { error: "Sunucu ayarı eksik." }, 500);

  // Yol, ağ geçidine göre "/files/..." ya da "/functions/v1/files/..." gelebilir
  const pathname = new URL(req.url).pathname;
  if (req.method === "POST" && /\/files\/upload\/?$/.test(pathname)) return upload(req);
  const m = pathname.match(/\/files\/([^/]+)\/download\/?$/);
  if (req.method === "POST" && m && UUID.test(m[1])) return download(req, m[1].toLowerCase());
  return json(req, { error: "not found" }, 404);
});
