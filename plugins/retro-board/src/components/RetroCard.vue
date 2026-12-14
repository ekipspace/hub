<script setup>
import { ref, computed } from "vue";
import { NButton, NTag } from "naive-ui";
import { useBoardStore } from "../stores/board";

const props = defineProps({
  item: { type: Object, required: true },
});

const store = useBoardStore();
const textEl = ref(null);

function onBlur() {
  const newText = (textEl.value?.textContent || "").trim();
  if (!newText) {
    if (textEl.value) textEl.value.textContent = props.item.text;
    return;
  }
  store.updateItem(props.item, newText);
}

function onKeydown(e) {
  if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    e.target.blur();
  }
}

const color = computed(() => {
  let hash = 0;
  const name = props.item.author || "";
  for (let i = 0; i < name.length; i++) hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  return `hsl(${hash % 360}, 55%, 45%)`;
});
</script>

<template>
  <div class="retro-card" :class="{ '-done': item.done }" :style="{ '--col-accent': store.accentOf(item.col) }">
    <div
      ref="textEl"
      class="card-text"
      contenteditable="true"
      spellcheck="false"
      :data-placeholder="item.text ? '' : 'Boş kart...'"
      @blur="onBlur"
      @keydown="onKeydown"
    >{{ item.text }}</div>

    <div v-if="item.gif && item.gif.url" class="card-gif">
      <img :src="item.gif.url" alt="gif" loading="lazy" />
      <NButton size="tiny" type="error" class="gif-remove" title="GIF'i kaldır" @click="store.removeGif(item)">
        ✕
      </NButton>
    </div>

    <div class="card-foot">
      <NTag v-if="item.author" size="small" :bordered="false" class="card-author">
        <span class="p-dot" :style="{ background: color }"></span>{{ item.author }}
      </NTag>

      <div class="card-actions">
        <NButton
          v-if="store.isActionCol(item.col)"
          size="tiny"
          :type="item.done ? 'primary' : 'primary'"
          :ghost="!item.done"
          :title="item.done ? 'Geri al' : 'Tamamlandı işaretle'"
          @click="store.toggleDone(item)"
        >
          {{ item.done ? "↺" : "✓" }}
        </NButton>
        <NButton size="tiny" type="error" ghost title="Sil" @click="store.deleteItem(item)">✕</NButton>
      </div>
    </div>
  </div>
</template>
