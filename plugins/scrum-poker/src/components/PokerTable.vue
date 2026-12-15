<script setup>
import { computed, ref, watch } from "vue";
import { store, isOwner, currentTask, reveal } from "../store";
import { summarize, fmt, BREAK } from "../scales";
import { useCountUp, reducedMotion } from "../motion";
import PokerCard from "./PokerCard.vue";
import Burst from "./Burst.vue";
import Icon from "./Icon.vue";

const task = currentTask;
const open = computed(() => task.value && (task.value.status === "revealed" || task.value.status === "done"));

/* Masadaki yerler: oy verebilecek katılımcılar + oy verip ayrılanlar */
const seats = computed(() => {
  const t = task.value;
  const votes = new Map((t ? t.votes : []).map((v) => [v.voter, v]));
  const list = [];
  const seen = new Set();
  for (const p of store.participants) {
    if (p.spectator || seen.has(p.id)) continue;
    seen.add(p.id);
    list.push({ id: p.id, name: p.name, vote: votes.get(p.id), away: false });
  }
  for (const v of votes.values()) {
    if (seen.has(v.voter)) continue;
    seen.add(v.voter);
    list.push({ id: v.voter, name: v.name, vote: v, away: true });
  }
  // Katılımcı listesi henüz gelmediyse (bağlantı kuruluyor) ben yine de masadayım
  if (store.joined && !store.me.spectator && !seen.has(store.me.id)) {
    list.push({ id: store.me.id, name: store.me.name, vote: votes.get(store.me.id), away: false });
  }
  // Ben her zaman ilk sırada (izleyici değilsem)
  list.sort((a, b) => (a.id === store.me.id ? -1 : b.id === store.me.id ? 1 : 0));
  return list;
});

const top = computed(() => seats.value.filter((_, i) => i % 2 === 0));
const bottom = computed(() => seats.value.filter((_, i) => i % 2 === 1));

const voted = computed(() => (task.value ? task.value.votes.length : 0));
const voters = computed(() => seats.value.filter((s) => !s.away).length);
const allIn = computed(() => voters.value > 0 && voted.value >= voters.value);

const summary = computed(() => (open.value ? summarize(task.value.votes, store.scale.cards) : null));
const avg = useCountUp(() => (summary.value && summary.value.allNumeric ? summary.value.avg : null));

function seatState(s) {
  if (!s.vote) return "empty";
  if (!open.value) return "back";
  return s.vote.value == null ? "back" : "face";
}
function seatValue(s) {
  if (!s.vote) return null;
  if (s.id === store.me.id && !open.value) return store.myVotes[task.value.id] || null;
  return s.vote.value;
}

/* Kutlama: kartlar bu oturumda açıldıysa ve herkes aynı kartı attıysa */
const celebrate = ref(0);
const justRevealed = ref(false);
watch(
  () => task.value && task.value.status,
  (now, before) => {
    if (now === "revealed" && before === "voting") {
      justRevealed.value = true;
      setTimeout(() => (justRevealed.value = false), 1600);
      const s = summarize(task.value.votes, store.scale.cards);
      if (s.consensus && !reducedMotion()) setTimeout(() => celebrate.value++, 650);
    }
  }
);

const ring = computed(() => {
  const c = 2 * Math.PI * 34;
  const pct = voters.value ? Math.min(1, voted.value / voters.value) : 0;
  return { c, off: c * (1 - pct) };
});
</script>

<template>
  <section class="table-area" :class="{ 'is-open': open, 'is-flash': justRevealed }" aria-label="Masa">
    <TransitionGroup tag="ul" name="seat" class="seats seats--top">
      <li v-for="(s, i) in top" :key="s.id" class="seat" :class="{ 'is-me': s.id === store.me.id, 'is-away': s.away }">
        <PokerCard :value="seatValue(s)" :state="seatState(s)" :delay="i * 2 * 90" />
        <span class="seat__name">{{ s.name }}<template v-if="s.id === store.me.id"> (sen)</template></span>
      </li>
    </TransitionGroup>

    <div class="felt">
      <Burst v-if="celebrate" :key="celebrate" />

      <template v-if="!task">
        <Icon name="scrum-poker" size="lg" class="felt__icon" />
        <p class="felt__text">
          <template v-if="isOwner">Sağdaki listeden bir task seç ya da yeni task ekle.</template>
          <template v-else>Yönetici bir task seçince oylama burada başlar.</template>
        </p>
      </template>

      <template v-else-if="task.status === 'voting'">
        <div class="progress" :class="{ 'is-full': allIn }">
          <svg viewBox="0 0 80 80" aria-hidden="true">
            <circle class="progress__track" cx="40" cy="40" r="34" />
            <circle class="progress__bar" cx="40" cy="40" r="34" :stroke-dasharray="ring.c" :stroke-dashoffset="ring.off" />
          </svg>
          <span class="progress__num num"><span><strong>{{ voted }}</strong>/{{ voters }}</span></span>
        </div>
        <p class="felt__text">
          <template v-if="allIn">Herkes oy verdi!</template>
          <template v-else-if="voted">Oylar geliyor...</template>
          <template v-else>Kartını seç, kapalı olarak masaya gelsin.</template>
        </p>
        <button v-if="isOwner" class="btn btn--primary reveal-btn" :class="{ 'is-ready': allIn }" type="button" :disabled="!voted" @click="reveal(task.id)">
          <Icon name="eye" />Kartları aç
        </button>
      </template>

      <template v-else>
        <div v-if="task.status === 'done'" class="stamp" :key="'done' + task.estimate">
          <span class="stamp__label">Tahmin</span>
          <span class="stamp__value">
            <Icon v-if="task.estimate === BREAK" name="tea" size="lg" />
            <template v-else>{{ task.estimate }}</template>
          </span>
        </div>
        <template v-else-if="summary">
          <div v-if="summary.consensus" class="consensus">
            <Icon name="check" />Tam uzlaşı
          </div>
          <div class="big">
            <span class="big__value num">{{ summary.allNumeric ? fmt(avg) : summary.suggestion || "–" }}</span>
            <span class="big__label">{{ summary.allNumeric ? "Ortalama" : "En çok oy" }}</span>
          </div>
        </template>
      </template>
    </div>

    <TransitionGroup tag="ul" name="seat" class="seats seats--bottom">
      <li v-for="(s, i) in bottom" :key="s.id" class="seat" :class="{ 'is-me': s.id === store.me.id, 'is-away': s.away }">
        <PokerCard :value="seatValue(s)" :state="seatState(s)" :delay="(i * 2 + 1) * 90" />
        <span class="seat__name">{{ s.name }}</span>
      </li>
    </TransitionGroup>

    <p v-if="!seats.length" class="muted small table-area__hint">Masada henüz kimse yok. Davet linkini paylaş.</p>
  </section>
</template>
