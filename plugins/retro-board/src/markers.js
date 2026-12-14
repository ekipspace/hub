/* Kolon işaretleri: kolon sırasına göre hub tokenlarından seçilen küçük nokta rengi.
   Sunucunun gönderdiği "accent" değeri arayüzde kullanılmaz; kolonların sırası aynı anlamı
   taşır (1: iyi giden, 2: geliştirilecek, 3: aksiyon). Yeni renk tanımlanmaz. */
const MARKER_TOKENS = ["--ok", "--danger", "--ink", "--warn", "--muted"];

export function markerToken(index) {
  return MARKER_TOKENS[((index % MARKER_TOKENS.length) + MARKER_TOKENS.length) % MARKER_TOKENS.length];
}

export function markerColor(index) {
  return `var(${markerToken(index)})`;
}

/* Katılımcı noktası: sunucudaki colorFor ile aynı formül, böylece bir kişinin rengi
   katılımcı listesinde ve kart altında aynıdır. */
export function personColor(name) {
  let hash = 0;
  const s = String(name || "");
  for (let i = 0; i < s.length; i++) hash = (hash * 31 + s.charCodeAt(i)) >>> 0;
  return `hsl(${hash % 360}, 45%, 45%)`;
}
