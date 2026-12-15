/* Odanın sonuçlarını metin tabanlı (vektör) bir PDF'e yazar; Retro Board'daki PdfExport ile
   aynı yaklaşım: ekran görüntüsü alınmaz, Türkçe karakterler için Roboto gömülür
   (public/fonts; jsPDF TTF ister), renkler çalışma anında hub.css tokenlarından okunur.
   jsPDF yalnızca düğmeye basılınca yüklenir. */
import { withBase } from "./base";
import { summarize, totalPoints, fmt, BREAK, UNSURE } from "./scales";

function toBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  let out = "";
  for (let i = 0; i < bytes.length; i += 0x8000) out += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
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

function sanitize(name) {
  const map = { ç: "c", ğ: "g", ı: "i", ö: "o", ş: "s", ü: "u", Ç: "c", Ğ: "g", I: "i", İ: "i", Ö: "o", Ş: "s", Ü: "u" };
  return (
    String(name || "")
      .replace(/[çğıöşüÇĞIİÖŞÜ]/g, (ch) => map[ch] || ch)
      .replace(/[^a-zA-Z0-9\s-]/g, "")
      .trim()
      .replace(/\s+/g, "-")
      .toLowerCase() || "scrum-poker"
  );
}

const STATUS = { pending: "Oylanmadı", voting: "Oylanıyor", revealed: "Kartlar açıldı, kaydedilmedi", done: "" };
const cardLabel = (v) => (v === BREAK ? "mola" : v === UNSURE ? "?" : v);

export async function exportPdf(store) {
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
  const accent = tokenRgb("--accent", [15, 118, 110]);
  const accentSoft = tokenRgb("--accent-soft", [226, 242, 239]);
  const okC = tokenRgb("--ok", [10, 125, 85]);
  const okSoft = tokenRgb("--ok-soft", [227, 245, 236]);
  const sunken = tokenRgb("--surface-sunken", [247, 249, 250]);

  /* Gömülü yazı tipinde olmayan karakterler (emoji vb.) PDF'te bozuk kutu olur: ayıklanır */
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

  let y = margin;
  const ensure = (h) => {
    if (y + h > pageH - margin - 6) {
      pdf.addPage();
      y = margin;
    }
  };
  const pt = (size) => size * 0.3528; // yazı boyutu (pt) → mm

  /* ---- Başlık ---- */
  const title = printable(store.title) || "Planlama";
  pdf.setFont("roboto", "bold").setFontSize(19).setTextColor(...ink);
  const titleLines = pdf.splitTextToSize(title, contentW);
  pdf.text(titleLines, margin, y + 6);
  y += 4 + titleLines.length * 8;

  const when = new Date().toLocaleString("tr-TR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
  const voters = store.participants.filter((p) => !p.spectator).map((p) => printable(p.name)).filter(Boolean);
  pdf.setFont("roboto", "normal").setFontSize(9).setTextColor(...soft);
  const meta = [when, `Deste: ${printable(store.scale.name)}`, voters.length ? `Masadakiler: ${voters.join(", ")}` : ""].filter(Boolean).join("  ·  ");
  const metaLines = pdf.splitTextToSize(meta, contentW);
  pdf.text(metaLines, margin, y);
  y += metaLines.length * 4.2 + 3;

  /* ---- Özet kutuları ---- */
  const done = store.tasks.filter((t) => t.status === "done").length;
  const total = totalPoints(store.tasks);
  const unit = store.scale.id === "days" ? "gün" : "puan";
  const tiles = [
    ["Task", String(store.tasks.length)],
    ["Tahmin edilen", `${done}/${store.tasks.length}`],
    ...(total != null ? [[`Toplam ${unit}`, fmt(total)]] : []),
  ];
  const tileW = (contentW - (tiles.length - 1) * 4) / tiles.length;
  tiles.forEach(([label, value], i) => {
    const x = margin + i * (tileW + 4);
    pdf.setFillColor(...sunken).setDrawColor(...hairline).setLineWidth(0.3);
    pdf.roundedRect(x, y, tileW, 16, 2, 2, "FD");
    pdf.setFont("roboto", "normal").setFontSize(8.5).setTextColor(...soft);
    pdf.text(label, x + 4, y + 5.5);
    pdf.setFont("roboto", "bold").setFontSize(14).setTextColor(...ink);
    pdf.text(value, x + 4, y + 12.5);
  });
  y += 24;

  /* ---- Özet tablo ---- */
  const colNo = margin;
  const colTask = margin + 9;
  const colEst = pageW - margin;
  const taskW = colEst - 24 - colTask;
  pdf.setFont("roboto", "bold").setFontSize(12).setTextColor(...ink);
  pdf.text("Özet", margin, y);
  y += 4;
  pdf.setFont("roboto", "normal").setFontSize(8.5).setTextColor(...soft);
  pdf.text("#", colNo, y + 4);
  pdf.text("Task", colTask, y + 4);
  pdf.text("Tahmin", colEst, y + 4, { align: "right" });
  y += 6;
  pdf.setDrawColor(...hairline).setLineWidth(0.3).line(margin, y, pageW - margin, y);
  y += 1;
  store.tasks.forEach((t, i) => {
    pdf.setFont("roboto", "normal").setFontSize(10);
    const lines = pdf.splitTextToSize(printable(t.title) || "(başlıksız)", taskW);
    const h = lines.length * 4.6 + 3;
    ensure(h);
    pdf.setTextColor(...soft).text(String(i + 1), colNo, y + 4.6);
    pdf.setTextColor(...ink).text(lines, colTask, y + 4.6, { lineHeightFactor: 4.6 / pt(10) });
    if (t.status === "done") {
      pdf.setFont("roboto", "bold").setTextColor(...okC).text(cardLabel(printable(t.estimate)), colEst, y + 4.6, { align: "right" });
    } else {
      pdf.setFontSize(8.5).setTextColor(...soft).text("–", colEst, y + 4.6, { align: "right" });
    }
    y += h;
    pdf.setDrawColor(...hairline).line(margin, y, pageW - margin, y);
  });
  y += 10;

  /* ---- Task ayrıntıları ---- */
  ensure(20);
  pdf.setFont("roboto", "bold").setFontSize(12).setTextColor(...ink);
  pdf.text("Ayrıntılar", margin, y);
  y += 7;

  store.tasks.forEach((t, i) => {
    pdf.setFont("roboto", "bold").setFontSize(11.5);
    const titleL = pdf.splitTextToSize(`${i + 1}. ${printable(t.title)}`, contentW - 26);
    ensure(titleL.length * 5.4 + 14);

    // başlık ve sağda tahmin rozeti
    pdf.setTextColor(...ink).text(titleL, margin, y + 4.5, { lineHeightFactor: 5.4 / pt(11.5) });
    if (t.status === "done") {
      const label = cardLabel(printable(t.estimate));
      pdf.setFont("roboto", "bold").setFontSize(11);
      const w = Math.max(12, pdf.getTextWidth(label) + 6);
      pdf.setFillColor(...okSoft).roundedRect(pageW - margin - w, y, w, 7, 1.6, 1.6, "F");
      pdf.setTextColor(...okC).text(label, pageW - margin - w / 2, y + 5, { align: "center" });
    }
    y += titleL.length * 5.4 + 1.5;

    const status = STATUS[t.status];
    if (status) {
      pdf.setFont("roboto", "normal").setFontSize(8.5).setTextColor(...soft);
      pdf.text(status, margin, y + 3);
      y += 4.5;
    }

    if (t.description) {
      pdf.setFont("roboto", "normal").setFontSize(9.5).setTextColor(...ink);
      const desc = pdf.splitTextToSize(printable(t.description), contentW);
      for (const line of desc) {
        ensure(5);
        pdf.text(line, margin, y + 4);
        y += 4.4;
      }
      y += 1;
    }
    if (t.link) {
      ensure(5);
      pdf.setFont("roboto", "normal").setFontSize(8.5).setTextColor(...accent);
      const link = t.link.length > 110 ? `${t.link.slice(0, 109)}…` : t.link;
      pdf.textWithLink(link, margin, y + 4, { url: t.link });
      y += 5;
    }

    // oylar: yalnızca açılmışsa
    const open = t.status === "revealed" || t.status === "done";
    if (open && t.votes.length) {
      const s = summarize(t.votes, store.scale.cards);
      const stats = [
        s.allNumeric ? `Ortalama ${fmt(s.avg)}` : "",
        s.allNumeric ? `Medyan ${fmt(s.median)}` : "",
        `Uzlaşı %${s.agreement}`,
        `${t.votes.length} oy`,
      ].filter(Boolean).join("  ·  ");
      ensure(12);
      pdf.setFont("roboto", "normal").setFontSize(8.5).setTextColor(...soft);
      pdf.text(stats, margin, y + 4);
      y += 6;

      // oy çipleri: "Ad  5"
      let x = margin;
      pdf.setFontSize(8.5);
      for (const v of t.votes) {
        const name = printable(v.name) || "İsimsiz";
        const val = cardLabel(v.value);
        const nameW = pdf.setFont("roboto", "normal").getTextWidth(name);
        const valW = pdf.setFont("roboto", "bold").getTextWidth(val);
        const w = nameW + valW + 8;
        if (x + w > pageW - margin) {
          x = margin;
          y += 7;
          ensure(7);
        }
        const top = v.value === s.suggestion;
        pdf.setFillColor(...(top ? accentSoft : sunken)).setDrawColor(...hairline);
        pdf.roundedRect(x, y, w, 5.6, 1.4, 1.4, top ? "F" : "FD");
        pdf.setFont("roboto", "normal").setTextColor(...soft).text(name, x + 2.5, y + 3.9);
        pdf.setFont("roboto", "bold").setTextColor(...(top ? accent : ink)).text(val, x + 5.5 + nameW, y + 3.9);
        x += w + 2;
      }
      y += 8;
    }

    y += 3;
    pdf.setDrawColor(...hairline).setLineWidth(0.3).line(margin, y, pageW - margin, y);
    y += 6;
  });

  /* ---- Sayfa altı ---- */
  const pages = pdf.internal.getNumberOfPages();
  const footTitle = title.length > 70 ? `${title.slice(0, 69)}…` : title;
  for (let p = 1; p <= pages; p++) {
    pdf.setPage(p);
    pdf.setFont("roboto", "normal").setFontSize(8).setTextColor(...soft);
    pdf.text(`${footTitle}  ·  Scrum Poker  ·  Sayfa ${p}/${pages}`, pageW / 2, pageH - 8, { align: "center" });
  }

  pdf.save(`${sanitize(store.title)}.pdf`);
}
