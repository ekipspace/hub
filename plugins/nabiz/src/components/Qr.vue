<script setup>
/* Katılım linkinin QR kodu. Kütüphane pakete gömülüdür (dış servis yok). */
import { ref, watchEffect } from "vue";
import QRCode from "qrcode";

const props = defineProps({ text: { type: String, required: true } });
const svg = ref("");

watchEffect(async () => {
  try {
    svg.value = await QRCode.toString(props.text, { type: "svg", margin: 1, errorCorrectionLevel: "M", color: { dark: "#14213d", light: "#ffffff" } });
  } catch {
    svg.value = "";
  }
});
</script>

<template>
  <div class="qr" role="img" :aria-label="`Katılım linkinin QR kodu: ${text}`" v-html="svg"></div>
</template>

<style scoped>
.qr { background: #fff; border-radius: var(--r-md); padding: 6px; line-height: 0; }
.qr :deep(svg) { width: 100%; height: auto; display: block; }
</style>
