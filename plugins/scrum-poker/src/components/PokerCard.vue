<script setup>
/* Tek oyun kartı. face: değeri gösterir; back: kapalı kart (oy verildi ama açılmadı);
   empty: boş yer (henüz oy yok). Kapalıdan açığa geçiş 3B döndürmeyle olur. */
import { computed } from "vue";
import Icon from "./Icon.vue";
import { BREAK, UNSURE } from "../scales";

const props = defineProps({
  value: { type: String, default: null },
  state: { type: String, default: "face" }, // face | back | empty
  size: { type: String, default: "md" }, // sm | md | lg
  delay: { type: Number, default: 0 },
});

const label = computed(() => (props.value === BREAK ? "Mola" : props.value === UNSURE ? "Emin değilim" : props.value));
</script>

<template>
  <span
    class="pcard"
    :class="[`pcard--${size}`, `pcard--${state}`]"
    :style="{ '--delay': `${delay}ms` }"
    :aria-label="state === 'face' ? label : state === 'back' ? 'Oy verdi' : 'Oy bekleniyor'"
    role="img"
  >
    <span class="pcard__inner">
      <span class="pcard__face pcard__front">
        <template v-if="value === BREAK">
          <Icon name="tea" size="" class="pcard__tea" />
          <span class="pcard__sub">mola</span>
        </template>
        <span v-else class="pcard__value" :class="{ 'pcard__value--long': value && value.length > 2 }">{{ value }}</span>
        <span class="pcard__corner" aria-hidden="true">{{ value === BREAK ? "" : value }}</span>
      </span>
      <span class="pcard__face pcard__back" aria-hidden="true">
        <Icon name="hub" size="" class="pcard__mark" />
      </span>
    </span>
  </span>
</template>
