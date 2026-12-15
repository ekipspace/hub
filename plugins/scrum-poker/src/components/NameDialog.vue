<script setup>
import { ref, nextTick } from "vue";
import { store, join } from "../store";

const dlg = ref(null);
const input = ref(null);
const name = ref("");
const spectator = ref(false);
const error = ref(false);

async function open() {
  name.value = store.me.name;
  spectator.value = store.me.spectator;
  error.value = false;
  dlg.value.showModal();
  await nextTick();
  input.value.focus();
}

function submit() {
  const n = name.value.trim();
  if (!n) {
    error.value = true;
    input.value.focus();
    return;
  }
  join(n, spectator.value);
  dlg.value.close();
}

/* Ad verilmeden kapatılmasın: odada adsız oy olmaz */
function onCancel(e) {
  if (!store.me.name) e.preventDefault();
}

defineExpose({ open });
</script>

<template>
  <dialog ref="dlg" class="dialog dialog--sm" aria-labelledby="nameTitle" @cancel="onCancel">
    <form novalidate @submit.prevent="submit">
      <div class="dialog__head"><h2 id="nameTitle">Masaya otur</h2></div>
      <div class="dialog__body stack">
        <div class="field">
          <label class="field__label" for="nameInput">Adın</label>
          <input
            id="nameInput"
            ref="input"
            v-model="name"
            class="input"
            maxlength="40"
            autocomplete="off"
            placeholder="örn. Zeynep"
            :aria-invalid="error ? 'true' : null"
            :aria-describedby="error ? 'nameError' : null"
            @input="error = false"
          />
          <p v-if="error" id="nameError" class="field__error">Masada görünecek bir ad yaz.</p>
        </div>
        <label class="spectate">
          <input v-model="spectator" class="check" type="checkbox" />
          <span>
            <strong>Sadece izliyorum</strong>
            <span class="muted small">Oy vermem; masada yerim olmaz (ör. ürün sahibi, misafir).</span>
          </span>
        </label>
      </div>
      <div class="dialog__foot">
        <button class="btn btn--primary" type="submit">{{ store.joined ? "Kaydet" : "Katıl" }}</button>
      </div>
    </form>
  </dialog>
</template>
