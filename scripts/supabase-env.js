/* Derleme ortamındaki Supabase ayarını okur ve doğrular. build-pages.js (ortak ayar
   dosyası) ve build-plugins.js (ayarı derlemeye gömen pluginler) aynı kuralı kullanır:
     SUPABASE_URL              https://<proje>.supabase.co
     SUPABASE_PUBLISHABLE_KEY  sb_publishable_... (ya da eski "anon" anahtarı)
   İkisi de tarayıcıya gider ve gizli değildir; veriyi veritabanındaki kurallar korur.
   Gizli anahtar (sb_secret_..., service_role) verilirse derleme durur.
   Değişkenler yoksa null döner. */
function supabaseConfig(env = process.env) {
  const url = (env.SUPABASE_URL || "").trim().replace(/\/+$/, "");
  const key = (env.SUPABASE_PUBLISHABLE_KEY || "").trim();
  if (!url && !key) return null;
  if (!url || !key) throw new Error("SUPABASE_URL ve SUPABASE_PUBLISHABLE_KEY birlikte verilmeli");
  if (!/^https?:\/\/[^/\s]+$/.test(url)) throw new Error(`SUPABASE_URL geçersiz: ${url}`);
  let role = "";
  try {
    role = JSON.parse(Buffer.from(key.split(".")[1], "base64url").toString("utf8")).role || "";
  } catch {
    // JWT değil: yeni biçimli anahtar
  }
  if (key.startsWith("sb_secret_") || role === "service_role") {
    throw new Error("SUPABASE_PUBLISHABLE_KEY gizli bir anahtar içeriyor; yayınlanabilir (publishable/anon) anahtarı ver");
  }
  return { url, key };
}

module.exports = { supabaseConfig };
