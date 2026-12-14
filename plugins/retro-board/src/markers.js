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
