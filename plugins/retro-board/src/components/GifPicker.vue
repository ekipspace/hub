<script setup>
import { ref, watch, nextTick } from "vue";
import { NModal, NInput } from "naive-ui";
import { useBoardStore } from "../stores/board";
import Icon from "./Icon.vue";

const store = useBoardStore();
const query = ref("");
const searchEl = ref(null);
let timer = null;

watch(
  () => store.gif.open,
  async (open) => {
    clearTimeout(timer);
    if (open) {
      query.value = "";
      store.searchGifs("");
      await nextTick();
      searchEl.value?.focus();
    }
  }
);

function onInput() {
  clearTimeout(timer);
  timer = setTimeout(() => store.searchGifs(query.value.trim()), 350);
}

function retry() {
  clearTimeout(timer);
  store.searchGifs(query.value.trim());
}
</script>

<template>
  <NModal v-model:show="store.gif.open" preset="card" class="rb-modal" title="GIF seç" bordered :closable="false">
    <template #header-extra>
      <button
        class="btn btn--ghost btn--sm btn--icon"
        type="button"
        aria-label="Kapat"
        title="Kapat"
        @click="store.gif.open = false"
      >
        <Icon name="x" />
      </button>
    </template>
    <div class="rb-form">
      <NInput
        id="gifSearch"
        ref="searchEl"
        v-model:value="query"
        placeholder="Ara: applause, facepalm, rocket..."
        :input-props="{ 'aria-label': 'GIF ara', autocomplete: 'off' }"
        @input="onInput"
      />

      <div class="gif-results" aria-live="polite">
        <p v-if="store.gif.loading" class="status status--busy">Yükleniyor...</p>
        <div v-else-if="store.gif.error" class="note note--bad" role="alert">
          <Icon name="alert" />
          <div class="gif-error">
            <span>{{ store.gif.error }}. Bu ağdan GIF servisine çıkış kapalı olabilir; biraz sonra yeniden dene.</span>
            <button class="btn btn--sm" type="button" @click="retry">Yeniden dene</button>
          </div>
        </div>
        <p v-else-if="!store.gif.list.length" class="muted">Sonuç bulunamadı. Başka bir kelimeyle ara.</p>
        <div v-else class="gif-grid">
          <button
            v-for="g in store.gif.list"
            :key="g.id"
            class="gif-cell"
            type="button"
            :aria-label="g.title || 'GIF'"
            :title="g.title || null"
            @click="store.selectGif(g)"
          >
            <img :src="g.preview" alt="" loading="lazy" />
          </button>
        </div>
      </div>
    </div>
  </NModal>
</template>
