<script setup>
import { ref, computed } from "vue";
import { useBoardStore } from "../stores/board";
import { personColor } from "../markers";
import Icon from "./Icon.vue";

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
  if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
    e.preventDefault();
    e.target.blur();
  }
}

const authorColor = computed(() => personColor(props.item.author));
const isAction = computed(() => store.isActionCol(props.item.col));
/* Metinsiz kart: GIF'li kartta ne yapılacağını söyler, GIF'i de yoksa kart boştur */
const placeholder = computed(() => {
  if (props.item.text) return "";
  return props.item.gif && props.item.gif.url ? "Metin ekle..." : "Boş kart...";
});
</script>

<template>
  <article class="rcard" :class="{ 'is-done': item.done }">
    <div
      ref="textEl"
      class="rcard__text"
      contenteditable="true"
      role="textbox"
      aria-multiline="true"
      aria-label="Madde metni"
      spellcheck="false"
      :data-placeholder="placeholder"
      @blur="onBlur"
      @keydown="onKeydown"
    >{{ item.text }}</div>

    <div v-if="item.gif && item.gif.url" class="rcard__gif">
      <img :src="item.gif.url" alt="GIF" loading="lazy" />
      <button
        class="btn btn--sm btn--icon rcard__gif-remove"
        type="button"
        aria-label="GIF'i kaldır"
        title="GIF'i kaldır"
        @click="store.removeGif(item)"
      >
        <Icon name="x" />
      </button>
    </div>

    <div class="rcard__foot">
      <span v-if="item.author" class="rcard__author">
        <span class="dot" :style="{ background: authorColor }" aria-hidden="true"></span>{{ item.author }}
      </span>

      <div class="rcard__actions">
        <button
          v-if="isAction"
          class="btn btn--ghost btn--sm btn--icon"
          type="button"
          :aria-label="item.done ? 'Geri al' : 'Tamamlandı işaretle'"
          :title="item.done ? 'Geri al' : 'Tamamlandı işaretle'"
          @click="store.toggleDone(item)"
        >
          <Icon :name="item.done ? 'refresh' : 'check'" />
        </button>
        <button
          class="btn btn--ghost btn--sm btn--icon"
          type="button"
          aria-label="Maddeyi sil"
          title="Sil"
          @click="store.deleteItem(item)"
        >
          <Icon name="trash" />
        </button>
      </div>
    </div>
  </article>
</template>
