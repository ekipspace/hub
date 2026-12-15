<script setup>
import { computed, ref, watch } from "vue";
import { store, isOwner, currentTask, finalize, revote, startTask } from "../store";
import { summarize, fmt, BREAK, UNSURE } from "../scales";
import Icon from "./Icon.vue";

const task = currentTask;
const summary = computed(() => (task.value ? summarize(task.value.votes, store.scale.cards) : null));
const maxCount = computed(() => Math.max(1, ...(summary.value ? summary.value.distribution.map((d) => d.count) : [1])));

/* Kaydedilecek tahmin: öneriyle başlar, yönetici desteden başka bir kart seçebilir */
const pick = ref(null);
watch(
  () => task.value && `${task.value.id}:${task.value.status}`,
  () => {
    pick.value = task.value && task.value.status === "done" ? task.value.estimate : summary.value && summary.value.suggestion;
  },
  { immediate: true }
);
const choices = computed(() => store.scale.cards.filter((c) => c !== UNSURE && c !== BREAK));

const nextTask = computed(() => {
  const list = store.tasks;
  const i = list.findIndex((t) => t.id === store.currentTaskId);
  return list.slice(i + 1).find((t) => t.status === "pending") || list.find((t) => t.status === "pending") || null;
});

function save() {
  if (pick.value) finalize(task.value.id, pick.value);
}

const label = (v) => (v === BREAK ? "Mola" : v === UNSURE ? "?" : v);
</script>

<template>
  <section v-if="task && summary" class="results card" aria-label="Sonuç">
    <div class="results__grid">
      <div class="dist">
        <h3 class="results__title">Dağılım</h3>
        <ul class="dist__list">
          <li v-for="(d, i) in summary.distribution" :key="d.value" class="dist__row" :style="{ '--i': i }">
            <span class="dist__value" :class="{ 'is-top': d.value === summary.suggestion }">
              <Icon v-if="d.value === BREAK" name="tea" />
              <template v-else>{{ label(d.value) }}</template>
            </span>
            <span class="dist__bar">
              <span class="dist__fill" :style="{ '--w': `${(d.count / maxCount) * 100}%` }"></span>
            </span>
            <span class="dist__count num">{{ d.count }}</span>
            <span class="dist__names small muted">{{ d.names.join(", ") }}</span>
          </li>
        </ul>
      </div>

      <dl class="stats">
        <template v-if="summary.allNumeric">
          <div class="stat"><dt>Ortalama</dt><dd class="num">{{ fmt(summary.avg) }}</dd></div>
          <div class="stat"><dt>Medyan</dt><dd class="num">{{ fmt(summary.median) }}</dd></div>
          <div class="stat"><dt>Aralık</dt><dd class="num">{{ fmt(summary.min) }}–{{ fmt(summary.max) }}</dd></div>
        </template>
        <div class="stat"><dt>Uzlaşı</dt><dd class="num">%{{ summary.agreement }}</dd></div>
        <div v-if="summary.unsure || summary.breaks" class="stat">
          <dt>Hesaba katılmayan</dt>
          <dd class="small">
            <template v-if="summary.unsure">{{ summary.unsure }} emin değil</template>
            <template v-if="summary.unsure && summary.breaks">, </template>
            <template v-if="summary.breaks">{{ summary.breaks }} mola istiyor</template>
          </dd>
        </div>
      </dl>
    </div>

    <p v-if="summary.wide && task.status === 'revealed'" class="note note--warn">
      <Icon name="info" />
      <span>
        Oylar çok dağıldı. En düşük (<strong>{{ label(summary.lowest.value) }}</strong>: {{ summary.lowest.names.join(", ") }})
        ve en yüksek (<strong>{{ label(summary.highest.value) }}</strong>: {{ summary.highest.names.join(", ") }})
        oyu verenler gerekçesini anlatsın, sonra yeniden oylayın.
      </span>
    </p>
    <p v-if="summary.breaks * 2 >= Math.max(1, task.votes.length) && task.status === 'revealed'" class="note">
      <Icon name="tea" />
      <span>Masanın yarısı mola istiyor. Çaylar tazelensin mi?</span>
    </p>

    <div v-if="isOwner" class="results__owner">
      <template v-if="task.status === 'revealed'">
        <span class="field__label">Sonucu kaydet</span>
        <div class="pick" role="radiogroup" aria-label="Tahmin">
          <button
            v-for="c in choices"
            :key="c"
            type="button"
            class="pick__btn"
            role="radio"
            :aria-checked="pick === c"
            :class="{ 'is-suggested': c === summary.suggestion }"
            :title="c === summary.suggestion ? 'Önerilen' : null"
            @click="pick = c"
          >{{ c }}</button>
        </div>
        <div class="row results__actions">
          <button class="btn" type="button" @click="revote(task.id)"><Icon name="refresh" />Yeniden oyla</button>
          <button class="btn btn--primary" type="button" :disabled="!pick" @click="save"><Icon name="check" />{{ pick ? `${pick} olarak kaydet` : "Kaydet" }}</button>
        </div>
      </template>
      <div v-else-if="task.status === 'done'" class="row results__actions">
        <span class="muted small">Kaydedildi: <strong>{{ task.estimate }}</strong></span>
        <span class="spacer"></span>
        <button class="btn" type="button" @click="revote(task.id)"><Icon name="refresh" />Yeniden oyla</button>
        <button v-if="nextTask" class="btn btn--primary" type="button" @click="startTask(nextTask.id)">
          Sıradaki task<Icon name="arrow-right" />
        </button>
      </div>
    </div>
  </section>
</template>
