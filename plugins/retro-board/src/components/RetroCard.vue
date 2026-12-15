<script setup>
import { ref, computed, watch } from "vue";
import { useBoardStore } from "../stores/board";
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

/* 👍 / 👎: sayı değişince rozet zıplar (yalnızca artınca, azalınca sessiz) */
const myVote = computed(() => store.myVotes[props.item.id] || 0);
const bump = ref({ up: 0, down: 0 });
watch(
  () => [props.item.likes || 0, props.item.dislikes || 0],
  ([up, down], [prevUp, prevDown]) => {
    if (up > prevUp) bump.value = { ...bump.value, up: bump.value.up + 1 };
    if (down > prevDown) bump.value = { ...bump.value, down: bump.value.down + 1 };
  },
);

const editable = computed(() => store.canEdit(props.item) && !store.roomGone);
const isAction = computed(() => store.isActionCol(props.item.col));
/* Metinsiz kart: GIF'li kartta ne yapılacağını söyler, GIF'i de yoksa kart boştur */
const placeholder = computed(() => {
  if (props.item.text) return "";
  return props.item.gif && props.item.gif.url ? "Metin ekle..." : "Boş kart...";
});
</script>

<template>
  <article class="rcard" :class="{ 'is-done': item.done, 'is-mine': item.mine }">
    <div
      ref="textEl"
      class="rcard__text"
      :contenteditable="editable ? 'true' : 'false'"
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
        v-if="editable"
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
        {{ item.author }}
      </span>

      <div class="react" role="group" aria-label="Karta tepki">
        <button
          :key="`up${bump.up}`"
          class="react__btn"
          :class="{ 'is-on': myVote === 1, 'is-bump': bump.up > 0 }"
          type="button"
          :aria-pressed="myVote === 1"
          :aria-label="`Beğen, ${item.likes || 0} beğeni`"
          :title="myVote === 1 ? 'Beğeniyi geri al' : 'Beğen'"
          :disabled="store.roomGone"
          @click="store.react(item, 1)"
        >
          <span class="react__emoji" aria-hidden="true">👍</span><span class="react__num">{{ item.likes || 0 }}</span>
        </button>
        <button
          :key="`down${bump.down}`"
          class="react__btn react__btn--down"
          :class="{ 'is-on': myVote === -1, 'is-bump': bump.down > 0 }"
          type="button"
          :aria-pressed="myVote === -1"
          :aria-label="`Beğenme, ${item.dislikes || 0} beğenmeme`"
          :title="myVote === -1 ? 'Geri al' : 'Beğenme'"
          :disabled="store.roomGone"
          @click="store.react(item, -1)"
        >
          <span class="react__emoji" aria-hidden="true">👎</span><span class="react__num">{{ item.dislikes || 0 }}</span>
        </button>
      </div>

      <div v-if="editable" class="rcard__actions">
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
