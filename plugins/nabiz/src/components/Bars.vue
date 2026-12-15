<script setup>
/* Seçenek sonuçları: büyüyen yatay çubuklar. correct verilirse doğru seçenek vurgulanır. */
import { computed } from "vue";
import AnimatedNumber from "./AnimatedNumber.vue";
import Icon from "./Icon.vue";

const props = defineProps({
  options: { type: Array, required: true },
  counts: { type: Array, default: () => [] },
  correct: { type: Number, default: -1 },
  mine: { type: Number, default: -1 },
  big: { type: Boolean, default: false },
});
const total = computed(() => props.counts.reduce((a, b) => a + b, 0));
const max = computed(() => Math.max(1, ...props.counts));
</script>

<template>
  <ol class="bars" :class="{ 'bars--big': big, 'bars--judged': correct >= 0 }">
    <li v-for="(o, i) in options" :key="i" class="bar" :class="{ 'bar--ok': i === correct, 'bar--mine': i === mine }" :style="{ '--i': i }">
      <div class="bar__label">
        <span class="opt-chip" :data-opt="i">{{ String.fromCharCode(65 + i) }}</span>
        <span class="bar__text">{{ o }}</span>
        <Icon v-if="i === correct" name="check" class="bar__check" />
        <span class="bar__num"><AnimatedNumber :value="counts[i] || 0" /><span class="muted"> · {{ total ? Math.round(((counts[i] || 0) * 100) / total) : 0 }}%</span></span>
      </div>
      <div class="bar__track">
        <div class="bar__fill" :data-opt="i" :style="{ transform: `scaleX(${(counts[i] || 0) / max})` }"></div>
      </div>
    </li>
  </ol>
</template>

<style scoped>
.bars { list-style: none; margin: 0; padding: 0; display: grid; gap: var(--s4); }
.bar { animation: rise 500ms var(--ease) both; animation-delay: calc(var(--i) * 70ms); }
.bar__label { display: flex; align-items: center; gap: var(--s2); margin-bottom: 6px; font-weight: 500; }
.bar__text { min-width: 0; overflow-wrap: anywhere; }
.bar__num { margin-left: auto; white-space: nowrap; font-weight: 600; }
.bar__check { color: var(--ok); }
.bar__track { height: 14px; border-radius: var(--pill, 999px); background: var(--surface-sunken); border: 1px solid var(--border); overflow: hidden; }
.bar__fill { height: 100%; width: 100%; transform-origin: left; transition: transform 700ms cubic-bezier(0.2, 0.9, 0.25, 1.15), opacity 400ms; border-radius: inherit; background: var(--opt-color); }
.bars--big { gap: var(--s5); }
.bars--big .bar__label { font-size: clamp(16px, 1.6vw, 24px); }
.bars--big .bar__track { height: clamp(18px, 2.4vh, 30px); }
.bars--judged .bar:not(.bar--ok) { opacity: 0.45; }
.bars--judged .bar--ok .bar__track { box-shadow: 0 0 0 3px var(--ok-soft); border-color: var(--ok); }
.bar--mine .bar__text { text-decoration: underline; text-decoration-thickness: 2px; text-underline-offset: 4px; }
@keyframes rise { from { opacity: 0; transform: translateY(10px); } }
</style>
