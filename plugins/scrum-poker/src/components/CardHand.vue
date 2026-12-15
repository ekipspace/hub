<script setup>
import { computed, onMounted, onBeforeUnmount } from "vue";
import { store, currentTask, vote } from "../store";
import PokerCard from "./PokerCard.vue";

const task = currentTask;
const canVote = computed(() => !!task.value && task.value.status === "voting" && !store.me.spectator && store.joined);
const mine = computed(() => (task.value ? store.myVotes[task.value.id] || null : null));

const hint = computed(() => {
  if (store.me.spectator) return "İzleyici olarak katıldın; oy vermiyorsun.";
  if (!task.value) return "Oylama başlayınca kartlarını buradan seçeceksin.";
  if (task.value.status === "voting") return mine.value ? "Kartın masada. Değiştirmek için başka bir karta, geri çekmek için aynı karta bas." : "Bir kart seç.";
  if (task.value.status === "revealed") return "Kartlar açıldı. Konuşun, yönetici sonucu kaydetsin.";
  return "Bu task tahmin edildi.";
});

/* Klavye: 1-9 ve 0 tuşları destedeki kartları sırayla seçer (yazı alanındayken değil) */
function onKey(e) {
  if (!canVote.value || e.metaKey || e.ctrlKey || e.altKey) return;
  if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.target.isContentEditable) return;
  if (document.querySelector("dialog[open]")) return;
  const n = e.key === "0" ? 10 : Number(e.key);
  if (!n || n > store.scale.cards.length) return;
  vote(store.scale.cards[n - 1]);
}
onMounted(() => window.addEventListener("keydown", onKey));
onBeforeUnmount(() => window.removeEventListener("keydown", onKey));
</script>

<template>
  <section class="hand" :class="{ 'is-off': !canVote }" aria-label="Kartların">
    <!-- Kartlar yalnızca oylama açıkken elde; her yeni oylamada yeniden dağıtılır -->
    <p class="hand__hint small">{{ hint }}</p>
    <div v-if="canVote" :key="task.id + store.scale.cards.length" class="hand__cards" role="group" aria-label="Kart seç">
      <button
        v-for="(c, i) in store.scale.cards"
        :key="c"
        type="button"
        class="hand__card"
        :class="{ 'is-picked': mine === c }"
        :style="{ '--i': i }"
        :aria-pressed="mine === c"
        :disabled="!canVote"
        :title="i < 10 ? `Kısayol: ${(i + 1) % 10}` : null"
        @click="vote(c)"
      >
        <PokerCard :value="c" size="md" />
      </button>
    </div>
  </section>
</template>
