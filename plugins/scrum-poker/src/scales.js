/* Kart desteleri ve oylama istatistikleri. Desteler yalnızca burada tanımlıdır; sunucu
   (server.js, Supabase) odayla birlikte kartları saklar ve yalnızca biçimi denetler. */

export const BREAK = "mola"; // "Molaya ihtiyacım var" kartı: çay bardağı ikonuyla gösterilir
export const UNSURE = "?";

export const SCALES = [
  {
    id: "fibonacci",
    name: "Fibonacci",
    hint: "Klasik story point dizisi",
    cards: ["0", "1", "2", "3", "5", "8", "13", "21", "34", "55", "89", UNSURE, BREAK],
  },
  {
    id: "modified",
    name: "Değiştirilmiş Fibonacci",
    hint: "Büyük işlerde yuvarlak sayılar",
    cards: ["0", "½", "1", "2", "3", "5", "8", "13", "20", "40", "100", UNSURE, BREAK],
  },
  {
    id: "tshirt",
    name: "T-shirt",
    hint: "Sayı yerine beden: hızlı kaba tahmin",
    cards: ["XS", "S", "M", "L", "XL", "XXL", UNSURE, BREAK],
  },
  {
    id: "powers",
    name: "2'nin kuvvetleri",
    hint: "Her adım bir öncekinin iki katı",
    cards: ["0", "1", "2", "4", "8", "16", "32", "64", UNSURE, BREAK],
  },
  {
    id: "days",
    name: "Gün",
    hint: "Doğrudan iş günü tahmini",
    cards: ["½", "1", "2", "3", "4", "5", "8", "10", UNSURE, BREAK],
  },
];

/* Özel deste: virgül ya da boşlukla ayrılmış kartlar. "?" ve mola kartı istenirse eklenir. */
export function customScale(text, { unsure = true, brk = true } = {}) {
  const cards = [];
  for (const raw of String(text || "").split(/[,;\s]+/)) {
    const c = raw.trim().slice(0, 6);
    if (c && !cards.includes(c) && c !== UNSURE && c.toLowerCase() !== BREAK) cards.push(c);
  }
  if (unsure) cards.push(UNSURE);
  if (brk) cards.push(BREAK);
  return { id: "custom", name: "Özel deste", cards: cards.slice(0, 20) };
}

export function isSpecial(value) {
  return value === UNSURE || value === BREAK;
}

export function numeric(value) {
  if (value === "½") return 0.5;
  if (!/^\d+(?:[.,]\d+)?$/.test(String(value))) return null;
  return Number(String(value).replace(",", "."));
}

export function fmt(n) {
  if (n == null || Number.isNaN(n)) return "–";
  const r = Math.round(n * 10) / 10;
  return String(r).replace(".", ",");
}

/* Açılan oylardan özet: dağılım (deste sırasıyla), sayısal destede ortalama/medyan,
   uzlaşı oranı, öneri ve oyların ne kadar dağıldığı. "?" ve mola hesaba katılmaz. */
export function summarize(votes, cards) {
  const counted = votes.filter((v) => v.value != null && !isSpecial(v.value));
  const byValue = new Map();
  for (const v of votes) {
    if (v.value == null) continue;
    if (!byValue.has(v.value)) byValue.set(v.value, []);
    byValue.get(v.value).push(v.name);
  }
  const order = (x) => {
    const i = cards.indexOf(x);
    return i === -1 ? 999 : i;
  };
  const distribution = [...byValue.entries()]
    .map(([value, names]) => ({ value, names, count: names.length }))
    .sort((a, b) => order(a.value) - order(b.value));

  const nums = counted.map((v) => numeric(v.value));
  const allNumeric = counted.length > 0 && nums.every((n) => n != null);
  let avg = null;
  let median = null;
  let min = null;
  let max = null;
  if (allNumeric) {
    const sorted = [...nums].sort((a, b) => a - b);
    avg = sorted.reduce((a, b) => a + b, 0) / sorted.length;
    const mid = Math.floor(sorted.length / 2);
    median = sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
    min = sorted[0];
    max = sorted[sorted.length - 1];
  }

  const countedDist = distribution.filter((d) => !isSpecial(d.value));
  const top = countedDist.reduce((best, d) => (!best || d.count > best.count || (d.count === best.count && order(d.value) > order(best.value)) ? d : best), null);
  const consensus = counted.length >= 2 && countedDist.length === 1;
  const agreement = counted.length ? Math.round(((top ? top.count : 0) / counted.length) * 100) : 0;

  // Öneri: uzlaşı varsa o kart; sayısal destede ortalamaya eşit ya da ondan büyük ilk kart;
  // değilse en çok oy alan (eşitlikte büyük olan).
  let suggestion = top ? top.value : null;
  if (!consensus && allNumeric) {
    const numericCards = cards.filter((c) => numeric(c) != null).sort((a, b) => numeric(a) - numeric(b));
    suggestion = numericCards.find((c) => numeric(c) >= avg - 1e-9) || suggestion;
  }

  // En düşük ve en yüksek oy destede 3 ya da daha fazla basamak uzaksa konuşmaya değer
  const idx = counted.map((v) => order(v.value));
  const spread = idx.length ? Math.max(...idx) - Math.min(...idx) : 0;
  const lowest = countedDist[0];
  const highest = countedDist[countedDist.length - 1];

  return {
    distribution,
    counted: counted.length,
    unsure: votes.filter((v) => v.value === UNSURE).length,
    breaks: votes.filter((v) => v.value === BREAK).length,
    allNumeric,
    avg,
    median,
    min,
    max,
    consensus,
    agreement,
    suggestion,
    wide: spread >= 3 && countedDist.length > 1,
    lowest,
    highest,
  };
}

/* Tamamlanan taskların toplam puanı (yalnızca sayısal tahminler) */
export function totalPoints(tasks) {
  let sum = 0;
  let any = false;
  for (const t of tasks) {
    if (t.status !== "done") continue;
    const n = numeric(t.estimate);
    if (n != null) {
      sum += n;
      any = true;
    }
  }
  return any ? sum : null;
}
