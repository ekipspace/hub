/* "Bu sprint çayın nasıldı?": retronun açılışında herkes sprintini bir çayla anlatır.
   Anahtarlar server.js (TEAS) ve supabase/migrations içindeki retro_set_tea ile aynıdır. */

export const TEAS = [
  { key: "tavsan", name: "Tavşan kanı", meaning: "Her şey yolunda", liquid: "#b8321b", steam: 2 },
  { key: "demsiz", name: "Demini almamış", meaning: "Daha iyi olabilirdi", liquid: "#e2a14a", steam: 1 },
  { key: "soguk", name: "Soğumuş çay", meaning: "Motivasyonumu kaybettim", liquid: "#8a5a3a", steam: 0 },
  { key: "kaynamis", name: "Fazla kaynamış", meaning: "Çok yoğundum", liquid: "#3a160b", steam: 3 },
];

export const TEA_KEYS = TEAS.map((t) => t.key);

export function emptyTea() {
  return Object.fromEntries(TEA_KEYS.map((k) => [k, 0]));
}

const VOTER_KEY = "retro-tea-voter";
const PICK_KEY = "retro-tea:";

function read(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key, value) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // depolama kapalı: seçim bu sekmede kalır
  }
}

/* Bu tarayıcının anonim belirteci: sunucu oyu ad yerine bununla tutar. */
export function teaVoter() {
  let id = read(VOTER_KEY);
  if (!id || !/^[A-Za-z0-9-]{8,64}$/.test(id)) {
    id = crypto.randomUUID ? crypto.randomUUID() : `v${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
    write(VOTER_KEY, id);
  }
  return id;
}

/* Bu tarayıcının o odadaki seçimi: yalnızca burada durur, kimse göremez. */
export function savedTea(roomId) {
  const v = roomId ? read(PICK_KEY + roomId) : null;
  return TEA_KEYS.includes(v) ? v : null;
}

export function saveTea(roomId, key) {
  if (roomId) write(PICK_KEY + roomId, key);
}

/* Kartlara 👍 / 👎: aynı anonim belirteçle verilir. Bu tarayıcının o odadaki oyları
   (kart id -> 1 | -1) yalnızca burada durur; sunucu yalnızca sayıları gösterir. */
const VOTES_KEY = "retro-votes:";

export function savedVotes(roomId) {
  try {
    const raw = JSON.parse(read(VOTES_KEY + (roomId || "local")) || "{}");
    return raw && typeof raw === "object" ? raw : {};
  } catch {
    return {};
  }
}

export function saveVotes(roomId, votes) {
  write(VOTES_KEY + (roomId || "local"), JSON.stringify(votes));
}
