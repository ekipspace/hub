/* Kelime bulutu ve soru metinleri için ortak temizlik */
export const MAX_WORD = 30;
export const MAX_QUESTION = 240;
export const MAX_NAME = 24;

export function cleanText(s, max) {
  return String(s || "").replace(/\s+/g, " ").trim().slice(0, max);
}

export function wordKey(s) {
  return cleanText(s, MAX_WORD).toLocaleLowerCase("tr");
}

/* { pid: [kelime...] } → [{ text, count }] sık olandan seyreğe. Görünen biçim ilk yazılanınki. */
export function tally(byPlayer) {
  const map = new Map();
  for (const list of Object.values(byPlayer || {})) {
    for (const w of list) {
      const k = wordKey(w);
      if (!k) continue;
      const e = map.get(k);
      if (e) e.count++;
      else map.set(k, { key: k, text: cleanText(w, MAX_WORD), count: 1 });
    }
  }
  return [...map.values()].sort((a, b) => b.count - a.count || a.text.localeCompare(b.text, "tr"));
}
