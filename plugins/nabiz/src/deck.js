/* Oturum içeriği (deste): sunum öncesi hazırlanan etkinlik listesi. Tarayıcıda saklanır. */
import { makeId, readJson, writeJson } from "./base";

export const DECK_KEY = "nabiz-deck-v1";

export const TYPES = {
  poll: { label: "Anket", icon: "chart", hint: "Çoktan seçmeli, puan yok. Sonuçlar sunum ekranında canlı akar." },
  quiz: { label: "Quiz sorusu", icon: "bolt", hint: "Süreli, tek doğru cevap. Hızlı ve doğru cevap daha çok puan alır." },
  wordcloud: { label: "Kelime bulutu", icon: "cloud", hint: "Herkes kısa cevaplar yazar; sık yazılan kelime büyür." },
  qa: { label: "Soru-cevap", icon: "chat", hint: "Katılımcılar soru sorar ve birbirinin sorusunu oylar." },
};

export const TIMES = [10, 20, 30, 45, 60];
export const MAX_OPTIONS = 6;

export function newActivity(type) {
  const base = { id: makeId(), type, title: "" };
  if (type === "poll") return { ...base, options: ["", ""] };
  if (type === "quiz") return { ...base, options: ["", "", "", ""], correct: 0, time: 20 };
  if (type === "wordcloud") return { ...base, perPerson: 3 };
  return base;
}

export function sampleDeck() {
  const a = (type, extra) => ({ ...newActivity(type), ...extra });
  return {
    title: "Perşembe demosu",
    activities: [
      a("wordcloud", { title: "Bu sprinti tek kelimeyle anlat" }),
      a("poll", { title: "Bugünkü enerjin nasıl?", options: ["Tavşan kanı çay gibi", "Demini almamış", "Soğumuş çay", "Fazla kaynamış"] }),
      a("quiz", { title: "Fibonacci dizisinde 8'den sonra hangi sayı gelir?", options: ["11", "12", "13", "21"], correct: 2, time: 20 }),
      a("quiz", { title: "HTTP 418 durum kodu ne demek?", options: ["Çok fazla istek", "Ben bir çaydanlığım", "Yetkisiz erişim", "Sunucu meşgul"], correct: 1, time: 20 }),
      a("quiz", { title: "JavaScript'te typeof null ne döner?", options: ["\"null\"", "\"undefined\"", "\"object\"", "\"number\""], correct: 2, time: 20 }),
      a("qa", { title: "Demo hakkında sorularınız" }),
    ],
  };
}

export function loadDeck() {
  const d = readJson(DECK_KEY);
  if (d && Array.isArray(d.activities)) return d;
  return sampleDeck();
}

export function saveDeck(deck) {
  writeJson(DECK_KEY, deck);
}

/* Başlatılabilir mi? Eksikleri insan diliyle döner. */
export function problems(act) {
  const out = [];
  if (!act.title.trim()) out.push("Soru metni boş");
  if (act.type === "poll" || act.type === "quiz") {
    const filled = act.options.filter((o) => o.trim()).length;
    if (filled < 2) out.push("En az iki seçenek gerekir");
    if (act.type === "quiz" && !(act.options[act.correct] || "").trim()) out.push("Doğru cevap boş bir seçenek");
  }
  return out;
}

/* Boş seçenekleri at, doğru cevabın yerini koru */
export function cleanActivity(act) {
  if (act.type !== "poll" && act.type !== "quiz") return { ...act, title: act.title.trim() };
  const keep = [];
  let correct = 0;
  act.options.forEach((o, i) => {
    if (!o.trim()) return;
    if (i === act.correct) correct = keep.length;
    keep.push(o.trim());
  });
  return { ...act, title: act.title.trim(), options: keep, correct };
}
