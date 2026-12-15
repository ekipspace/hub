<script setup>
/* Hub ikon sprite'ından tek ikon. href bilerek dinamik bağlanır: sabit yazılırsa Vue
   derleyicisi yolu bir modül importuna çevirir ve ../../assets (hub'ın ortak dosyaları)
   plugin kaynağında bulunmadığı için derleme kırılır. Yol sayfa adresine göre çözülür. */
defineProps({
  name: { type: String, required: true },
  size: { type: String, default: "sm" }, // "sm" (16px), "" (20px), "lg" (22px)
});
</script>

<template>
  <svg class="icon" :class="size ? `icon--${size}` : null" aria-hidden="true" focusable="false">
    <use :href="`../../assets/icons.svg#${name}`" />
  </svg>
</template>
