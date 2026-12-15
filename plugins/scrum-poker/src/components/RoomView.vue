<script setup>
import { computed, ref, nextTick } from "vue";
import { store, isOwner, currentTask, setTitle } from "../store";
import Icon from "./Icon.vue";
import PokerTable from "./PokerTable.vue";
import CardHand from "./CardHand.vue";
import Results from "./Results.vue";
import TaskList from "./TaskList.vue";

defineEmits(["rename"]);

const task = currentTask;
const open = computed(() => task.value && (task.value.status === "revealed" || task.value.status === "done"));
const people = computed(() => store.participants.length || (store.joined && !store.me.spectator ? 1 : 0));
const position = computed(() => (task.value ? store.tasks.findIndex((t) => t.id === task.value.id) + 1 : 0));

/* Oda adı: yönetici tıklayıp düzenler */
const editing = ref(false);
const draft = ref("");
const titleInput = ref(null);
async function editTitle() {
  if (!isOwner.value) return;
  draft.value = store.title;
  editing.value = true;
  await nextTick();
  titleInput.value.select();
}
function commitTitle() {
  if (!editing.value) return;
  editing.value = false;
  const t = draft.value.trim();
  if (t && t !== store.title) setTitle(t);
}

const showDesc = ref(true);
</script>

<template>
  <div class="room">
    <div class="room__main">
      <p v-if="store.roomGone" class="note note--bad"><Icon name="alert" />Bu oda sunucuda artık yok. Ekrandakiler son durumdur; yeni oy gönderilemez.</p>

      <header class="room-head">
        <div class="room-head__title">
          <input
            v-if="editing"
            ref="titleInput"
            v-model="draft"
            class="input room-title-input"
            maxlength="120"
            aria-label="Oda adı"
            @blur="commitTitle"
            @keydown.enter.prevent="commitTitle"
            @keydown.esc="editing = false"
          />
          <h2 v-else class="room-title" :class="{ 'is-editable': isOwner }" :title="isOwner ? 'Adı değiştirmek için tıkla' : null" @click="editTitle">{{ store.title }}</h2>
          <span class="badge">{{ store.scale.name }}</span>
          <span v-if="isOwner" class="badge badge--accent"><Icon name="star" />Yönetici</span>
        </div>
        <span class="muted small room-head__people"><Icon name="users" />{{ people }} kişi</span>
      </header>

      <Transition name="swap" mode="out-in">
        <article v-if="task" :key="task.id" class="current card">
          <div class="current__head">
            <span class="current__no num">#{{ position }}</span>
            <h3 class="current__title">{{ task.title }}</h3>
            <a v-if="task.link" class="btn btn--ghost btn--sm" :href="task.link" target="_blank" rel="noopener noreferrer"><Icon name="external" />Detay</a>
            <button v-if="task.description" class="btn btn--ghost btn--sm btn--icon" type="button" :aria-expanded="showDesc" :aria-label="showDesc ? 'Açıklamayı gizle' : 'Açıklamayı göster'" @click="showDesc = !showDesc">
              <Icon name="chevron-down" :class="{ 'is-flipped': showDesc }" />
            </button>
          </div>
          <p v-if="task.description && showDesc" class="current__desc">{{ task.description }}</p>
        </article>
      </Transition>

      <div class="stage" :class="{ 'is-open': open }">
        <PokerTable />
        <Transition name="rise" @after-enter="(el) => el.scrollIntoView({ block: 'nearest', behavior: 'smooth' })">
          <Results v-if="open" :key="task.id" />
        </Transition>
      </div>
    </div>

    <aside class="room__aside">
      <TaskList />
    </aside>

    <CardHand class="room__hand" />
  </div>
</template>
