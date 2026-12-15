<script setup>
/* Board'u metin tabanlı (vektör) bir PDF'e yazar: ekran görüntüsü alınmaz, bu yüzden
   arayüzdeki ikonlar ve stiller çıktıyı etkilemez. Türkçe karakterler için Roboto gömülür
   (public/fonts, jsPDF TTF ister; hub'ın Geist dosyaları woff2 olduğu için kullanılamaz).
   Renkler çalışma anında hub.css tokenlarından okunur. */
import { ref } from "vue";
import { useBoardStore } from "../stores/board";
import { withBase } from "../base";
import { markerToken } from "../markers";
import { showToast } from "../toast";
import { TEAS } from "../tea";

const store = useBoardStore();

/* "Bu sprint çayın nasıldı?" sonucu, tek satır: "Çaylar: Tavşan kanı 3 · Soğumuş çay 1" */
function teaLine() {
  const parts = TEAS.filter((t) => store.tea[t.key] > 0).map((t) => `${t.name} ${store.tea[t.key]}`);
  return parts.length ? `Çaylar: ${parts.join(", ")}` : "";
}
const busy = ref(false);

function toBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  let out = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    out += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return btoa(out);
}

let fontCache = null;
async function loadFonts() {
  if (fontCache) return fontCache;
  const get = async (file) => {
    const res = await fetch(withBase(`/fonts/${file}`));
    if (!res.ok) throw new Error(`yazı tipi yüklenemedi (${file}, ${res.status})`);
    return toBase64(await res.arrayBuffer());
  };
  const [regular, bold] = await Promise.all([get("Roboto-Regular.ttf"), get("Roboto-Bold.ttf")]);
  fontCache = { regular, bold };
  return fontCache;
}

/* "--ink" gibi bir hub tokenını [r, g, b] olarak okur */
function tokenRgb(name, fallback) {
  /* PDF her zaman açık temayla çizilir: koyu temadayken de açık tokenları oku */
  const probe = document.createElement("span");
  probe.setAttribute("data-theme", "light");
  probe.hidden = true;
  document.body.appendChild(probe);
  const raw = getComputedStyle(probe).getPropertyValue(name).trim();
  probe.remove();
  const m = /^#([0-9a-f]{6})$/i.exec(raw);
  if (!m) return fallback;
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

async function run() {
  if (busy.value) return;
  if (!store.items.length) {
    showToast("Dışa aktarılacak madde yok. Önce bir kolona madde ekle.");
    return;
  }
  busy.value = true;
  try {
    const [{ jsPDF }, fonts] = await Promise.all([import("jspdf"), loadFonts()]);

    const pdf = new jsPDF({ unit: "mm", format: "a4", orientation: "portrait" });
    const pageW = pdf.internal.pageSize.getWidth();
    const pageH = pdf.internal.pageSize.getHeight();
    const margin = 16;
    const contentW = pageW - margin * 2;

    pdf.addFileToVFS("Roboto-Regular.ttf", fonts.regular);
    pdf.addFileToVFS("Roboto-Bold.ttf", fonts.bold);
    pdf.addFont("Roboto-Regular.ttf", "roboto", "normal");
    pdf.addFont("Roboto-Bold.ttf", "roboto", "bold");

    const ink = tokenRgb("--ink", [20, 33, 61]);
    const soft = tokenRgb("--muted", [86, 97, 122]);
    const hairline = tokenRgb("--border", [223, 228, 234]);
    const markerOf = (index) => tokenRgb(markerToken(index), ink);

    /* Gömülü yazı tipinde olmayan karakterler (emoji vb.) PDF'te bozuk kutu olarak çıkar:
       metinden ayıklanır, kart ekranda olduğu gibi kalır. */
    const glyphs = pdf.getFont("roboto", "normal").metadata;
    const printable = (text) =>
      Array.from(String(text || ""))
        .filter((ch) => {
          const code = ch.codePointAt(0);
          if (code === 10 || code === 13 || code === 9) return true;
          return code <= 0xffff && glyphs.characterToGlyph(code) !== 0;
        })
        .join("")
        .replace(/[ \t]{2,}/g, " ")
        .trim();

    const exportTime = new Date().toLocaleString("tr-TR", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });

    let y = margin;
    const ensure = (height) => {
      if (y + height > pageH - margin - 6) {
        pdf.addPage();
        y = margin;
      }
    };

    /* ---- Başlık ---- */
    const title = printable(store.title) || "Retro";
    pdf.setFont("roboto", "bold").setFontSize(19).setTextColor(...ink);
    const titleLines = pdf.splitTextToSize(title, contentW);
    pdf.text(titleLines, margin, y + 6);
    y += 4 + titleLines.length * 8;

    // Açıklama (ör. Sprint Caps'i kazananı) başlığın hemen altında
    const description = printable(store.description || "");
    if (description) {
      pdf.setFont("roboto", "normal").setFontSize(11).setTextColor(...ink);
      const descLines = pdf.splitTextToSize(`“${description}”`, contentW);
      pdf.text(descLines, margin, y + 1);
      y += descLines.length * 5.2 + 2;
    }

    pdf.setFont("roboto", "normal").setFontSize(9).setTextColor(...soft);
    const meta = [
      exportTime,
      store.participants.length ? `Katılımcılar: ${store.participants.map((p) => printable(p.name)).join(", ")}` : "",
      teaLine(),
    ]
      .filter(Boolean)
      .join("  ·  ");
    const metaLines = pdf.splitTextToSize(meta, contentW);
    pdf.text(metaLines, margin, y);
    y += metaLines.length * 4.2 + 2;

    pdf.setDrawColor(...hairline).setLineWidth(0.3);
    pdf.line(margin, y, pageW - margin, y);
    y += 9;

    /* ---- Kolonlar ---- */
    const lineH = 5.4;
    const indent = 6.5; // madde numarası / onay kutusu sütunu

    store.columns.forEach((col, colIndex) => {
      const colItems = store.items.filter((i) => i.col === col.key);
      if (!colItems.length) return;
      const isAction = store.isActionCol(col.key);

      ensure(26);
      pdf.setFillColor(...markerOf(colIndex));
      pdf.circle(margin + 1.4, y + 2.6, 1.4, "F");
      pdf.setFont("roboto", "bold").setFontSize(13).setTextColor(...ink);
      pdf.text(printable(col.label), margin + 5, y + 4);
      pdf.setDrawColor(...hairline).setLineWidth(0.3);
      pdf.line(margin, y + 7, pageW - margin, y + 7);
      y += 13;

      colItems.forEach((item, idx) => {
        const text = printable(item.text) || (item.gif && item.gif.url ? "(GIF kartı)" : "(boş kart)");
        pdf.setFont("roboto", "normal").setFontSize(10.5);
        const lines = pdf.splitTextToSize(text, contentW - indent);
        const votes = [item.likes ? `+${item.likes}` : "", item.dislikes ? `-${item.dislikes}` : ""].filter(Boolean).join(" / ");
        const foot = [printable(item.author), item.gif && item.gif.url ? "GIF" : "", votes ? `Oylar: ${votes}` : ""]
          .filter(Boolean)
          .join("  ·  ");
        const blockH = lines.length * lineH + (foot ? 4.6 : 0);
        ensure(blockH + 2);

        const baseline = y + 4;
        if (isAction) {
          // Onay kutusu çizilir: gömülü yazı tipinde onay işareti karakteri yok
          pdf.setDrawColor(...(item.done ? soft : ink)).setLineWidth(0.35);
          pdf.roundedRect(margin, baseline - 3.1, 3.4, 3.4, 0.6, 0.6, "S");
          if (item.done) {
            pdf.setLineWidth(0.5);
            pdf.line(margin + 0.8, baseline - 1.4, margin + 1.5, baseline - 0.6);
            pdf.line(margin + 1.5, baseline - 0.6, margin + 2.7, baseline - 2.3);
          }
        } else {
          pdf.setTextColor(...soft);
          pdf.text(`${idx + 1}.`, margin, baseline);
        }

        pdf.setTextColor(...(item.done ? soft : ink));
        pdf.text(lines, margin + indent, baseline, { lineHeightFactor: lineH / (10.5 * 0.3528) });
        let bottom = baseline + (lines.length - 1) * lineH;

        if (foot) {
          bottom += 4.6;
          pdf.setFontSize(8.5).setTextColor(...soft);
          pdf.text(foot, margin + indent, bottom);
        }
        y = bottom + 5;
      });

      y += 5;
    });

    const emptyCols = store.columns.filter((c) => !store.items.some((i) => i.col === c.key));
    if (emptyCols.length) {
      ensure(10);
      pdf.setFont("roboto", "normal").setFontSize(8.5).setTextColor(...soft);
      const lines = pdf.splitTextToSize(`Boş kolonlar: ${emptyCols.map((c) => printable(c.label)).join(", ")}`, contentW);
      pdf.text(lines, margin, y + 4);
    }

    /* ---- Sayfa altı ---- */
    const pageCount = pdf.internal.getNumberOfPages();
    const footTitle = title.length > 70 ? `${title.slice(0, 69)}…` : title;
    for (let p = 1; p <= pageCount; p++) {
      pdf.setPage(p);
      pdf.setFont("roboto", "normal").setFontSize(8).setTextColor(...soft);
      pdf.text(`${footTitle}  ·  Sayfa ${p}/${pageCount}`, pageW / 2, pageH - 8, { align: "center" });
    }

    pdf.save(`${sanitize(store.title)}.pdf`);
  } catch (err) {
    console.error(err);
    showToast(`PDF oluşturulamadı: ${err.message}`, 5000);
  } finally {
    busy.value = false;
  }
}

function sanitize(name) {
  const map = { ç: "c", ğ: "g", ı: "i", ö: "o", ş: "s", ü: "u", Ç: "c", Ğ: "g", I: "i", İ: "i", Ö: "o", Ş: "s", Ü: "u" };
  return (
    name
      .replace(/[çğıöşüÇĞIİÖŞÜ]/g, (ch) => map[ch] || ch)
      .replace(/[^a-zA-Z0-9\s-]/g, "")
      .trim()
      .replace(/\s+/g, "-")
      .toLowerCase() || "retro-board"
  );
}

defineExpose({ export: run, busy });
</script>

<template>
  <!-- Görünür öğe yok; export fonksiyonu App'ten çağrılır. -->
</template>
