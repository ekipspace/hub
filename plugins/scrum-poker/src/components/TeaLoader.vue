<script setup>
/* Yükleniyor göstergesi: çay bardağı dolar, buhar yükselir. */
defineProps({ text: { type: String, default: "Yükleniyor..." } });
</script>

<template>
  <div class="tea-loader" role="status">
    <svg class="tea-loader__art" viewBox="0 0 64 64" aria-hidden="true">
      <defs>
        <clipPath id="teaGlass"><path d="M21 14h22l-3.400 14a5 5 0 0 0 0 2.600L43 46H21l3.400-15.400a5 5 0 0 0 0-2.600z" /></clipPath>
      </defs>
      <g clip-path="url(#teaGlass)"><rect class="tea-loader__fill" x="16" y="14" width="32" height="32" /></g>
      <path class="tea-loader__glass" d="M21 14h22l-3.400 14a5 5 0 0 0 0 2.600L43 46H21l3.400-15.400a5 5 0 0 0 0-2.600zM23.500 46l1 4h15l1-4M12 54h40" />
      <path class="tea-loader__steam" d="M28 10c-2-2.500 2-3.500 0-6M36 10c-2-2.500 2-3.500 0-6" />
    </svg>
    <span class="muted small">{{ text }}</span>
  </div>
</template>
