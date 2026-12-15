<script setup>
import { ref, computed, watch, nextTick } from "vue";
import { NInput } from "naive-ui";
import { useBoardStore } from "../stores/board";
import { markerColor } from "../markers";
import Icon from "./Icon.vue";
import RetroCard from "./RetroCard.vue";
import EmojiPicker from "./EmojiPicker.vue";

const props = defineProps({
  column: { type: Object, required: true },
  index: { type: Number, default: 0 },
});

const store = useBoardStore();
const draft = ref("");

const pickedGif = computed(() => store.pickedGifFor(props.column.key));
const items = computed(() => store.itemsByCol(props.column.key));
const count = computed(() => items.value.length);
const headingId = computed(() => `col-${props.column.key}`);

/* Kendi eklediğin kart listenin sonuna gelir: kolon kendi içinde kayıyorsa görünür kalsın.
   Başkasının eklediği kartta kaydırma yapılmaz, okuduğun yer kaymasın. */
const cardsEl = ref(null);
let ownAdds = 0; // gönderilmiş, listeye düşmesi beklenen kendi kartların
watch(count, async (now, before) => {
  if (now > before && ownAdds > 0) {
    ownAdds = Math.max(0, ownAdds - (now - before));
    await nextTick();
    const el = cardsEl.value;
    if (el) el.scrollTop = el.scrollHeight;
  }
});

function submit() {
  if (store.roomGone) return;
  const text = draft.value.trim();
  const gif = pickedGif.value
    ? { url: pickedGif.value.url, width: pickedGif.value.width, height: pickedGif.value.height }
    : null;
  if (!text && !gif) return;
  ownAdds++;
  store.addItem(props.column.key, text, gif);
  draft.value = "";
  store.clearPickedGif(props.column.key);
}

/* Seçilen emoji imlecin olduğu yere girer; imleç bilinmiyorsa sona eklenir. */
const inputRef = ref(null);
function insertEmoji(emoji) {
  const el = inputRef.value && inputRef.value.textareaElRef;
  const text = draft.value;
  if (el && typeof el.selectionStart === "number") {
    const at = el.selectionStart;
    const end = el.selectionEnd;
    draft.value = text.slice(0, at) + emoji + text.slice(end);
    nextTick(() => {
      el.focus();
      el.setSelectionRange(at + emoji.length, at + emoji.length);
    });
  } else {
    draft.value = text + emoji;
  }
}

function onKeydown(e) {
  if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
    e.preventDefault();
    submit();
  }
}
</script>

<template>
  <section class="lane" :aria-labelledby="headingId">
    <header class="lane__head">
      <span class="marker" :style="{ background: markerColor(index) }" aria-hidden="true"></span>
      <h3 :id="headingId" class="lane__title">{{ column.label }}</h3>
      <span class="badge" :title="`${count} madde`">{{ count }}<span class="sr-only"> madde</span></span>
    </header>

    <div ref="cardsEl" class="lane__cards">
      <TransitionGroup name="cards">
        <RetroCard v-for="item in items" :key="item.id" :item="item" />
      </TransitionGroup>
      <p v-if="!count" class="lane__empty">Henüz madde yok. İlkini aşağıdan ekle.</p>
    </div>

    <form class="composer" @submit.prevent="submit">
      <div v-if="pickedGif" class="composer__gif">
        <img :src="pickedGif.url" :alt="pickedGif.title || 'Seçilen GIF'" />
        <span class="badge badge--accent">GIF hazır</span>
        <button
          class="btn btn--ghost btn--sm btn--icon"
          type="button"
          aria-label="Seçilen GIF'i kaldır"
          title="Seçilen GIF'i kaldır"
          @click="store.clearPickedGif(column.key)"
        >
          <Icon name="x" />
        </button>
      </div>

      <div class="composer__row">
        <NInput
          ref="inputRef"
          v-model:value="draft"
          type="textarea"
          :autosize="{ minRows: 1, maxRows: 4 }"
          :disabled="store.roomGone"
          :input-props="{ 'aria-label': `${column.label}: yeni madde` }"
          placeholder="Madde ekle..."
          @keydown="onKeydown"
        />
        <EmojiPicker :label="`${column.label}: emoji ekle`" :disabled="store.roomGone" @pick="insertEmoji" />
        <button
          v-if="store.features.gifs"
          class="btn"
          type="button"
          :disabled="store.roomGone"
          :aria-label="`${column.label}: GIF ekle`"
          title="GIF ekle"
          @click="store.openGifPicker(column.key)"
        >
          GIF
        </button>
        <button
          class="btn"
          type="submit"
          :disabled="store.roomGone"
          :aria-label="`${column.label}: maddeyi ekle`"
          title="Maddeyi ekle (Enter)"
        >
          <Icon name="plus" /><span>Ekle</span>
        </button>
      </div>
    </form>
  </section>
</template>
