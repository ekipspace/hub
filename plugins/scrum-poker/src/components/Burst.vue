<script setup>
/* Uzlaşı kutlaması: masanın ortasından saçılan küçük kart parçaları. Yalnızca hub renkleri. */
const COLORS = ["var(--accent)", "var(--ink)", "var(--ok)", "var(--accent-soft)", "var(--border-strong)"];
const pieces = Array.from({ length: 36 }, (_, i) => {
  const angle = (i / 36) * Math.PI * 2 + Math.random() * 0.4;
  const dist = 110 + Math.random() * 160;
  return {
    i,
    style: {
      "--x": `${Math.cos(angle) * dist}px`,
      "--y": `${Math.sin(angle) * dist * 0.7 - 40}px`,
      "--r": `${Math.round(Math.random() * 540 - 270)}deg`,
      "--d": `${Math.round(Math.random() * 120)}ms`,
      "--w": `${6 + Math.round(Math.random() * 6)}px`,
      background: COLORS[i % COLORS.length],
    },
  };
});
</script>

<template>
  <div class="burst" aria-hidden="true">
    <span v-for="p in pieces" :key="p.i" class="burst__piece" :style="p.style"></span>
  </div>
</template>
