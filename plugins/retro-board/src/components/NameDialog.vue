<script setup>
import { ref } from "vue";
import { NModal, NInput } from "naive-ui";
import { useBoardStore } from "../stores/board";

const store = useBoardStore();
const visible = ref(false);
const name = ref("");
const error = ref(false);
const inputEl = ref(null);

function open() {
  name.value = store.getSavedName();
  error.value = false;
  visible.value = true;
}

function submit() {
  const n = name.value.trim();
  if (!n) {
    error.value = true;
    inputEl.value?.focus();
    return;
  }
  store.saveName(n);
  visible.value = false;
}

defineExpose({ open });
</script>

<template>
  <NModal v-model:show="visible" preset="card" class="rb-modal rb-modal--sm" title="Board'a katıl" bordered :closable="false">
    <form class="rb-form" novalidate @submit.prevent="submit">
      <p class="muted small">Bu retro oturumunda seni nasıl tanıyalım?</p>
      <div class="field">
        <label class="field__label" for="nameInput">Adın</label>
        <NInput
          ref="inputEl"
          v-model:value="name"
          maxlength="40"
          placeholder="örn. Mustafa"
          :status="error ? 'error' : undefined"
          :input-props="{
            id: 'nameInput',
            autocomplete: 'off',
            'aria-invalid': error ? 'true' : null,
            'aria-describedby': error ? 'nameError' : null,
          }"
          @update:value="error = false"
        />
        <p v-if="error" id="nameError" class="field__error">Katılmak için bir ad yaz; kartlarında bu ad görünür.</p>
      </div>
      <div class="rb-form__actions">
        <button class="btn btn--primary" type="submit">Katıl</button>
      </div>
    </form>
  </NModal>
</template>
