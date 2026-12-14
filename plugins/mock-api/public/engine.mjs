/* Mock API'nin veri üreticisi ve şablon motoru. Saf JavaScript: dosya sistemi, ağ ya da
   çalışma ortamına özgü bir şey kullanmaz (yalnızca standart `crypto`). Üç yerde aynı kod çalışır:
     - Node backend'i          plugins/mock-api/server.js
     - panel (statik kopyada)  plugins/mock-api/public/index.html, tarayıcıda modül olarak
     - Supabase Edge Function  supabase/functions/mock/engine.mjs (bu dosyanın kopyası)
   Kopya elle düzenlenmez: `node scripts/sync-mock-engine.js` yazar, `--check` farkı yakalar. */

/* ---------- Şablon + alan generator kütüphanesi ----------
   body içinde {{ }} ifadeleri desteklenir (renderTemplate) VEYA alan şeması verilir (generateRow).
   Şema alan tipleri: name, surname, fullname, email, phone, tckn, birthdate, int, money,
   percent, word, sentence, paragraph, enum, bool, city, uuid, ip, date, timestamp, avatar.
   Her tipin ürettiği değerler Türkçe odaklı ve VPN/iç ağ uyumlu (dış URL üretmez). */

const NAMES = ["Ahmet", "Ayşe", "Mehmet", "Fatma", "Mustafa", "Zeynep", "Emre", "Elif", "Burak", "Merve", "Can", "Deniz", "Kerem", "Selin", "Yusuf", "Ece", "Onur", "Buse", "Barış", "Nur"];
const SURNAMES = ["Yılmaz", "Kaya", "Demir", "Şahin", "Çelik", "Yıldız", "Yıldırım", "Öztürk", "Aydın", "Özdemir", "Arslan", "Doğan", "Kılıç", "Aslan", "Çetin", "Kara", "Koç", "Kurt", "Özkan", "Şimşek"];
const CITIES = ["Adana", "Adıyaman", "Afyonkarahisar", "Ankara", "Antalya", "Aydın", "Balıkesir", "Bursa", "Çanakkale", "Denizli", "Diyarbakır", "Edirne", "Erzurum", "Eskişehir", "Gaziantep", "Hatay", "İstanbul", "İzmir", "Kayseri", "Kocaeli", "Konya", "Malatya", "Manisa", "Mardin", "Mersin", "Muğla", "Nevşehir", "Niğde", "Ordu", "Rize", "Sakarya", "Samsun", "Sivas", "Tekirdağ", "Trabzon", "Şanlıurfa", "Van", "Yozgat", "Zonguldak"];
const LOREM_WORDS = ["lorem", "ipsum", "dolor", "sit", "amet", "consectetur", "adipiscing", "elit", "sed", "do", "eiusmod", "tempor", "incididunt", "ut", "labore", "et", "dolore", "magna", "aliqua", "enim", "ad", "minim", "veniam", "quis", "nostrud", "exercitation", "ullamco", "laboris", "nisi", "aliquip", "ex", "ea", "commodo", "consequat", "duis", "aute", "irure", "in", "reprehenderit", "voluptate", "velit", "esse", "cillum", "eu", "fugiat", "nulla", "pariatur", "excepteur", "sint", "occaecat", "cupidatat", "non", "proident", "sunt", "culpa", "qui", "officia", "deserunt", "mollit", "anim", "id", "est", "laborum"];
const AVATAR_EMOJIS = [" 😀", "😎", "🤓", "👩‍💻", "👨‍💻", "🧑‍🎨", "👩‍🔬", "👨‍🍳", "🙋", "🧑‍🚀", "🐻", "🦊", "🐧", "🦉", "🐙", "🌟"];

const rnd = (arr) => arr[Math.floor(Math.random() * arr.length)];
const rndInt = (min, max) => min + Math.floor(Math.random() * (max - min + 1));

/* Geçerli TC Kimlik No üretimi (11 hane: ilk hane 1-9, son hane çift kuralı,
   10. hane checksum'ı her iki parça için) */
function genTckn() {
  const d = [rndInt(1, 9)];
  for (let i = 1; i < 9; i++) d.push(rndInt(0, 9));
  const oddSum = d[0] + d[2] + d[4] + d[6] + d[8];
  const evenSum = d[1] + d[3] + d[5] + d[7];
  d.push((oddSum * 7 - evenSum) % 10);
  d.push((oddSum + evenSum + d[9]) % 10);
  return d.join("");
}

function genEmail(name, surname) {
  const domains = ["gmail.com", "hotmail.com", "outlook.com", "yandex.com", "ornek.com.tr", "firma.com.tr"];
  const styles = [
    `${name}.${surname}`.toLowerCase().replace(/[çğıöşü]/g, (c) => ({ ç: "c", ğ: "g", ı: "i", ö: "o", ş: "s", ü: "u" }[c] || c)),
    `${name[0]}${surname}`.toLowerCase().replace(/[çğıöşü]/g, (c) => ({ ç: "c", ğ: "g", ı: "i", ö: "o", ş: "s", ü: "u" }[c] || c)),
    `${name.toLowerCase().replace(/[çğıöşü]/g, (c) => ({ ç: "c", ğ: "g", ı: "i", ö: "o", ş: "s", ü: "u" }[c] || c))}${rndInt(1, 999)}`,
  ];
  return `${rnd(styles)}@${rnd(domains)}`;
}

function genPhone() {
  const op = rnd(["501", "505", "506", "507", "521", "522", "523", "524", "530", "531", "532", "533", "534", "535", "536", "537", "538", "539", "540", "541", "542", "543", "544", "545", "546", "547", "548", "549"]);
  return `+90 ${op} ${rndInt(100, 999)} ${rndInt(10, 99)} ${rndInt(10, 99)}`;
}

function genMoney(min = 10, max = 100000) {
  const v = (min + Math.random() * (max - min)).toFixed(2);
  return `${Number(v).toLocaleString("tr-TR")} ₺`;
}

function genWord() {
  return rnd(LOREM_WORDS);
}
function genSentence(words = 8) {
  const s = Array.from({ length: words }, genWord).join(" ");
  return s[0].toUpperCase() + s.slice(1) + ".";
}
function genParagraph(sentences = 3) {
  return Array.from({ length: sentences }, () => genSentence()).join(" ");
}

/* Alan tipi -> değer üretici.
   opts: { min, max, values (enum), from, to (tarih) } */
export function genValue(type, opts = {}, ctx = {}) {
  switch (type) {
    // {{id}}: panelin ve varsayılan body'nin önerdiği şablon; kısa rastgele kimlik
    case "id": return crypto.randomUUID().slice(0, 8);
    case "name": return ctx._name || (ctx._name = rnd(NAMES));
    case "surname": return ctx._surname || (ctx._surname = rnd(SURNAMES));
    case "fullname": {
      const n = ctx._name || (ctx._name = rnd(NAMES));
      const s = ctx._surname || (ctx._surname = rnd(SURNAMES));
      return `${n} ${s}`;
    }
    case "email": return genEmail(
      ctx._name || (ctx._name = rnd(NAMES)),
      ctx._surname || (ctx._surname = rnd(SURNAMES))
    );
    case "phone": return genPhone();
    case "tckn": return genTckn();
    case "birthdate": {
      const y = rndInt(1950, 2005), m = rndInt(1, 12), d = rndInt(1, 28);
      return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    }
    case "int": return rndInt(opts.min ?? 1, opts.max ?? 100);
    case "money": return genMoney(opts.min, opts.max);
    case "percent": return `${rndInt(0, 100)}%`;
    case "word": return genWord();
    case "sentence": return genSentence(opts.words);
    case "paragraph": return genParagraph(opts.sentences);
    case "enum": {
      if (!Array.isArray(opts.values) || !opts.values.length) return null;
      return rnd(opts.values);
    }
    case "bool": return Math.random() > 0.5;
    case "city": return rnd(CITIES);
    case "uuid": return crypto.randomUUID();
    case "ip": return `${rndInt(10, 223)}.${rndInt(0, 255)}.${rndInt(0, 255)}.${rndInt(1, 254)}`;
    case "date": {
      const from = opts.from ? new Date(opts.from).getTime() : Date.now() - 365 * 864e5;
      const to = opts.to ? new Date(opts.to).getTime() : Date.now();
      return new Date(from + Math.random() * (to - from)).toISOString().slice(0, 10);
    }
    case "timestamp": return new Date().toISOString();
    case "avatar": return rnd(AVATAR_EMOJIS).trim();
    case "given": return opts.value !== undefined ? String(opts.value) : null;
    default: return null;
  }
}

/* Şema -> satır üretimi.
   schema: { "alanAdı": { type: "email" }, "puan": { type: "int", min: 0, max: 10 }, ... }
   ctx aynı satırdaki alanlar arasında tutarlılık sağlar (ad+soyad+email aynı kişi). */
export function generateRow(schema) {
  const ctx = {};
  const row = {};
  for (const [key, def] of Object.entries(schema)) {
    row[key] = genValue(def.type, def, ctx);
  }
  return row;
}

/* Şema -> mevcut {{ }} şablon diline çevirme (endpoint body'si için):
   { "ad": {type:"name"} }  ->  '{ "ad": "{{name}}" }'
   enum: values listesi şablona gömülemez; generateRow kullanmak gerekir. */
export function schemaToTemplate(schema) {
  const parts = [];
  for (const [key, def] of Object.entries(schema)) {
    const raw = def.type === "int" ? genValueTemplate(def) : `{{${def.type}}}`;
    if (typeof genValue(def.type, def, {}) === "string") parts.push(`"${key}": "${raw}"`);
    else parts.push(`"${key}": ${raw}`);
  }
  return `{ ${parts.join(", ")} }`;
}
function genValueTemplate(def) {
  if (def.min !== undefined || def.max !== undefined) return `{{int ${def.min ?? 1}-${def.max ?? 100}}}`;
  return "{{int 1-100}}";
}

/* ---------- Eski renderTemplate ({{ }} ifadeleri) - geriye dönük uyumluluk ---------- */
export function renderTemplate(body) {
  return body.replace(/\{\{\s*(\w+)\s*(?:(\d+)-(\d+))?\s*\}\}/g, (_, fn, a, b) => {
    // eski yerleşikler + yeni generator tipleri (argümansız kullanılabilenler)
    const val = genValue(fn, { min: a ? parseInt(a, 10) : undefined, max: b ? parseInt(b, 10) : undefined, values: null }, {});
    if (val === null) {
      // wrap edilemeyenler (enum gibi) boş dönmek yerine tip adını bırak
      return fn === "int" ? String(rndInt(parseInt(a || "1", 10), parseInt(b || "100", 10))) : "";
    }
    return typeof val === "string" ? val : JSON.stringify(val);
  });
}

/* Dizi çoğaltma: body JSON array ve elemanı {{xN}} ile bitiyorsa N kopya üret.
   Tek-nesne şablonunda {{int ...}} gibi tırnaksız ifadeler JSON.parse'i bozduğu
   için önce şablon işlenir, sonuç JSON olduysa pretty-print edilir. */
export function renderBody(raw) {
  // 1) dizi-şablonu biçimi: ["<dize>{{xN}}"]
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length === 1 && typeof parsed[0] === "string" && /\{\{x(\d+)\}\}$/.test(parsed[0])) {
      const m = parsed[0].match(/\{\{x(\d+)\}\}$/);
      const n = parseInt(m[1], 10);
      const tmpl = parsed[0].replace(/\{\{x(\d+)\}\}$/, "");
      const arr = [];
      for (let i = 0; i < n; i++) arr.push(JSON.parse(renderTemplate(tmpl)));
      return JSON.stringify(arr, null, 2);
    }
  } catch { /* dizi-şablonu değil - devam */ }

  // 2) tek-nesne/serbest metin: şablon işaretlerini üret, sonra JSON'laştır
  const rendered = renderTemplate(raw);
  try {
    return JSON.stringify(JSON.parse(rendered), null, 2);
  } catch {
    return rendered; // JSON değilse olduğu gibi (plain text mock'lar için)
  }
}

/* ---------- Panelin ve API'nin ortak işleri ---------- */

/* Alan tipi kataloğu (panelin seçim kutusu bunu çizer) */
export const FIELD_TYPES = [
  { type: "name", label: "Ad", group: "Kişi" },
  { type: "surname", label: "Soyad", group: "Kişi" },
  { type: "fullname", label: "Ad Soyad", group: "Kişi" },
  { type: "email", label: "E-posta", group: "Kişi" },
  { type: "phone", label: "Telefon (+90)", group: "Kişi" },
  { type: "tckn", label: "TC Kimlik No (geçerli)", group: "Kişi" },
  { type: "birthdate", label: "Doğum tarihi", group: "Kişi" },
  { type: "int", label: "Sayı (aralık)", group: "Sayı" },
  { type: "money", label: "Para (₺)", group: "Sayı" },
  { type: "percent", label: "Yüzde", group: "Sayı" },
  { type: "word", label: "Kelime", group: "Metin" },
  { type: "sentence", label: "Cümle", group: "Metin" },
  { type: "paragraph", label: "Paragraf", group: "Metin" },
  { type: "given", label: "Sabit değer", group: "Metin" },
  { type: "enum", label: "Seçim listesi", group: "Metin" },
  { type: "bool", label: "Doğru/Yanlış", group: "Diğer" },
  { type: "city", label: "Şehir (TR)", group: "Konum" },
  { type: "uuid", label: "UUID", group: "Teknik" },
  { type: "ip", label: "IP adresi", group: "Teknik" },
  { type: "date", label: "Tarih (aralık)", group: "Teknik" },
  { type: "timestamp", label: "Timestamp (ISO)", group: "Teknik" },
  { type: "avatar", label: "Avatar (emoji)", group: "Diğer" },
];

/* Şemadan veri üretir. count 1-1000 arasına çekilir; format "json" | "csv" | "ndjson".
   Dönen: { text, type } (type: Content-Type). Şema boşsa hata fırlatır. */
export function generate(schema, count, format) {
  if (!schema || !Object.keys(schema).length) throw new Error("şema boş olamaz");
  const n = Math.min(Math.max(Number(count) || 1, 1), 1000);
  const rows = Array.from({ length: n }, () => generateRow(schema));

  if (format === "csv") {
    const keys = Object.keys(schema);
    const csvEsc = (v) => {
      const s = v === null || v === undefined ? "" : String(v);
      return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const text = [keys.join(","), ...rows.map((r) => keys.map((k) => csvEsc(r[k])).join(","))].join("\n");
    return { text, type: "text/csv; charset=utf-8" };
  }
  if (format === "ndjson") {
    return { text: rows.map((r) => JSON.stringify(r)).join("\n"), type: "text/plain; charset=utf-8" };
  }
  return { text: JSON.stringify(rows, null, 2), type: "application/json" };
}

/* Şemayı endpoint body şablonuna çevirir. enum/given gibi şablona sığmayan tipler için uyarı
   döner (yine de çevrilir, o alanlar null düşer). Şema boşsa hata fırlatır. */
export function templateFromSchema(schema) {
  if (!schema || !Object.keys(schema).length) throw new Error("şema boş olamaz");
  const unsupported = Object.entries(schema)
    .filter(([, d]) => ["enum", "given"].includes(d.type))
    .map(([k]) => k);
  return {
    template: schemaToTemplate(schema),
    warning: unsupported.length
      ? `Şu alanlar şablonda üretilemez (endpoint yanlış değer döner): ${unsupported.join(", ")}. Bu alanlar için Mock data üreticinin çıktısını kullan.`
      : null,
  };
}

/* Bir mock'un yanıt gövdesi: şablon işlenir; sonuç JSON ise Content-Type JSON olur. */
export function renderResponse(body) {
  const text = renderBody(body);
  let isJson = true;
  try { JSON.parse(text); } catch { isJson = false; }
  return { text, type: isJson ? "application/json; charset=utf-8" : "text/plain; charset=utf-8" };
}
