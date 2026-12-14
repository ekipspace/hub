<script setup>
import { ref, watch, nextTick } from "vue";
import { NModal, NCard, NInput, NSpin } from "naive-ui";
import { useBoardStore } from "../stores/board";

const store = useBoardStore();
const query = ref("");
let timer = null;

watch(
  () => store.gif.open,
  async (open) => {
    if (open) {
      query.value = "";
      await store.searchGifs("");
      await nextTick();
      document.getElementById("gifSearch")?.focus();
    }
  }
);

function onInput() {
  clearTimeout(timer);
  timer = setTimeout(() => store.searchGifs(query.value.trim()), 350);
}
</script>

<template>
  <NModal v-model:show="store.gif.open">
    <NCard style="width: 560px; max-width: 94vw" title="GIF seç" :bordered="false" size="small" role="dialog" aria-modal="true">
      <NInput
        id="gifSearch"
        v-model:value="query"
        placeholder="Ara: applause, facepalm, rocket..."
        @input="onInput"
      />

      <div v-if="store.gif.loading" class="gif-status"><NSpin size="small" /> Yükleniyor...</div>
      <div v-else-if="!store.gif.list.length" class="gif-status">Sonuç bulunamadı 🤷</div>
      <div v-else class="gif-grid">
        <button v-for="g in store.gif.list" :key="g.id" class="gif-cell" type="button" @click="store.selectGif(g)">
          <img :src="g.preview" :alt="g.title || 'gif'" loading="lazy" />
        </button>
      </div>
    </NCard>
  </NModal>
</template>
