<script setup>
defineProps({ name: { type: String, required: true }, size: { type: String, default: "" } });
</script>

<template>
  <svg :class="['icon', size && `icon--${size}`]" aria-hidden="true">
    <use :href="`../../assets/icons.svg#${name}`" />
  </svg>
</template>
