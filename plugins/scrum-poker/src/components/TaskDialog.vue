<script setup>
import { ref, nextTick, computed } from "vue";
import { addTasks, updateTask } from "../store";

const dlg = ref(null);
const titleEl = ref(null);
const mode = ref("one"); // one | bulk
const editing = ref(null);
const form = ref({ title: "", description: "", link: "" });
const bulk = ref("");
const error = ref("");

const bulkTitles = computed(() =>
  bulk.value
    .split("\n")
    .map((l) => l.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, "").trim())
    .filter(Boolean)
    .slice(0, 50)
);

async function open(task) {
  editing.value = task || null;
  mode.value = "one";
  form.value = task
    ? { title: task.title, description: task.description, link: task.link }
    : { title: "", description: "", link: "" };
  bulk.value = "";
  error.value = "";
  dlg.value.showModal();
  await nextTick();
  titleEl.value && titleEl.value.focus();
}

function submit() {
  error.value = "";
  if (mode.value === "bulk") {
    if (!bulkTitles.value.length) {
      error.value = "Her satıra bir task başlığı yaz.";
      return;
    }
    addTasks(bulkTitles.value.map((title) => ({ title })));
    dlg.value.close();
    return;
  }
  const f = form.value;
  if (!f.title.trim()) {
    error.value = "Task'ın bir başlığı olmalı.";
    titleEl.value.focus();
    return;
  }
  if (f.link.trim() && !/^https?:\/\/\S+$/i.test(f.link.trim())) {
    error.value = "Link http:// ya da https:// ile başlamalı.";
    return;
  }
  const payload = { title: f.title.trim(), description: f.description.trim(), link: f.link.trim() };
  if (editing.value) updateTask({ id: editing.value.id, ...payload });
  else addTasks([payload]);
  dlg.value.close();
}

defineExpose({ open });
</script>

<template>
  <dialog ref="dlg" class="dialog" aria-labelledby="taskTitle">
    <form novalidate @submit.prevent="submit">
      <div class="dialog__head">
        <h2 id="taskTitle">{{ editing ? "Task'ı düzenle" : "Task ekle" }}</h2>
        <span class="spacer"></span>
        <div v-if="!editing" class="seg" role="group" aria-label="Ekleme biçimi">
          <button type="button" class="seg__btn" :aria-pressed="mode === 'one'" @click="mode = 'one'">Tek task</button>
          <button type="button" class="seg__btn" :aria-pressed="mode === 'bulk'" @click="mode = 'bulk'">Toplu</button>
        </div>
      </div>

      <div v-if="mode === 'one'" class="dialog__body stack">
        <div class="field">
          <label class="field__label" for="tTitle">Başlık</label>
          <input id="tTitle" ref="titleEl" v-model="form.title" class="input" maxlength="200" placeholder="örn. Giriş ekranına şifremi unuttum akışı" />
        </div>
        <div class="field">
          <label class="field__label" for="tDesc">Açıklama ve detaylar</label>
          <textarea id="tDesc" v-model="form.description" class="textarea" rows="6" maxlength="2000"
            placeholder="Kabul kriterleri, kapsam, bilinen riskler... Herkes oylamadan önce bunu okur."></textarea>
          <p class="field__hint">{{ form.description.length }}/2000</p>
        </div>
        <div class="field">
          <label class="field__label" for="tLink">Link <span class="muted">(isteğe bağlı)</span></label>
          <input id="tLink" v-model="form.link" class="input" maxlength="500" placeholder="https://jira.../PROJ-123" />
        </div>
        <p v-if="error" class="field__error">{{ error }}</p>
      </div>

      <div v-else class="dialog__body stack">
        <div class="field">
          <label class="field__label" for="tBulk">Her satır bir task</label>
          <textarea id="tBulk" v-model="bulk" class="textarea" rows="8"
            placeholder="Şifremi unuttum akışı&#10;Profil fotoğrafı yükleme&#10;Bildirim tercihleri"></textarea>
          <p class="field__hint">{{ bulkTitles.length }} task eklenecek (en çok 50). Açıklamaları sonra düzenleyebilirsin.</p>
        </div>
        <p v-if="error" class="field__error">{{ error }}</p>
      </div>

      <div class="dialog__foot">
        <button class="btn" type="button" @click="dlg.close()">Vazgeç</button>
        <button class="btn btn--primary" type="submit">
          {{ editing ? "Kaydet" : mode === "bulk" ? `${bulkTitles.length || ""} task ekle` : "Ekle" }}
        </button>
      </div>
    </form>
  </dialog>
</template>
