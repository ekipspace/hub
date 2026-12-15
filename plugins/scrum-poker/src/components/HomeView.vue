<script setup>
import { computed, ref } from "vue";
import { SCALES, customScale } from "../scales";
import { createRoom, recentRooms } from "../store";
import { HOME_URL } from "../base";
import Icon from "./Icon.vue";
import PokerCard from "./PokerCard.vue";

const title = ref("");
const scaleId = ref("fibonacci");
const customText = ref("1, 2, 3, 5, 8");
const busy = ref(false);
const error = ref("");
const recent = recentRooms();

const scale = computed(() => (scaleId.value === "custom" ? customScale(customText.value) : SCALES.find((s) => s.id === scaleId.value)));
const fan = computed(() => scale.value.cards.filter((c) => c !== "?").slice(0, 7));

async function submit() {
  error.value = "";
  if (scale.value.cards.length < 4) {
    error.value = "Özel destede en az iki kart olmalı.";
    return;
  }
  busy.value = true;
  try {
    await createRoom(title.value.trim(), { id: scale.value.id, name: scale.value.name, cards: scale.value.cards });
  } catch (e) {
    error.value = `Oda açılamadı: ${e.message}`;
    busy.value = false;
  }
}

function ago(ts) {
  const m = Math.round((Date.now() - ts) / 60000);
  if (m < 1) return "az önce";
  if (m < 60) return `${m} dk önce`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} sa önce`;
  return `${Math.round(h / 24)} gün önce`;
}
</script>

<template>
  <div class="home">
    <section class="home__hero" aria-hidden="true">
      <div class="fan" :key="scale.id + fan.join()">
        <PokerCard
          v-for="(c, i) in fan"
          :key="c"
          :value="c"
          size="lg"
          class="fan__card"
          :style="{ '--i': i - (fan.length - 1) / 2, '--n': i }"
        />
      </div>
    </section>

    <section class="home__intro">
      <h2 class="home__title">Tahmini birlikte, aynı anda yapın</h2>
      <p class="muted">
        Odayı aç, taskları açıklamalarıyla ekle, linki ekiple paylaş. Herkes kartını kapalı seçer;
        sen açınca oylar aynı anda ortaya çıkar, kimse kimseden etkilenmez.
      </p>
    </section>

    <form class="card home__form stack" novalidate @submit.prevent="submit">
      <div class="field">
        <label class="field__label" for="roomTitle">Oda adı</label>
        <input id="roomTitle" v-model="title" class="input" maxlength="120" placeholder="örn. Sprint 42 planlaması" />
      </div>

      <fieldset class="field decks">
        <legend class="field__label">Kart destesi</legend>
        <label v-for="s in SCALES" :key="s.id" class="deck" :class="{ 'is-on': scaleId === s.id }">
          <input v-model="scaleId" class="sr-only" type="radio" name="deck" :value="s.id" />
          <span class="deck__head">
            <strong>{{ s.name }}</strong>
            <Icon v-if="scaleId === s.id" name="check" class="deck__check" />
          </span>
          <span class="deck__cards">{{ s.cards.filter((c) => c !== "?" && c !== "mola").join(" · ") }}</span>
          <span class="muted small">{{ s.hint }}</span>
        </label>
        <label class="deck" :class="{ 'is-on': scaleId === 'custom' }">
          <input v-model="scaleId" class="sr-only" type="radio" name="deck" value="custom" />
          <span class="deck__head">
            <strong>Kendi destem</strong>
            <Icon v-if="scaleId === 'custom'" name="check" class="deck__check" />
          </span>
          <span class="muted small">Kartları kendin yaz: sayı, harf ya da kısa kelime</span>
        </label>
      </fieldset>

      <div v-if="scaleId === 'custom'" class="field">
        <label class="field__label" for="customCards">Kartlar (virgülle ayır, her biri en çok 6 karakter)</label>
        <input id="customCards" v-model="customText" class="input input--code" placeholder="1, 2, 3, 5, 8, 13" />
        <p class="field__hint">"?" ve mola kartı kendiliğinden eklenir. {{ scale.cards.length }} kart.</p>
      </div>

      <p class="note">
        <Icon name="tea" />
        <span>Her destede <strong>?</strong> (emin değilim) ve <strong>mola</strong> kartı var: çay molası isteyen bunu atar.</span>
      </p>

      <p v-if="error" class="note note--bad" role="alert"><Icon name="alert" />{{ error }}</p>

      <div class="row home__actions">
        <button class="btn btn--primary" type="submit" :aria-busy="busy ? 'true' : null" :disabled="busy">
          <Icon name="play" />Odayı aç
        </button>
      </div>
    </form>

    <section v-if="recent.length" class="home__recent">
      <h3>Son odaların</h3>
      <div class="chips">
        <a v-for="r in recent" :key="r.id" class="chip" :href="`${HOME_URL}?room=${encodeURIComponent(r.id)}`">
          <span class="icon-tile icon-tile--sm"><Icon :name="r.owner ? 'star' : 'scrum-poker'" /></span>
          <span class="chip__text">
            <strong>{{ r.title }}</strong>
            <span class="muted small">{{ r.owner ? "Yönetiyorsun" : "Katıldın" }} · {{ ago(r.at) }}</span>
          </span>
        </a>
      </div>
    </section>
  </div>
</template>
