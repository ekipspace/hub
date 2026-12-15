<script setup>
import { computed, onMounted, ref } from "vue";
import { store, init, backend, isOwner, join, roomUrl, copyText } from "./store";
import { HOME_URL } from "./base";
import { toast, showToast } from "./toast";
import { resultsMarkdown } from "./export";
import { exportPdf } from "./pdf";
import Icon from "./components/Icon.vue";
import HomeView from "./components/HomeView.vue";
import RoomView from "./components/RoomView.vue";
import NameDialog from "./components/NameDialog.vue";
import TeaLoader from "./components/TeaLoader.vue";

const nameDialog = ref(null);

onMounted(async () => {
  await init();
  if (store.roomId && backend.value && !store.notFound) {
    if (store.me.name) join(store.me.name, store.me.spectator);
    else nameDialog.value.open();
  }
});

const view = computed(() => {
  if (!store.ready) return "loading";
  if (!backend.value) return "needs-server";
  if (store.notFound) return "notfound";
  if (!store.roomId) return "home";
  return "room";
});

const status = computed(() => {
  if (store.roomGone) return { cls: "status--bad", text: "Oda kapandı" };
  if (store.connected) return { cls: "status--on", text: "Canlı" };
  if (store.reconnecting) return { cls: "status--busy", text: "Yeniden bağlanıyor..." };
  return { cls: "status--busy", text: "Bağlanıyor..." };
});

async function copyLink(owner) {
  const ok = await copyText(roomUrl(owner));
  showToast(
    ok
      ? owner
        ? "Yönetici linki kopyalandı: açan kişi task ekleyip oylamayı yönetebilir"
        : "Davet linki kopyalandı"
      : "Kopyalanamadı; linki adres çubuğundan al",
    owner ? 3600 : 2600
  );
}

const pdfBusy = ref(false);
async function downloadPdf() {
  if (pdfBusy.value) return;
  pdfBusy.value = true;
  try {
    await exportPdf(store);
  } catch (e) {
    console.error(e);
    showToast(`PDF oluşturulamadı: ${e.message}`, 5000);
  } finally {
    pdfBusy.value = false;
  }
}

async function copyResults() {
  const ok = await copyText(resultsMarkdown(store));
  showToast(ok ? "Sonuçlar tablo olarak kopyalandı (Markdown)" : "Kopyalanamadı");
}
</script>

<template>
  <Teleport to="#barActions">
    <template v-if="view === 'room'">
      <span class="status" :class="status.cls">{{ status.text }}</span>
      <button v-if="store.me.name" class="btn btn--ghost btn--sm me-chip" type="button" title="Adını ya da katılım biçimini değiştir" @click="nameDialog.open()">
        <Icon :name="store.me.spectator ? 'eye' : 'users'" />
        <span class="me-chip__name">{{ store.me.name }}</span>
      </button>
      <button class="btn btn--ghost btn--sm btn--icon" type="button" :disabled="!store.tasks.length" title="Sonuçları Markdown tablo olarak kopyala" aria-label="Sonuçları kopyala" @click="copyResults">
        <Icon name="copy" />
      </button>
      <button class="btn btn--ghost btn--sm" type="button" :disabled="!store.tasks.length" :aria-busy="pdfBusy ? 'true' : null" title="Sonuçları PDF olarak indir" @click="downloadPdf">
        <Icon name="pdf" /><span class="hide-sm">{{ pdfBusy ? "Hazırlanıyor..." : "PDF" }}</span>
      </button>
      <button v-if="isOwner" class="btn btn--ghost btn--sm" type="button" title="Odayı yönetecek başka biri için link" @click="copyLink(true)">
        <Icon name="star" /><span class="hide-sm">Yönetici linki</span>
      </button>
      <button class="btn btn--sm btn--primary" type="button" @click="copyLink(false)">
        <Icon name="link" /><span>Davet et</span>
      </button>
    </template>
  </Teleport>

  <main class="page" :class="view === 'room' ? 'page--room' : 'wrap'">
    <div v-if="view === 'loading'" class="page__state">
      <TeaLoader text="Masa hazırlanıyor..." />
    </div>

    <section v-else-if="view === 'needs-server'" class="page__state empty">
      <h2>Bu kopyada canlı oda açılamıyor</h2>
      <p>
        Scrum Poker'da herkes kendi cihazından oy verir; bunun için sunucu gerekir. Hub'ın tam
        sürümünde ya da Supabase ayarlı kopyasında aç.
      </p>
    </section>

    <section v-else-if="view === 'notfound'" class="page__state empty">
      <h2>Bu oda bulunamadı</h2>
      <p>Link yanlış olabilir ya da oda kapanmış olabilir (uzun süre kullanılmayan odalar silinir).</p>
      <div class="page__state-actions">
        <a class="btn btn--primary" :href="HOME_URL"><Icon name="plus" />Yeni oda aç</a>
      </div>
    </section>

    <HomeView v-else-if="view === 'home'" />
    <RoomView v-else-if="view === 'room'" @rename="nameDialog.open()" />
  </main>

  <NameDialog ref="nameDialog" />

  <div class="toast" :class="{ 'is-on': toast.on }" role="status" aria-live="polite">{{ toast.text }}</div>
</template>
