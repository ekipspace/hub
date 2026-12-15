<script setup>
/* Değer değişince sayarak ilerleyen sayı (skorlar, oy sayıları) */
import { ref, watch, onBeforeUnmount } from "vue";
import { reducedMotion } from "../base";

const props = defineProps({ value: { type: Number, default: 0 }, from: { type: Number, default: null }, duration: { type: Number, default: 900 }, delay: { type: Number, default: 0 } });
const shown = ref(props.from ?? props.value);
let raf = 0;
let t0 = 0;
let timer = 0;

function run(to) {
  cancelAnimationFrame(raf);
  clearTimeout(timer);
  const start = shown.value;
  if (reducedMotion() || start === to) {
    shown.value = to;
    return;
  }
  timer = setTimeout(() => {
    t0 = performance.now();
    const step = (now) => {
      const k = Math.min(1, (now - t0) / props.duration);
      const e = 1 - Math.pow(1 - k, 3);
      shown.value = Math.round(start + (to - start) * e);
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
  }, props.delay);
}

watch(() => props.value, run);
run(props.value);
onBeforeUnmount(() => {
  cancelAnimationFrame(raf);
  clearTimeout(timer);
});
</script>

<template>
  <span class="num">{{ shown.toLocaleString("tr-TR") }}</span>
</template>
