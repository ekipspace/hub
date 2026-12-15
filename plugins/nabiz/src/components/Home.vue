<script setup>
/* Giriş: oturuma katıl ya da oturum hazırla (deste düzenleyici) ve canlı başlat. */
import { reactive, ref, computed, watch } from "vue";
import Icon from "./Icon.vue";
import { TYPES, TIMES, MAX_OPTIONS, loadDeck, saveDeck, sampleDeck, newActivity, problems, cleanActivity } from "../deck";
import { createSession, newCode, RECENT_KEY, loadSession } from "../host";
import { readJson, hostUrl, BASE } from "../base";

const props = defineProps({ mode: { type: String, required: true } });

const deck = reactive(loadDeck());
watch(deck, () => saveDeck(deck), { deep: true });

const joinCode = ref("");
const recent = ref(readJson(RECENT_KEY, []).filter((r) => loadSession(r.code)));
const confirmReset = ref(false);

const issues = computed(() => deck.activities.map(problems));
const canStart = computed(() => deck.activities.length > 0 && issues.value.every((p) => !p.length));

function add(type) {
  deck.activities.push(newActivity(type));
  requestAnimationFrame(() => {
    const el = document.querySelectorAll(".act textarea");
    el[el.length - 1] && el[el.length - 1].focus();
  });
}
function move(i, d) {
  const j = i + d;
  if (j < 0 || j >= deck.activities.length) return;
  const [a] = deck.activities.splice(i, 1);
  deck.activities.splice(j, 0, a);
}
function remove(i) {
  deck.activities.splice(i, 1);
}
function addOption(a) {
  if (a.options.length < MAX_OPTIONS) a.options.push("");
}
function removeOption(a, k) {
  if (a.options.length <= 2) return;
  a.options.splice(k, 1);
  if (a.type === "quiz" && a.correct >= a.options.length) a.correct = 0;
  if (a.type === "quiz" && a.correct > k) a.correct--;
}
function loadSample() {
  if (!confirmReset.value) {
    confirmReset.value = true;
    setTimeout(() => (confirmReset.value = false), 3000);
    return;
  }
  const s = sampleDeck();
  deck.title = s.title;
  deck.activities.splice(0, deck.activities.length, ...s.activities);
  confirmReset.value = false;
}

function start() {
  if (!canStart.value) return;
  const code = newCode();
  createSession(code, { title: deck.title.trim() || "Nabız", activities: deck.activities.map(cleanActivity) });
  location.href = hostUrl(code);
}

function join() {
  const c = joinCode.value.replace(/\D/g, "");
  if (c.length === 6) location.href = `${BASE}/?join=${c}`;
}
const codeOk = computed(() => joinCode.value.replace(/\D/g, "").length === 6);
</script>

<template>
  <main class="wrap wrap--wide home">
    <section class="hero">
      <div class="hero__text">
        <p class="hero__kicker"><span class="pulse-dot"></span>Canlı etkileşim</p>
        <h2 class="hero__title">Toplantıya nabız ekle.</h2>
        <p class="muted hero__lead">Anket, puanlı quiz, kelime bulutu ve soru-cevap. Sunum ekranında kodu ve QR'ı göster, ekip telefonundan ya da bilgisayarından katılsın. Hesap yok, kurulum yok.</p>
      </div>
      <form class="card join" @submit.prevent="join">
        <div class="card__body stack">
          <label class="field__label" for="code">Oturuma katıl</label>
          <input id="code" v-model="joinCode" class="input join__input num" inputmode="numeric" autocomplete="off" maxlength="7" placeholder="6 haneli kod" />
          <button class="btn btn--primary" :disabled="!codeOk" type="submit">Katıl<Icon name="arrow-right" size="sm" /></button>
        </div>
      </form>
    </section>

    <p v-if="mode === 'local'" class="note note--warn mode-note">
      <Icon name="info" size="sm" />
      <span>Bu kopyada canlı sunucu yok: katılım yalnızca bu tarayıcının sekmeleri arasında çalışır. Ekipçe kullanmak için tam hub'ı ya da Supabase ayarlı kopyayı kullan.</span>
    </p>

    <section v-if="recent.length" class="recent">
      <h3 class="small muted">Bu tarayıcıda açtığın oturumlar</h3>
      <div class="recent__list">
        <a v-for="r in recent" :key="r.code" class="recent__item" :href="hostUrl(r.code)">
          <Icon name="play" size="sm" /><span>{{ r.title }}</span><span class="num muted">{{ r.code }}</span>
        </a>
      </div>
    </section>

    <section class="deck">
      <header class="deck__head">
        <div class="deck__title-wrap">
          <label class="field__label" for="deckTitle">Oturum adı</label>
          <input id="deckTitle" v-model="deck.title" class="input deck__title" maxlength="80" placeholder="Örn. Sprint 42 retrosu" />
        </div>
        <div class="row deck__actions">
          <button class="btn btn--ghost" type="button" @click="loadSample">
            <Icon name="refresh" size="sm" />{{ confirmReset ? "Emin misin? Tekrar tıkla" : "Örnek desteyi yükle" }}
          </button>
          <button class="btn btn--primary btn--start" type="button" :disabled="!canStart" @click="start">
            <Icon name="play" size="sm" />Canlı başlat
          </button>
        </div>
      </header>

      <TransitionGroup tag="ol" name="act" class="acts">
        <li v-for="(a, i) in deck.activities" :key="a.id" class="card act" :class="`act--${a.type}`">
          <div class="act__head">
            <span class="act__n num">{{ i + 1 }}</span>
            <span class="act__type"><Icon :name="TYPES[a.type].icon" size="sm" />{{ TYPES[a.type].label }}</span>
            <span class="spacer"></span>
            <button class="btn btn--ghost btn--icon btn--sm" type="button" title="Yukarı taşı" :disabled="i === 0" @click="move(i, -1)"><Icon name="arrow-up" size="sm" /></button>
            <button class="btn btn--ghost btn--icon btn--sm" type="button" title="Aşağı taşı" :disabled="i === deck.activities.length - 1" @click="move(i, 1)"><Icon name="arrow-down" size="sm" /></button>
            <button class="btn btn--ghost btn--icon btn--sm" type="button" title="Sil" @click="remove(i)"><Icon name="trash" size="sm" /></button>
          </div>
          <div class="act__body">
            <textarea v-model="a.title" class="textarea act__q" rows="2" maxlength="200" :placeholder="a.type === 'qa' ? 'Başlık, örn. Demo hakkında sorularınız' : a.type === 'wordcloud' ? 'Soru, örn. Bu sprinti tek kelimeyle anlat' : 'Soru'" :aria-label="`${i + 1}. etkinliğin sorusu`"></textarea>

            <div v-if="a.type === 'poll' || a.type === 'quiz'" class="opts">
              <div v-for="(o, k) in a.options" :key="k" class="opt-edit">
                <span class="opt-chip" :data-opt="k">{{ String.fromCharCode(65 + k) }}</span>
                <input v-model="a.options[k]" class="input" maxlength="80" :placeholder="`Seçenek ${String.fromCharCode(65 + k)}`" />
                <label v-if="a.type === 'quiz'" class="opt-correct" :class="{ on: a.correct === k }" :title="'Doğru cevap'">
                  <input v-model="a.correct" type="radio" :name="`c-${a.id}`" :value="k" class="sr-only" />
                  <Icon name="check" size="sm" /><span>Doğru</span>
                </label>
                <button class="btn btn--ghost btn--icon btn--sm" type="button" title="Seçeneği sil" :disabled="a.options.length <= 2" @click="removeOption(a, k)"><Icon name="x" size="sm" /></button>
              </div>
              <div class="row">
                <button v-if="a.options.length < MAX_OPTIONS" class="btn btn--sm" type="button" @click="addOption(a)"><Icon name="plus" size="sm" />Seçenek</button>
                <label v-if="a.type === 'quiz'" class="row small muted time">
                  <Icon name="clock" size="sm" />Süre
                  <select v-model.number="a.time" class="select">
                    <option v-for="t in TIMES" :key="t" :value="t">{{ t }} sn</option>
                  </select>
                </label>
              </div>
            </div>
            <label v-if="a.type === 'wordcloud'" class="row small muted">
              Kişi başı en çok
              <select v-model.number="a.perPerson" class="select">
                <option v-for="n in [1, 2, 3, 5]" :key="n" :value="n">{{ n }} cevap</option>
              </select>
            </label>
            <p class="small muted act__hint">{{ TYPES[a.type].hint }}</p>
            <p v-if="issues[i].length && (a.title || a.type !== 'qa')" class="small act__issue"><Icon name="alert" size="sm" />{{ issues[i].join(" · ") }}</p>
          </div>
        </li>
      </TransitionGroup>

      <div v-if="!deck.activities.length" class="empty">Henüz etkinlik yok. Aşağıdan bir tane ekle.</div>

      <div class="adders">
        <button v-for="(t, type) in TYPES" :key="type" class="adder" type="button" @click="add(type)">
          <span class="icon-tile"><Icon :name="t.icon" /></span>
          <span class="adder__text"><strong>{{ t.label }}</strong><span class="small muted">{{ t.hint }}</span></span>
          <Icon name="plus" size="sm" class="adder__plus" />
        </button>
      </div>
    </section>
  </main>
</template>

<style scoped>
.home { padding-top: var(--s6); padding-bottom: var(--s8); }
.hero { display: grid; grid-template-columns: minmax(0, 1fr) 320px; gap: var(--s6); align-items: center; margin-bottom: var(--s5); }
.hero__kicker { display: inline-flex; align-items: center; gap: var(--s2); margin: 0 0 var(--s2); color: var(--accent); font-weight: 600; font-size: 13px; text-transform: uppercase; letter-spacing: 0.06em; }
.hero__title { margin: 0 0 var(--s2); font-size: clamp(26px, 3.2vw, 38px); letter-spacing: -0.03em; line-height: 1.1; }
.hero__lead { margin: 0; max-width: 60ch; }
.join__input { font-size: 22px; letter-spacing: 0.25em; text-align: center; height: 48px; }
.mode-note { margin-bottom: var(--s5); }
.recent { margin-bottom: var(--s5); }
.recent h3 { margin: 0 0 var(--s2); font-weight: 500; }
.recent__list { display: flex; flex-wrap: wrap; gap: var(--s2); }
.recent__item { display: inline-flex; align-items: center; gap: var(--s2); padding: 6px 12px; border-radius: 999px; background: var(--surface); border: 1px solid var(--border); color: var(--ink); text-decoration: none; font-size: 14px; }
.recent__item:hover { border-color: var(--accent); }
.deck__head { display: flex; align-items: flex-end; gap: var(--s4); flex-wrap: wrap; margin-bottom: var(--s4); }
.deck__title-wrap { flex: 1 1 280px; }
.deck__title { font-size: 17px; font-weight: 600; }
.btn--start { height: 40px; padding: 0 18px; }
.acts { list-style: none; margin: 0; padding: 0; display: grid; gap: var(--s3); }
.act { overflow: hidden; border-left: 4px solid var(--act-color, var(--accent)); }
.act--poll { --act-color: #0369a1; }
.act--quiz { --act-color: #b45309; }
.act--wordcloud { --act-color: #6d28d9; }
[data-theme="dark"] .act--poll { --act-color: #38bdf8; }
[data-theme="dark"] .act--quiz { --act-color: #f0a94a; }
[data-theme="dark"] .act--wordcloud { --act-color: #a78bfa; }
.act--qa { --act-color: var(--accent); }
.act__head { display: flex; align-items: center; gap: var(--s2); padding: var(--s2) var(--s3) var(--s2) var(--s4); border-bottom: 1px solid var(--border); background: var(--surface-sunken); }
.act__n { font-weight: 600; color: var(--muted); }
.act__type { display: inline-flex; align-items: center; gap: 6px; font-weight: 600; font-size: 13px; color: var(--act-color); }
.act__body { padding: var(--s3) var(--s4) var(--s4); display: grid; gap: var(--s3); }
.act__q { font-size: 16px; font-weight: 500; resize: vertical; min-height: 0; }
.act__hint { margin: 0; }
.act__issue { margin: 0; color: var(--warn); display: flex; align-items: center; gap: 6px; }
.opts { display: grid; gap: var(--s2); }
.opt-edit { display: flex; align-items: center; gap: var(--s2); }
.opt-edit .input { flex: 1; }
.opt-correct { display: inline-flex; align-items: center; gap: 4px; padding: 0 10px; height: 32px; border-radius: 999px; border: 1px solid var(--border); color: var(--muted); font-size: 13px; cursor: pointer; transition: all 200ms var(--ease); }
.opt-correct .icon { opacity: 0.35; }
.opt-correct.on { background: var(--ok-soft); color: var(--ok); border-color: var(--ok); }
.opt-correct.on .icon { opacity: 1; }
.opt-correct:focus-within { outline: 2px solid var(--accent); outline-offset: 2px; }
.time { margin-left: auto; gap: 6px; }
.time .select, .act .select { width: auto; height: 32px; }
.adders { display: grid; grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); gap: var(--s3); margin-top: var(--s4); }
.adder { display: flex; align-items: flex-start; gap: var(--s3); text-align: left; padding: var(--s3) var(--s4); border-radius: var(--r-lg); border: 1px dashed var(--border-strong); background: transparent; color: var(--ink); font: inherit; cursor: pointer; transition: border-color 150ms, background-color 150ms, transform 150ms var(--ease); }
.adder:hover { border-color: var(--accent); background: var(--surface); transform: translateY(-2px); }
.adder:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.adder__text { display: grid; gap: 2px; flex: 1; }
.adder__plus { color: var(--accent); margin-top: 4px; }
.act-enter-active { animation: actIn 400ms var(--ease); }
.act-leave-active { transition: opacity 200ms, transform 200ms; }
.act-leave-to { opacity: 0; transform: translateX(20px); }
.act-move { transition: transform 300ms var(--ease); }
@keyframes actIn { from { opacity: 0; transform: translateY(-8px) scale(0.98); } }
@media (max-width: 760px) { .hero { grid-template-columns: 1fr; } }
</style>
