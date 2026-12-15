<script setup>
import { onBeforeUnmount, ref } from "vue";
import { EMOJI_GROUPS, EMOJI_HINT } from "../emoji";

/* Kart yazarken emoji seçici: düğmeye basınca küçük bir pano açılır, seçilen emoji
   yazılan metne imlecin olduğu yere girer. Esc ya da dışarı tıklama kapatır. */
const props = defineProps({
  label: { type: String, default: "Emoji ekle" },
  disabled: { type: Boolean, default: false },
});
const emit = defineEmits(["pick"]);

const open = ref(false);
const root = ref(null);
/* Pano sabit konumda açılır: board yatay kaydırılabildiği için içinde açılsa kenarda kesilirdi */
const place = ref({});
const PANEL_W = 300;

function measure() {
  const btn = root.value && root.value.querySelector(".emoji__toggle");
  if (!btn) return;
  const r = btn.getBoundingClientRect();
  const left = Math.min(Math.max(8, r.right - PANEL_W), window.innerWidth - PANEL_W - 8);
  const above = r.top > 280;
  place.value = above
    ? { left: `${left}px`, bottom: `${window.innerHeight - r.top + 8}px` }
    : { left: `${left}px`, top: `${r.bottom + 8}px` };
}

function onDoc(e) {
  if (root.value && !root.value.contains(e.target)) close();
}
function onKey(e) {
  if (e.key === "Escape") close();
}
function toggle() {
  if (open.value) return close();
  measure();
  open.value = true;
  window.addEventListener("resize", close);
  window.addEventListener("scroll", measure, true);
  document.addEventListener("pointerdown", onDoc);
  document.addEventListener("keydown", onKey);
}
function close() {
  open.value = false;
  window.removeEventListener("resize", close);
  window.removeEventListener("scroll", measure, true);
  document.removeEventListener("pointerdown", onDoc);
  document.removeEventListener("keydown", onKey);
}
function pick(e) {
  emit("pick", e);
}
onBeforeUnmount(close);
</script>

<template>
  <div ref="root" class="emoji">
    <button
      class="btn btn--icon emoji__toggle"
      type="button"
      :aria-label="props.label"
      :aria-expanded="open"
      title="Emoji ekle"
      :disabled="disabled"
      @click="toggle"
    >
      <span aria-hidden="true">😊</span>
    </button>
    <Transition name="emoji-pop">
      <div v-if="open" class="emoji__panel" role="dialog" aria-label="Emoji seç" :style="place">
        <section v-for="g in EMOJI_GROUPS" :key="g.name" class="emoji__group">
          <h4 class="emoji__title">{{ g.name }}</h4>
          <div class="emoji__grid">
            <button v-for="e in g.list" :key="e" class="emoji__item" type="button" :aria-label="e" @click="pick(e)">
              {{ e }}
            </button>
          </div>
        </section>
        <p class="emoji__hint">{{ EMOJI_HINT }}</p>
      </div>
    </Transition>
  </div>
</template>
