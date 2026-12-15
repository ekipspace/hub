<script setup>
import { ref } from "vue";

const dlg = ref(null);
const state = ref({ title: "", body: "", action: "" });
let settle = null;

/* Geri alınamayan işlemler için onay (tarayıcının confirm() kutusu yerine) */
function ask(opts) {
  state.value = opts;
  dlg.value.showModal();
  return new Promise((resolve) => (settle = resolve));
}

function onClose() {
  if (settle) settle(dlg.value.returnValue === "ok");
  settle = null;
}

defineExpose({ ask });
</script>

<template>
  <dialog ref="dlg" class="dialog dialog--sm" role="alertdialog" aria-labelledby="cfTitle" @close="onClose">
    <form method="dialog">
      <div class="dialog__head"><h2 id="cfTitle">{{ state.title }}</h2></div>
      <div class="dialog__body"><p class="muted">{{ state.body }}</p></div>
      <div class="dialog__foot">
        <button class="btn" value="cancel">Vazgeç</button>
        <button class="btn btn--danger" value="ok">{{ state.action }}</button>
      </div>
    </form>
  </dialog>
</template>
