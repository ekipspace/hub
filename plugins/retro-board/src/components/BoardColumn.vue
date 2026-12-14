<script setup>
import { ref, computed } from "vue";
import { NButton, NTag, NInputGroup, NInput } from "naive-ui";
import { useBoardStore } from "../stores/board";
import RetroCard from "./RetroCard.vue";

const props = defineProps({
  column: { type: Object, required: true },
});

const store = useBoardStore();
const draft = ref("");

const pickedGif = computed(() => (store.gif.colKey === props.column.key ? store.gif.picked : null));

function submit() {
  const text = draft.value.trim();
  const gif = pickedGif.value
    ? { url: pickedGif.value.url, width: pickedGif.value.width, height: pickedGif.value.height }
    : null;
  if (!text && !gif) return;
  store.addItem(props.column.key, text, gif);
  draft.value = "";
  store.clearPickedGif(props.column.key);
}

function onKeydown(e) {
  if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    submit();
  }
}

const count = computed(() => store.itemsByCol(props.column.key).length);
</script>

<template>
  <section class="retro-col" :style="{ '--col-accent': column.accent }">
    <header class="col-header">
      <h2 class="col-title">{{ column.label }}</h2>
      <NTag size="small" round :bordered="false" class="col-count">{{ count }}</NTag>
    </header>

    <div class="col-cards">
      <TransitionGroup name="cards">
        <RetroCard v-for="item in store.itemsByCol(column.key)" :key="item.id" :item="item" />
      </TransitionGroup>
      <div v-if="!count" class="col-empty">Henüz madde yok</div>
    </div>

    <form class="col-form" @submit.prevent="submit">
      <div v-if="pickedGif" class="gif-pending">
        <img :src="pickedGif.url" alt="gif" />
        <NTag size="small" type="warning">GIF hazır</NTag>
        <NButton quaternary circle size="tiny" @click="store.clearPickedGif(column.key)">✕</NButton>
      </div>

      <NInputGroup>
        <NInput
          v-model:value="draft"
          type="textarea"
          size="small"
          :autosize="{ minRows: 1, maxRows: 4 }"
          placeholder="Madde ekle..."
          @keydown="onKeydown"
        />
        <NButton size="small" @click="store.openGifPicker(column.key)">GIF</NButton>
        <NButton size="small" type="primary" attr-type="submit">+ Ekle</NButton>
      </NInputGroup>
    </form>
  </section>
</template>
