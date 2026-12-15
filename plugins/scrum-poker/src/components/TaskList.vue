<script setup>
import { computed, ref } from "vue";
import { store, isOwner, startTask, deleteTask } from "../store";
import { totalPoints, fmt, BREAK } from "../scales";
import Icon from "./Icon.vue";
import TaskDialog from "./TaskDialog.vue";
import ConfirmDialog from "./ConfirmDialog.vue";

const taskDialog = ref(null);
const confirm = ref(null);

const done = computed(() => store.tasks.filter((t) => t.status === "done").length);
const total = computed(() => totalPoints(store.tasks));
const pct = computed(() => (store.tasks.length ? (done.value / store.tasks.length) * 100 : 0));

const STATUS = {
  pending: { text: "Bekliyor", cls: "" },
  voting: { text: "Oylanıyor", cls: "badge--accent" },
  revealed: { text: "Açıldı", cls: "badge--warn" },
  done: { text: "Tahmin", cls: "badge--ok" },
};

async function remove(task) {
  const ok = await confirm.value.ask({
    title: "Task silinsin mi?",
    body: `"${task.title}" ve oyları silinecek. Bu geri alınamaz.`,
    action: "Sil",
  });
  if (ok) deleteTask(task.id);
}

function pickRow(task) {
  if (isOwner.value && task.id !== store.currentTaskId) startTask(task.id);
}
</script>

<template>
  <section class="tasks" aria-labelledby="tasksTitle">
    <div class="tasks__head">
      <h3 id="tasksTitle">Tasklar</h3>
      <span class="badge num">{{ done }}/{{ store.tasks.length }}</span>
      <span class="spacer"></span>
      <button v-if="isOwner" class="btn btn--sm" type="button" @click="taskDialog.open()"><Icon name="plus" />Task ekle</button>
    </div>

    <div class="tasks__progress" aria-hidden="true"><span :style="{ width: `${pct}%` }"></span></div>
    <p v-if="total != null" class="tasks__total small muted">Toplam <strong class="num">{{ fmt(total) }}</strong> {{ store.scale.id === "days" ? "gün" : "puan" }}</p>

    <div v-if="!store.tasks.length" class="empty tasks__empty">
      <template v-if="isOwner">
        <p><strong>Henüz task yok.</strong> Oylanacak işleri açıklamalarıyla ekle; toplu ekleme de var.</p>
        <button class="btn btn--primary" type="button" @click="taskDialog.open()"><Icon name="plus" />İlk task'ı ekle</button>
      </template>
      <p v-else><strong>Henüz task yok.</strong> Yönetici task ekleyince burada görünür.</p>
    </div>

    <TransitionGroup v-else tag="ol" name="task" class="tasks__list">
      <li
        v-for="(t, i) in store.tasks"
        :key="t.id"
        class="trow"
        :class="{ 'is-current': t.id === store.currentTaskId, 'is-done': t.status === 'done', 'is-clickable': isOwner && t.id !== store.currentTaskId }"
        @click="pickRow(t)"
      >
        <span class="trow__no num">{{ i + 1 }}</span>
        <span class="trow__body">
          <span class="trow__title">{{ t.title }}</span>
          <span class="trow__meta">
            <span v-if="t.id === store.currentTaskId" class="badge badge--accent trow__live"><span class="live-dot"></span>Masada</span>
            <span v-else class="badge" :class="STATUS[t.status].cls">{{ STATUS[t.status].text }}</span>
            <span v-if="t.description" class="muted small" title="Açıklaması var"><Icon name="file" /></span>
            <span v-if="t.link" class="muted small" title="Linki var"><Icon name="link" /></span>
          </span>
        </span>
        <span v-if="t.status === 'done'" class="trow__est num">
          <Icon v-if="t.estimate === BREAK" name="tea" />
          <template v-else>{{ t.estimate }}</template>
        </span>
        <span v-if="isOwner" class="trow__actions" @click.stop>
          <button v-if="t.id !== store.currentTaskId" class="btn btn--ghost btn--sm btn--icon" type="button" :aria-label="`${t.title}: oyla`" title="Masaya getir" @click="startTask(t.id)"><Icon name="play" /></button>
          <button class="btn btn--ghost btn--sm btn--icon" type="button" :aria-label="`${t.title}: düzenle`" title="Düzenle" @click="taskDialog.open(t)"><Icon name="edit" /></button>
          <button class="btn btn--ghost btn--sm btn--icon" type="button" :aria-label="`${t.title}: sil`" title="Sil" @click="remove(t)"><Icon name="trash" /></button>
        </span>
      </li>
    </TransitionGroup>

    <TaskDialog ref="taskDialog" />
    <ConfirmDialog ref="confirm" />
  </section>
</template>
