<script setup>
import { ref } from "vue";
import { jsPDF } from "jspdf";
import html2canvas from "html2canvas";
import { useBoardStore } from "../stores/board";

const store = useBoardStore();
const busy = ref(false);

async function run() {
  if (!store.items.length) {
    alert("Dışa aktarılacak madde yok.");
    return;
  }
  busy.value = true;
  try {
    const pdf = new jsPDF({ unit: "mm", format: "a4", orientation: "portrait" });
    const pageW = pdf.internal.pageSize.getWidth();
    const pageH = pdf.internal.pageSize.getHeight();

    document.body.classList.add("exporting");
    await nextPaint();

    const boardEl = document.querySelector(".board");
    const canvas = await html2canvas(boardEl, {
      scale: 2,
      backgroundColor: "#f2f4f7",
      useCORS: true,
    });
    document.body.classList.remove("exporting");

    const imgW = pageW - 16;
    const imgH = (canvas.height * imgW) / canvas.width;
    const margin = 8;

    if (imgH <= pageH - margin * 2) {
      pdf.addImage(canvas.toDataURL("image/jpeg", 0.92), "JPEG", margin, margin + 6, imgW, imgH);
    } else {
      const pxPerMm = canvas.width / imgW;
      const sliceHpx = (pageH - margin * 2 - 6) * pxPerMm;
      let y = 0;
      let page = 0;
      while (y < canvas.height) {
        const h = Math.min(sliceHpx, canvas.height - y);
        const slice = document.createElement("canvas");
        slice.width = canvas.width;
        slice.height = h;
        const ctx = slice.getContext("2d");
        ctx.fillStyle = "#f2f4f7";
        ctx.fillRect(0, 0, slice.width, slice.height);
        ctx.drawImage(canvas, 0, y, canvas.width, h, 0, 0, canvas.width, h);
        if (page > 0) pdf.addPage();
        pdf.addImage(slice.toDataURL("image/jpeg", 0.92), "JPEG", margin, margin, imgW, h / pxPerMm);
        y += h;
        page++;
      }
    }

    const pageCount = pdf.internal.getNumberOfPages();
    const exportTime = new Date().toLocaleString("tr-TR", {
      day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit",
    });
    const participants = store.participants.length
      ? ` • Katılımcılar: ${store.participants.map((p) => p.name).join(", ")}`
      : "";
    for (let p = 1; p <= pageCount; p++) {
      pdf.setPage(p);
      pdf.setFontSize(8);
      pdf.setTextColor(140);
      pdf.text(`${store.title}${participants} • ${exportTime} • Sayfa ${p}/${pageCount}`, pageW / 2, pageH - 4, {
        align: "center",
      });
    }

    pdf.save(`${sanitize(store.title)}.pdf`);
  } catch (err) {
    console.error(err);
    alert("PDF oluşturulamadı: " + err.message);
  } finally {
    document.body.classList.remove("exporting");
    busy.value = false;
  }
}

function nextPaint() {
  return new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
}

function sanitize(name) {
  const map = { ç: "c", ğ: "g", ı: "i", ö: "o", ş: "s", ü: "u", İ: "i" };
  return (
    name
      .replace(/[çğıöşüİ]/g, (ch) => map[ch] || ch)
      .replace(/[^a-zA-Z0-9\s-]/g, "")
      .trim()
      .replace(/\s+/g, "-")
      .toLowerCase() || "retro-board"
  );
}

defineExpose({ export: run });
</script>

<template>
  <!-- Görünür öğe yok; export fonksiyonu App'ten çağrılıyor. jsPDF/html2canvas npm import'u -->
</template>
