/* Şablonların yerel kopyası: server.js'teki TEMPLATES ile aynı içerik.
   Sunucu varken liste /api/templates'ten gelir; sunucu yokken (GitHub Pages'teki statik
   kopya ya da backend kapalıyken) board bu listeden, yalnızca bu cihazda kurulur. */

export const CUSTOM_COLORS = ["#2e8b57", "#d9534f", "#16324f", "#7c3aed", "#b45309"];

export const LOCAL_TEMPLATES = [
  {
    id: "classic",
    name: "Klasik Retro",
    description: "Concise format: iyi / kötü / aksiyon",
    columns: [
      { key: "wentwell", label: "İyi Gidenler", accent: "#2e8b57" },
      { key: "toimprove", label: "Geliştirilecekler", accent: "#d9534f" },
      { key: "action", label: "Action Items", accent: "#16324f" },
    ],
  },
  {
    id: "mad",
    name: "Mad / Sad / Glad",
    description: "Duygu odaklı hızlı retro",
    columns: [
      { key: "glad", label: "Glad", accent: "#2e8b57" },
      { key: "mad", label: "Mad", accent: "#d9534f" },
      { key: "action", label: "Action Items", accent: "#16324f" },
    ],
  },
  {
    id: "sailed",
    name: "Speed Car / Anchor",
    description: "Hız ve frenleri tart",
    columns: [
      { key: "speed", label: "Speed Car (Hız verenler)", accent: "#2e8b57" },
      { key: "anchor", label: "Anchor (Yavaşlatanlar)", accent: "#d9534f" },
      { key: "action", label: "Action Items", accent: "#16324f" },
    ],
  },
  {
    id: "startstop",
    name: "Start / Stop / Continue",
    description: "Davranış odaklı klasik",
    columns: [
      { key: "start", label: "Start", accent: "#2e8b57" },
      { key: "stop", label: "Stop", accent: "#d9534f" },
      { key: "continue", label: "Continue", accent: "#16324f" },
    ],
  },
  {
    id: "custom",
    name: "Kendi formatımı yazacağım",
    description: "Kolon adımlarını kendin belirle (2-5 kolon)",
    columns: null,
    custom: true,
  },
];

/* Sunucudaki createRoom ile aynı kurallar: 2-5 kolon, adlar 40 karakter. */
export function cleanCustomLabels(labels) {
  return (Array.isArray(labels) ? labels : [])
    .map(String)
    .map((s) => s.trim().slice(0, 40))
    .filter(Boolean)
    .slice(0, 5);
}

/* Yerel board'un başlığı ve kolonları. Geçersiz istek klasik şablona düşer (sunucu gibi). */
export function buildLocalBoard(templateId, customLabels) {
  if (templateId === "custom") {
    const labels = cleanCustomLabels(customLabels);
    if (labels.length >= 2) {
      return {
        title: "Özel Retro",
        columns: labels.map((label, i) => ({
          key: "c" + i,
          label,
          accent: CUSTOM_COLORS[i % CUSTOM_COLORS.length],
        })),
      };
    }
  }
  const tpl = LOCAL_TEMPLATES.find((t) => t.id === templateId && t.columns) || LOCAL_TEMPLATES[0];
  return { title: tpl.name, columns: tpl.columns.map((c) => ({ ...c })) };
}
