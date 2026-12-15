<script setup>
/* Dairesel geri sayım. deadline: yerel saatle bitiş anı (ms). */
import { ref, computed, onMounted, onBeforeUnmount } from "vue";

const props = defineProps({ deadline: { type: Number, required: true }, total: { type: Number, required: true }, size: { type: Number, default: 96 } });
const now = ref(Date.now());
let raf = 0;
const tick = () => {
  now.value = Date.now();
  raf = requestAnimationFrame(tick);
};
onMounted(() => (raf = requestAnimationFrame(tick)));
onBeforeUnmount(() => cancelAnimationFrame(raf));

const left = computed(() => Math.max(0, props.deadline - now.value));
const frac = computed(() => Math.min(1, left.value / (props.total * 1000)));
const secs = computed(() => Math.ceil(left.value / 1000));
const R = 44;
const C = 2 * Math.PI * R;
</script>

<template>
  <div class="cd" :class="{ 'cd--low': secs <= 5 && left > 0 }" :style="{ width: size + 'px', height: size + 'px' }" role="timer" :aria-label="`${secs} saniye kaldı`">
    <svg viewBox="0 0 100 100">
      <circle cx="50" cy="50" :r="R" class="cd__track" />
      <circle cx="50" cy="50" :r="R" class="cd__bar" :stroke-dasharray="C" :stroke-dashoffset="C * (1 - frac)" />
    </svg>
    <span class="cd__n num" :key="secs" :style="{ fontSize: size * 0.34 + 'px' }">{{ secs }}</span>
  </div>
</template>

<style scoped>
.cd { position: relative; display: grid; place-items: center; flex: none; }
.cd svg { position: absolute; inset: 0; transform: rotate(-90deg); }
.cd__track { fill: var(--surface); stroke: var(--border); stroke-width: 8; }
.cd__bar { fill: none; stroke: var(--accent); stroke-width: 8; stroke-linecap: round; transition: stroke 300ms; }
.cd--low .cd__bar { stroke: var(--danger); }
.cd__n { position: relative; font-weight: 700; animation: tickPop 400ms var(--ease); }
.cd--low .cd__n { color: var(--danger); }
@keyframes tickPop { from { transform: scale(1.35); opacity: 0.4; } to { transform: scale(1); opacity: 1; } }
</style>
