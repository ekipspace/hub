<script setup>
import { ref } from "vue";
import { NModal, NCard, NInput, NButton } from "naive-ui";
import { useBoardStore } from "../stores/board";

const store = useBoardStore();
const visible = ref(false);
const name = ref("");

function open() {
  name.value = store.getSavedName();
  visible.value = true;
}

function submit() {
  const n = name.value.trim();
  if (!n) return;
  store.saveName(n);
  visible.value = false;
}

defineExpose({ open });
</script>

<template>
  <NModal v-model:show="visible">
    <NCard style="width: 380px" title="Board'a katıl" :bordered="false" size="small" role="dialog" aria-modal="true">
      <p class="dialog-sub">Bu retro oturumunda seni nasıl tanıyalım?</p>
      <form class="name-form" @submit.prevent="submit">
        <NInput v-model:value="name" maxlength="40" placeholder="Adın (örn. Mustafa)" autofocus />
        <NButton type="info" attr-type="submit">Katıl</NButton>
      </form>
    </NCard>
  </NModal>
</template>
