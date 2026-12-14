/* E2E: File Drop'un Supabase tarafı (files Edge Function + file_drop_* fonksiyonları + Storage).
   Tarayıcının yaptığı istekleri birebir yapar: bilet al → dosyayı imzalı yolla Storage'a yükle →
   bilgi → parola denemeleri → imzalı indirme. Ayrıca erişim denetimini (tablo, gizli fonksiyonlar,
   bucket), boyut sınırını, kotayı ve temizliği dener.

   Yalnızca LOKAL yığında çalışır: süreleri ilerletmek için veritabanına docker exec ile psql atar
   ve kotayı doldurur. Önce:  npx supabase@3.6.0 start
   Kullanım:                  node scripts/e2e-file-drop.js
   SUPABASE_URL ve SUPABASE_PUBLISHABLE_KEY verilmezse `supabase status`'tan okunur.
   Test kendi açtığı paylaşımları sonunda siler (kota tekrar tekrar koşuda dolmasın). Lokal yığını
   tümüyle sıfırlamak için: npx supabase@3.6.0 db reset */

const crypto = require("crypto");
const { execFileSync } = require("child_process");
const path = require("path");

const ROOT = path.resolve(__dirname, "..");
/* supabase/config.jsonc "project_id": "hub" → veritabanı konteyneri */
const DB_CONTAINER = "supabase_db_hub";

function localConfig() {
  let url = process.env.SUPABASE_URL;
  let key = process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) {
    const out = execFileSync("npx", ["--yes", "supabase@3.6.0", "status", "-o", "env"], { cwd: ROOT, encoding: "utf8" });
    const env = Object.fromEntries(out.split("\n").map((l) => l.match(/^([A-Z_]+)="?(.*?)"?$/)).filter(Boolean).map((m) => [m[1], m[2]]));
    url = url || env.API_URL;
    key = key || env.PUBLISHABLE_KEY || env.ANON_KEY;
  }
  url = String(url || "").replace(/\/+$/, "");
  if (!/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(url)) {
    throw new Error(`Bu test yalnızca lokal yığında çalışır (SUPABASE_URL: ${url || "yok"})`);
  }
  if (!key) throw new Error("Yayınlanabilir anahtar bulunamadı; `npx supabase@3.6.0 start` çalışıyor mu?");
  return { url, key };
}

const { url: URL_, key: KEY } = localConfig();
const H = { apikey: KEY, Authorization: `Bearer ${KEY}` };
const JH = { ...H, "Content-Type": "application/json" };
const MB = 1024 * 1024;

let failed = 0;
function check(label, ok, extra = "") {
  if (!ok) failed++;
  console.log(`${ok ? "OK  " : "FAIL"} ${label}${extra ? `  (${extra})` : ""}`);
}
const sha = (buf) => crypto.createHash("sha256").update(buf).digest("hex");
const psql = (sql) => execFileSync("docker", ["exec", DB_CONTAINER, "psql", "-U", "postgres", "-tAc", sql], { encoding: "utf8" }).trim();
const uuid = (s) => {
  if (!/^[0-9a-f-]{36}$/.test(s)) throw new Error(`beklenmeyen kimlik: ${s}`);
  return s;
};

async function jfetch(url, opts) {
  const res = await fetch(url, opts);
  const text = await res.text();
  let data = text;
  try { data = JSON.parse(text); } catch { /* JSON değil */ }
  return { status: res.status, data, headers: res.headers };
}

/* Testin açtığı paylaşımlar: sonunda süreleri doldurulup temizliğe bırakılır */
const created = new Set();

/* Tarayıcıdaki uploadFile() ile aynı iki adım */
async function upload(name, bytes, password, declaredSize = bytes.length) {
  const ticket = await jfetch(`${URL_}/functions/v1/files/upload`, {
    method: "POST", headers: JH,
    body: JSON.stringify({ name, size: declaredSize, mime: "application/octet-stream", password }),
  });
  if (ticket.status !== 200) return { ticket };
  created.add(uuid(ticket.data.id));
  const form = new FormData();
  form.append("cacheControl", "3600");
  form.append("", new Blob([bytes]), name);
  const put = await jfetch(`${URL_}${ticket.data.uploadPath}`, { method: "PUT", headers: { ...H, "x-upsert": "false" }, body: form });
  return { ticket, put, id: uuid(ticket.data.id) };
}
const info = (id) => jfetch(`${URL_}/rest/v1/rpc/file_drop_info`, { method: "POST", headers: JH, body: JSON.stringify({ p_id: id }) });
const download = (id, password) => jfetch(`${URL_}/functions/v1/files/${id}/download`, { method: "POST", headers: JH, body: JSON.stringify({ password }) });
const trigger = () => upload("tetik.bin", crypto.randomBytes(10), "abcd1234"); // her yükleme temizliği tetikler
const rows = (where) => psql(`select count(*) from public.file_drops where ${where}`);
const expire = (ids) => ids.length && psql(`update public.file_drops set expires_at = now() - interval '1 minute' where id in (${ids.map((id) => `'${uuid(id)}'`).join(",")})`);
const objects = (name) => psql(`select count(*) from storage.objects where bucket_id = 'file-drop' and name = '${name}'`);

async function main() {
  console.log(`File Drop E2E → ${URL_}\n`);
  /* Önceki koşulardan kalan kota satırları testi bozmasın */
  psql("delete from public.file_drops where name = 'e2e-kota'");

  // ---------- 1. yükle → bilgi → yanlış parola → kilit ----------
  const bytes = crypto.randomBytes(3_000_000);
  const a = await upload("Toplantı notları.pdf", bytes, "dogru-sifre");
  check("yükleme bileti (Edge Function)", a.ticket.status === 200, a.ticket.status === 200 ? "" : JSON.stringify(a.ticket.data));
  check("dosya Storage'a imzalı yolla yüklendi", a.put && a.put.status === 200, a.put && String(a.put.status));
  const inf = await info(a.id);
  check("file_drop_info: ad, boyut, bitiş", inf.status === 200 && inf.data && inf.data.name === "Toplantı notları.pdf" && inf.data.size === bytes.length, JSON.stringify(inf.data));
  const statuses = [];
  for (let i = 0; i < 6; i++) statuses.push((await download(a.id, "yanlis")).status);
  check("5 yanlış parola 401, 6. deneme 429", statuses.join(",") === "401,401,401,401,401,429", statuses.join(","));
  const locked = await download(a.id, "dogru-sifre");
  check("kilitliyken doğru parola da 429", locked.status === 429, `Retry-After ${locked.headers.get("retry-after")}`);

  // ---------- 2. doğru parola → imzalı indirme, içerik aynı ----------
  const b = await upload("Çeyrek raporu ğüşiöç.bin", bytes, "parola-123");
  const wrong = await download(b.id, "x");
  check("yanlış parola mesajı kalan hakkı söyler", wrong.status === 401 && /4 deneme/.test(wrong.data.error), wrong.data.error);
  const ok = await download(b.id, "parola-123");
  check("doğru parola → göreli indirme yolu", ok.status === 200 && String(ok.data.path).startsWith("/storage/v1/"), String(ok.status));
  const dl = await fetch(`${URL_}${ok.data.path}`);
  const got = Buffer.from(await dl.arrayBuffer());
  check("indirilen dosyanın SHA-256'sı aynı", dl.status === 200 && sha(got) === sha(bytes), `${got.length} bayt`);
  check("Content-Disposition: attachment", /attachment/i.test(dl.headers.get("content-disposition") || ""), dl.headers.get("content-disposition"));

  // ---------- 3. erişim denetimi ----------
  const pathB = psql(`select storage_path from public.file_drops where id = '${b.id}'`);
  const t1 = await jfetch(`${URL_}/rest/v1/file_drops?select=*`, { headers: H });
  check("tabloya doğrudan erişim kapalı", t1.status >= 400, String(t1.status));
  for (const [fn, args] of [
    ["file_drop_create", { p_name: "x", p_size: 1, p_mime: "x", p_password: "abcd" }],
    ["file_drop_check", { p_id: b.id, p_password: "parola-123" }],
    ["file_drop_expired", { p_limit: 5 }],
    ["file_drop_forget", { p_ids: [b.id] }],
  ]) {
    const r = await jfetch(`${URL_}/rest/v1/rpc/${fn}`, { method: "POST", headers: JH, body: JSON.stringify(args) });
    check(`${fn} yayınlanabilir anahtarla çağrılamaz`, r.status >= 400, String(r.status));
  }
  check("bucket'tan anahtarla doğrudan indirme kapalı", (await fetch(`${URL_}/storage/v1/object/file-drop/${pathB}`, { headers: H })).status >= 400);
  check("bucket herkese açık değil", (await fetch(`${URL_}/storage/v1/object/public/file-drop/${pathB}`)).status >= 400);
  const list = await jfetch(`${URL_}/storage/v1/object/list/file-drop`, { method: "POST", headers: JH, body: JSON.stringify({ prefix: "", limit: 10 }) });
  check("bucket listelenemez", list.status >= 400 || (Array.isArray(list.data) && list.data.length === 0), String(list.status));
  const direct = await fetch(`${URL_}/storage/v1/object/file-drop/izinsiz.bin`, { method: "POST", headers: { ...H, "Content-Type": "application/octet-stream" }, body: Buffer.from("x") });
  check("bucket'a anahtarla doğrudan yükleme kapalı", direct.status >= 400, String(direct.status));
  const shortPw = await jfetch(`${URL_}/functions/v1/files/upload`, { method: "POST", headers: JH, body: JSON.stringify({ name: "x", size: 10, password: "12" }) });
  check("kısa parola reddedilir", shortPw.status === 400, String(shortPw.status));

  // ---------- 4. boyut sınırı ----------
  const big = await jfetch(`${URL_}/functions/v1/files/upload`, { method: "POST", headers: JH, body: JSON.stringify({ name: "big.bin", size: 51 * MB, mime: "x", password: "abcd1234" }) });
  check("51 MB beyanı 413", big.status === 413, String(big.status));
  const liar = await upload("yalanci.bin", crypto.randomBytes(51 * MB), "abcd1234", 10);
  check("küçük beyan + 51 MB gövde: Storage reddeder", liar.put && liar.put.status >= 400, liar.put && String(liar.put.status));
  check("yüklenemeyen dosyanın bilgisi görünmez", (await info(liar.id)).data === null);
  const max = crypto.randomBytes(50 * MB);
  const m = await upload("tam50.bin", max, "abcd1234");
  check("tam 50 MB yüklenir", m.put && m.put.status === 200, m.put && String(m.put.status));
  const mOk = await download(m.id, "abcd1234");
  const mGot = Buffer.from(await (await fetch(`${URL_}${mOk.data.path}`)).arrayBuffer());
  check("tam 50 MB aynı iner", sha(mGot) === sha(max), `${mGot.length} bayt`);

  // ---------- 5. süre dolumu ve temizlik ----------
  psql(`update public.file_drops set expires_at = now() - interval '1 minute' where id = '${b.id}'`);
  check("süresi dolan dosyanın bilgisi görünmez", (await info(b.id)).data === null);
  check("süresi dolan dosya indirilemez (404)", (await download(b.id, "parola-123")).status === 404);
  await trigger();
  check("temizlik: süresi dolan satır silindi", rows(`id = '${b.id}'`) === "0");
  check("temizlik: Storage nesnesi silindi", objects(pathB) === "0");

  psql(`update public.file_drops set created_at = now() - interval '2 hours' where id = '${liar.id}'`);
  await trigger();
  check("yüklenmemiş satır 3 saat dolmadan kalır (imzalı adres 2 saat geçerli)", rows(`id = '${liar.id}'`) === "1");
  psql(`update public.file_drops set created_at = now() - interval '4 hours' where id = '${liar.id}'`);
  await trigger();
  check("3 saatte yüklenmemiş satır silinir", rows(`id = '${liar.id}'`) === "0");

  const o = await upload("sahipsiz.bin", crypto.randomBytes(1000), "abcd1234");
  const pathO = psql(`select storage_path from public.file_drops where id = '${o.id}'`);
  psql(`delete from public.file_drops where id = '${o.id}'`);
  await trigger();
  check("yeni sahipsiz nesne hemen silinmez", objects(pathO) === "1");
  psql(`update storage.objects set created_at = now() - interval '2 hours' where bucket_id = 'file-drop' and name = '${pathO}'`);
  await trigger();
  check("1 saatlik sahipsiz nesne silinir", objects(pathO) === "0");

  // ---------- 6. kota: yüklenmemiş paylaşım 50 MB sayılır, toplam 900 MB'ı aşamaz ----------
  psql(`insert into public.file_drops (name, size, password_hash, storage_path)
        select 'e2e-kota', 1, 'x', 'e2e-kota-' || g from generate_series(1, 18) g`);
  const full = await jfetch(`${URL_}/functions/v1/files/upload`, { method: "POST", headers: JH, body: JSON.stringify({ name: "x.bin", size: 10, mime: "x", password: "abcd1234" }) });
  check("kota dolunca yeni yükleme 507 (beyan 10 bayt olsa da)", full.status === 507, String(full.status));
  psql("delete from public.file_drops where name = 'e2e-kota'");
  const after = await jfetch(`${URL_}/functions/v1/files/upload`, { method: "POST", headers: JH, body: JSON.stringify({ name: "x.bin", size: 10, mime: "x", password: "abcd1234" }) });
  check("kota boşalınca yükleme yeniden açılır", after.status === 200, String(after.status));
  if (after.status === 200) created.add(uuid(after.data.id));

  // ---------- 7. testin bıraktıklarını temizle ----------
  const mine = [...created];
  expire(mine);
  const last = await trigger(); // temizlik, kendi satırını açmadan önce çalışır
  const leftover = mine.filter((id) => rows(`id = '${id}'`) !== "0");
  check("testin açtığı paylaşımlar silindi", leftover.length === 0, leftover.length ? `${leftover.length} kaldı` : "");
  if (last.id) expire([last.id]); // 10 baytlık son satır bir sonraki yüklemede silinir

  console.log(failed ? `\n${failed} kontrol başarısız` : "\nTüm kontroller geçti");
  process.exit(failed ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
