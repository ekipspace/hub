<script setup>
/* Kutlama: kısa süreli renkli kâğıt yağmuru (canvas). Hareketi azalt açıksa çizilmez. */
import { ref, onMounted, onBeforeUnmount } from "vue";
import { reducedMotion } from "../base";

const props = defineProps({ count: { type: Number, default: 160 }, duration: { type: Number, default: 4200 } });
const cv = ref(null);
let raf = 0;
const COLORS = ["#0f766e", "#14b8a6", "#f59e0b", "#e11d48", "#6d28d9", "#0369a1", "#facc15"];

onMounted(() => {
  if (reducedMotion()) return;
  const c = cv.value;
  const ctx = c.getContext("2d");
  const dpr = window.devicePixelRatio || 1;
  const resize = () => {
    c.width = c.clientWidth * dpr;
    c.height = c.clientHeight * dpr;
  };
  resize();
  const W = () => c.width;
  const H = () => c.height;
  const parts = Array.from({ length: props.count }, () => ({
    x: Math.random() * W(),
    y: -Math.random() * H() * 0.6,
    vx: (Math.random() - 0.5) * 3 * dpr,
    vy: (2 + Math.random() * 3) * dpr,
    r: Math.random() * Math.PI,
    vr: (Math.random() - 0.5) * 0.3,
    w: (6 + Math.random() * 6) * dpr,
    h: (8 + Math.random() * 8) * dpr,
    c: COLORS[(Math.random() * COLORS.length) | 0],
  }));
  const t0 = performance.now();
  const step = (now) => {
    const t = now - t0;
    ctx.clearRect(0, 0, W(), H());
    ctx.globalAlpha = t > props.duration - 800 ? Math.max(0, (props.duration - t) / 800) : 1;
    for (const p of parts) {
      p.x += p.vx + Math.sin((t + p.r * 500) / 400) * dpr;
      p.y += p.vy;
      p.r += p.vr;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.r);
      ctx.fillStyle = p.c;
      ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h * Math.abs(Math.cos(p.r * 2)));
      ctx.restore();
    }
    if (t < props.duration) raf = requestAnimationFrame(step);
    else ctx.clearRect(0, 0, W(), H());
  };
  raf = requestAnimationFrame(step);
});
onBeforeUnmount(() => cancelAnimationFrame(raf));
</script>

<template>
  <canvas ref="cv" class="confetti" aria-hidden="true"></canvas>
</template>

<style scoped>
.confetti { position: fixed; inset: 0; width: 100%; height: 100%; pointer-events: none; z-index: 200; }
</style>
