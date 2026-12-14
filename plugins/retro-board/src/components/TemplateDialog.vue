<script setup>
import { ref } from "vue";
import { NModal, NCard, NTag } from "naive-ui";
import { useBoardStore } from "../stores/board";

const store = useBoardStore();
const visible = ref(false);
const templates = ref([]);

async function open() {
  visible.value = true;
  try {
    const res = await fetch("/api/templates");
    templates.value = await res.json();
  } catch {
    templates.value = [];
  }
}

defineExpose({ open });
</script>

<template>
  <NModal v-model:show="visible">
    <NCard style="width: 640px; max-width: 94vw" title="Yeni retro board" :bordered="false" size="small" role="dialog" aria-modal="true">
      <p class="dialog-sub">Bir format seç — board bu şablona göre kurulur.</p>
      <div class="template-grid">
        <button v-for="t in templates" :key="t.id" class="template-card" type="button" @click="store.createRoom(t.id)">
          <p class="template-name">{{ t.name }}</p>
          <p class="template-desc">{{ t.description }}</p>
          <div class="template-cols">
            <NTag
              v-for="c in t.columns"
              :key="c.key"
              size="small"
              :bordered="true"
              :color="{ borderColor: c.accent, textColor: c.accent }"
            >{{ c.label }}</NTag>
          </div>
        </button>
      </div>
    </NCard>
  </NModal>
</template>
