<script setup>
/* Kelime bulutu: sık yazılan büyük. Yerleşim spiral üzerinde çakışmasız kutu araması;
   önceki konumunda hâlâ sığan kelime yerinde kalır, böylece yeni kelime gelince bulut
   baştan karışmaz. Konum değişimleri CSS geçişiyle kayar, yeni kelime büyüyerek belirir. */
import { ref, computed, watch, onMounted, onBeforeUnmount, nextTick } from "vue";

const props = defineProps({
  words: { type: Array, default: () => [] }, // [[metin, sayı], ...]
  minSize: { type: Number, default: 16 },
  maxSize: { type: Number, default: 72 },
  removable: { type: Boolean, default: false },
});
const emit = defineEmits(["remove"]);

const box = ref(null);
const size = ref({ w: 0, h: 0 });
const placed = ref([]);
const memory = new Map(); // metin → { x, y } (merkeze göre)
let ro = null;
let ctx = null;

function measure(text, px) {
  if (!ctx) ctx = document.createElement("canvas").getContext("2d");
  ctx.font = `650 ${px}px Geist, system-ui, sans-serif`;
  return ctx.measureText(text).width;
}

const COLORS = 6;

function layout() {
  const { w, h } = size.value;
  if (!w || !h) return;
  const list = props.words.slice(0, 80);
  if (!list.length) {
    placed.value = [];
    return;
  }
  const maxCount = Math.max(...list.map((x) => x[1]));
  const minCount = Math.min(...list.map((x) => x[1]));
  // Az kelimede de alanı doldursun, çok kelimede küçülsün
  const scale = Math.max(0.45, Math.min(1, Math.sqrt((w * h) / 260000)));
  const maxPx = props.maxSize * scale * (list.length < 6 ? 1.15 : 1);
  const minPx = Math.max(12, props.minSize * scale);
  const rects = [];
  const out = [];
  const pad = 6;
  const hit = (r) => rects.some((o) => r.x < o.x + o.w && r.x + r.w > o.x && r.y < o.y + o.h && r.y + r.h > o.y);
  const inside = (r) => r.x >= -w / 2 && r.x + r.w <= w / 2 && r.y >= -h / 2 && r.y + r.h <= h / 2;

  list.forEach(([text, count], i) => {
    const k = maxCount === minCount ? 1 : (count - minCount) / (maxCount - minCount);
    const px = Math.round(minPx + (maxPx - minPx) * Math.sqrt(k));
    const tw = measure(text, px) + pad * 2;
    const th = px * 1.15 + pad;
    let rect = null;
    const prev = memory.get(text);
    if (prev) {
      const r = { x: prev.x - tw / 2, y: prev.y - th / 2, w: tw, h: th };
      if (inside(r) && !hit(r)) rect = r;
    }
    if (!rect) {
      const aspect = w / h;
      for (let t = 0; t < 600; t += 0.35) {
        const r0 = 4 * t;
        const cx = r0 * Math.cos(t) * Math.min(2, aspect);
        const cy = r0 * Math.sin(t);
        const r = { x: cx - tw / 2, y: cy - th / 2, w: tw, h: th };
        if (!inside(r)) {
          if (r0 > Math.max(w, h)) break;
          continue;
        }
        if (!hit(r)) {
          rect = r;
          break;
        }
      }
    }
    if (!rect) return; // sığmadı: en seyrek kelimeler düşer
    rects.push(rect);
    const cx = rect.x + rect.w / 2;
    const cy = rect.y + rect.h / 2;
    memory.set(text, { x: cx, y: cy });
    out.push({ text, count, px, x: cx, y: cy, color: i % COLORS, top: i === 0 && maxCount > 1 });
  });
  placed.value = out;
}

watch(() => props.words, () => nextTick(layout), { deep: true });
onMounted(() => {
  ro = new ResizeObserver(([e]) => {
    size.value = { w: e.contentRect.width, h: e.contentRect.height };
    memory.clear();
    layout();
  });
  ro.observe(box.value);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(layout);
});
onBeforeUnmount(() => ro && ro.disconnect());

const empty = computed(() => !props.words.length);
</script>

<template>
  <div ref="box" class="cloud" :class="{ 'cloud--empty': empty }">
    <slot v-if="empty" name="empty" />
    <TransitionGroup name="word">
      <component
        :is="removable ? 'button' : 'span'"
        v-for="w in placed"
        :key="w.text"
        class="cloud__w"
        :class="[`cloud__w--c${w.color}`, { 'cloud__w--top': w.top, 'cloud__w--btn': removable }]"
        :style="{ fontSize: w.px + 'px', transform: `translate(-50%, -50%) translate(${w.x}px, ${w.y}px)` }"
        :title="removable ? `${w.text} (${w.count}) · kaldırmak için tıkla` : `${w.text} (${w.count})`"
        :type="removable ? 'button' : undefined"
        @click="removable && emit('remove', w.text)"
      >{{ w.text }}</component>
    </TransitionGroup>
  </div>
</template>

<style scoped>
.cloud { position: relative; width: 100%; height: 100%; min-height: 220px; overflow: hidden; }
.cloud--empty { display: grid; place-items: center; }
.cloud__w {
  position: absolute; left: 50%; top: 50%;
  white-space: nowrap; font-weight: 650; line-height: 1.15; letter-spacing: -0.02em;
  transition: transform 700ms cubic-bezier(0.2, 0.9, 0.25, 1.1), font-size 700ms var(--ease), color 300ms;
  border: 0; background: none; padding: 0 3px; font-family: inherit; border-radius: 6px;
}
.cloud__w--btn { cursor: pointer; }
.cloud__w--btn:hover { background: var(--danger-soft); color: var(--danger) !important; text-decoration: line-through; }
.cloud__w--c0 { color: var(--accent); }
.cloud__w--c1 { color: var(--ink); }
.cloud__w--c2 { color: #b45309; }
.cloud__w--c3 { color: #6d28d9; }
.cloud__w--c4 { color: #be123c; }
.cloud__w--c5 { color: #0369a1; }
[data-theme="dark"] .cloud__w--c2 { color: #f0a94a; }
[data-theme="dark"] .cloud__w--c3 { color: #a78bfa; }
[data-theme="dark"] .cloud__w--c4 { color: #fb7185; }
[data-theme="dark"] .cloud__w--c5 { color: #38bdf8; }
.cloud__w--top { animation: glow 2.4s ease-in-out infinite; }
@keyframes glow { 50% { text-shadow: 0 0 18px color-mix(in srgb, var(--accent) 45%, transparent); } }
.word-enter-active { animation: pop 650ms cubic-bezier(0.2, 1.4, 0.4, 1) both; }
.word-leave-active { transition: opacity 300ms; }
.word-leave-to { opacity: 0; }
@keyframes pop { from { opacity: 0; scale: 0.2; } 60% { opacity: 1; scale: 1.18; } to { scale: 1; } }
@media (prefers-reduced-motion: reduce) {
  .cloud__w { transition: none; }
  .cloud__w--top, .word-enter-active { animation: none; }
}
</style>
