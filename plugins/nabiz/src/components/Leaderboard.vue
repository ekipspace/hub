<script setup>
/* Skor tablosu: önce önceki sıralama görünür, sonra yeni puanlarla satırlar yer değiştirir. */
import { ref, computed, onMounted, onBeforeUnmount } from "vue";
import AnimatedNumber from "./AnimatedNumber.vue";
import { reducedMotion } from "../base";

const props = defineProps({
  rows: { type: Array, required: true }, // [{ pid, name, score, prev }]
  limit: { type: Number, default: 8 },
  highlight: { type: String, default: "" },
});
const settled = ref(reducedMotion());
let timer = 0;
onMounted(() => (timer = setTimeout(() => (settled.value = true), 900)));
onBeforeUnmount(() => clearTimeout(timer));

const ordered = computed(() => {
  const key = settled.value ? "score" : "prev";
  return [...props.rows].sort((a, b) => (b[key] ?? b.score) - (a[key] ?? a.score) || a.name.localeCompare(b.name, "tr")).slice(0, props.limit);
});
</script>

<template>
  <TransitionGroup tag="ol" name="rank" class="lb">
    <li v-for="(r, i) in ordered" :key="r.pid" class="lb__row" :class="{ 'lb__row--me': r.pid === highlight, [`lb__row--p${i + 1}`]: i < 3 }" :style="{ '--i': i }">
      <span class="lb__pos num">{{ i + 1 }}</span>
      <span class="lb__name">{{ r.name }}</span>
      <span v-if="settled && r.score > (r.prev ?? r.score)" class="lb__gain num">+{{ r.score - (r.prev ?? r.score) }}</span>
      <span class="lb__score"><AnimatedNumber :value="settled ? r.score : r.prev ?? r.score" :duration="1100" /></span>
    </li>
  </TransitionGroup>
</template>

<style scoped>
.lb { list-style: none; margin: 0; padding: 0; display: grid; gap: var(--s2); position: relative; }
.lb__row {
  display: flex; align-items: center; gap: var(--s3);
  padding: var(--s3) var(--s4); border-radius: var(--r-lg);
  background: var(--surface); border: 1px solid var(--border);
  font-size: clamp(16px, 1.5vw, 22px); font-weight: 600;
  animation: slideIn 450ms var(--ease) both; animation-delay: calc(var(--i) * 60ms);
}
.lb__pos { width: 2em; height: 2em; display: grid; place-items: center; border-radius: 50%; background: var(--surface-sunken); color: var(--muted); font-size: 0.8em; flex: none; }
.lb__row--p1 .lb__pos { background: #facc15; color: #422006; }
.lb__row--p2 .lb__pos { background: #cbd5e1; color: #1e293b; }
.lb__row--p3 .lb__pos { background: #f0b27a; color: #431407; }
.lb__row--p1 { border-color: #facc15; box-shadow: 0 6px 20px -10px #ca8a04; }
.lb__name { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.lb__gain { margin-left: auto; color: var(--ok); font-size: 0.75em; animation: gain 600ms cubic-bezier(0.2, 1.4, 0.4, 1) both; }
.lb__score { margin-left: auto; font-variant-numeric: tabular-nums; }
.lb__gain + .lb__score { margin-left: var(--s3); }
.lb__row--me { border-color: var(--accent); background: var(--accent-soft); }
.rank-move { transition: transform 800ms cubic-bezier(0.3, 1.2, 0.4, 1); }
@keyframes slideIn { from { opacity: 0; transform: translateX(-24px); } }
@keyframes gain { from { opacity: 0; transform: translateY(8px) scale(0.6); } }
@media (prefers-reduced-motion: reduce) { .lb__row, .lb__gain { animation: none; } .rank-move { transition: none; } }
</style>
