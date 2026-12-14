<script setup>
import { onMounted, ref, nextTick } from "vue";
import { NButton, NTag, NConfigProvider, NMessageProvider, zhCN, dateZhCN } from "naive-ui";
import { useBoardStore } from "./stores/board";
import BoardColumn from "./components/BoardColumn.vue";
import NameDialog from "./components/NameDialog.vue";
import TemplateDialog from "./components/TemplateDialog.vue";
import GifPicker from "./components/GifPicker.vue";
import PdfExport from "./components/PdfExport.vue";

const store = useBoardStore();
const nameDialog = ref(null);
const tplDialog = ref(null);
const pdfExport = ref(null);
const titleEl = ref(null);
const showShareToast = ref(false);

onMounted(async () => {
  await store.init();

  if (store.roomId) {
    const saved = store.getSavedName();
    if (saved) {
      store.joinAs(saved);
    } else {
      nameDialog.value.open();
    }
  }

  await nextTick();
  if (titleEl.value) titleEl.value.textContent = store.title;
});

function commitTitle(e) {
  const t = (e.target.textContent || "").trim() || "Retro";
  store.setTitle(t);
  e.target.textContent = t;
}

function onTitleKeydown(e) {
  if (e.key === "Enter") {
    e.preventDefault();
    e.target.blur();
  }
}

async function copyShare() {
  const ok = await store.shareLink();
  if (ok) {
    showShareToast.value = true;
    setTimeout(() => (showShareToast.value = false), 1600);
  }
}

function clearAll() {
  if (!store.items.length) return;
  if (confirm("Tüm maddeler herkes için silinecek. Emin misiniz?")) {
    store.clearAll();
  }
}
</script>

<template>
  <NConfigProvider :locale="undefined" :date-locale="undefined" class="full-height">
    <div v-if="store.notFound" class="notfound">
      <h2>Bu oda bulunamadı 🔍</h2>
      <p>Link yanlış olabilir veya sunucu yeniden başlatılmış olabilir (odalar bellekte tutuluyor).</p>
      <a href="/" style="color: #3b76c4">Yeni board oluştur</a>
    </div>

    <div v-else class="app-shell">
      <header class="app-header">
        <div class="brand">
          <span class="brand-dot"></span>
          <h1
            ref="titleEl"
            class="board-title"
            contenteditable="true"
            spellcheck="false"
            @blur="commitTitle"
            @keydown="onTitleKeydown"
          >{{ store.title }}</h1>
        </div>

        <div class="header-actions">
          <NTag :bordered="false" size="small" :type="store.connected ? 'success' : (store.roomId ? 'warning' : 'default')">
            {{ store.connected ? "Canlı" : (store.roomId ? "Bağlanıyor..." : "Yalnızca bu cihaz") }}
          </NTag>

          <NButton size="small" type="primary" secondary @click="tplDialog.open()">+ Yeni Board</NButton>

          <NButton v-if="store.roomId" size="small" secondary @click="copyShare">
            <template #icon><span>🔗</span></template>
            {{ showShareToast ? "Kopyalandı ✓" : "Linki Kopyala" }}
          </NButton>

          <NButton size="small" type="error" secondary @click="clearAll">Temizle</NButton>

          <NButton size="small" type="info" @click="pdfExport.export()">
            <template #icon><span>📄</span></template>
            PDF Olarak İndir
          </NButton>
        </div>
      </header>

      <div v-if="store.participants.length" class="participants-row">
        <span class="participants-label">KATILIMCILAR</span>
        <NTag v-for="p in store.participants" :key="p.id" size="small" :bordered="true" round>
          <span class="p-dot" :style="{ background: p.color }"></span>
          {{ p.name }}{{ store.me && p.id === store.me.id ? " (sen)" : "" }}
        </NTag>
      </div>

      <main class="board">
        <BoardColumn v-for="col in store.columns" :key="col.key" :column="col" />
      </main>
    </div>

    <NameDialog ref="nameDialog" />
    <TemplateDialog ref="tplDialog" />
    <GifPicker />
    <PdfExport ref="pdfExport" />
  </NConfigProvider>
</template>
