<script setup>
import { computed, ref } from "vue";
import { useBoardStore } from "../stores/board";
import { TEAS } from "../tea";

/* "Bu sprint çayın nasıldı?" Retronun açılışında herkes sprintini bir çayla anlatır.
   Anonimdir: kimin neyi seçtiği hiçbir yerde görünmez, yalnızca kaç kişi seçtiği.
   Her bardak oy payı kadar dolar; en çok seçilen çay tabağına oturur. */
const store = useBoardStore();
const clinked = ref(null);
const clinkSeq = ref(0);

const total = computed(() => TEAS.reduce((n, t) => n + (store.tea[t.key] || 0), 0));
const top = computed(() => Math.max(0, ...TEAS.map((t) => store.tea[t.key] || 0)));

/* Bardak hiç oy yokken de biraz dolu dursun: boş bardak "kırık" gibi okunur. */
function fill(key) {
  const n = store.tea[key] || 0;
  if (!total.value) return 0.22;
  return 0.22 + 0.7 * (n / Math.max(top.value, 1));
}

function isLeader(key) {
  return top.value > 0 && (store.tea[key] || 0) === top.value;
}

function pick(key) {
  store.pickTea(key);
  clinked.value = key;
  clinkSeq.value += 1;
}

const summary = computed(() => {
  if (!total.value) return "Henüz kimse seçmedi. İlk çayı sen koy.";
  const leaders = TEAS.filter((t) => isLeader(t.key)).map((t) => t.name.toLocaleLowerCase("tr"));
  const who = total.value === 1 ? "1 kişi" : `${total.value} kişi`;
  return leaders.length === 1 ? `${who} seçti. Ekibin çayı: ${leaders[0]}.` : `${who} seçti. Berabere: ${leaders.join(", ")}.`;
});
</script>

<template>
  <section class="tea" aria-labelledby="teaTitle">
    <div class="tea__head">
      <h3 id="teaTitle" class="tea__title">Bu sprint çayın nasıldı?</h3>
      <span class="badge" title="Kimin neyi seçtiği kimseye görünmez, yalnızca sayılar">Anonim</span>
      <p class="tea__summary" role="status" aria-live="polite">{{ summary }}</p>
    </div>
    <ul class="tea__list">
      <li v-for="t in TEAS" :key="t.key">
        <button
          type="button"
          class="tea__cup"
          :class="{ 'is-mine': store.myTea === t.key, 'is-leader': isLeader(t.key) }"
          :aria-pressed="store.myTea === t.key"
          :title="store.myTea === t.key ? 'Seçimini geri almak için yeniden bas' : null"
          @click="pick(t.key)"
        >
          <svg
            :key="clinked === t.key ? `c${clinkSeq}` : 'still'"
            class="tea__glass"
            :class="{ 'is-clink': clinked === t.key }"
            viewBox="0 0 64 104"
            aria-hidden="true"
          >
            <defs>
              <clipPath :id="`glass-${t.key}`">
                <path d="M13 12 C13 34 22 44 22 56 C22 66 15 72 15 84 C15 92 20 94 32 94 C44 94 49 92 49 84 C49 72 42 66 42 56 C42 44 51 34 51 12 Z" />
              </clipPath>
            </defs>
            <!-- buhar: sıcak çaylarda -->
            <g class="tea__steam" :class="`tea__steam--${t.steam}`">
              <path v-for="i in t.steam" :key="i" :d="`M${20 + i * 6} 9 q-4 -4 0 -8`" />
            </g>
            <!-- bardağın camı -->
            <path class="tea__glassbg" d="M13 12 C13 34 22 44 22 56 C22 66 15 72 15 84 C15 92 20 94 32 94 C44 94 49 92 49 84 C49 72 42 66 42 56 C42 44 51 34 51 12 Z" />
            <!-- çay -->
            <g :clip-path="`url(#glass-${t.key})`">
              <rect class="tea__liquid" x="0" y="12" width="64" height="82" :fill="t.liquid" :style="{ transform: `scaleY(${fill(t.key)})` }" />
            </g>
            <!-- bardak ve camdaki parıltı -->
            <path class="tea__shine" d="M18 18 C18 32 24 42 25 52" />
            <path
              class="tea__outline"
              d="M13 12 C13 34 22 44 22 56 C22 66 15 72 15 84 C15 92 20 94 32 94 C44 94 49 92 49 84 C49 72 42 66 42 56 C42 44 51 34 51 12"
            />
            <!-- çay tabağı: beyaz, kırmızı dilimler, altın noktalar -->
            <g class="tea__saucer">
              <ellipse cx="32" cy="97" rx="30" ry="6" fill="#fff" />
              <ellipse cx="32" cy="97" rx="30" ry="6" fill="none" stroke="#c0392b" stroke-width="2.2" stroke-dasharray="9 5" />
              <ellipse cx="32" cy="96.5" rx="19" ry="3.4" fill="none" stroke="#c9a227" stroke-width="1" />
            </g>
          </svg>
          <span class="tea__name">{{ t.name }}</span>
          <span class="tea__meaning">{{ t.meaning }}</span>
          <span class="tea__count"><span class="tea__num">{{ store.tea[t.key] || 0 }}</span> kişi</span>
          <span v-if="store.myTea === t.key" class="tea__mine">Senin seçimin</span>
        </button>
      </li>
    </ul>
  </section>
</template>
