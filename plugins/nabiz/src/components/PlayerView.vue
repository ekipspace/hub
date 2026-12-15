<script setup>
/* Katılımcı ekranı: telefon için tasarlandı, masaüstünde de çalışır. */
import { ref, computed, watch, onMounted, onBeforeUnmount } from "vue";
import Icon from "./Icon.vue";
import Bars from "./Bars.vue";
import Countdown from "./Countdown.vue";
import WordCloud from "./WordCloud.vue";
import Confetti from "./Confetti.vue";
import AnimatedNumber from "./AnimatedNumber.vue";
import { usePlayer } from "../player";
import { TYPES } from "../deck";
import { HOME_URL } from "../base";
import { MAX_NAME, MAX_WORD, MAX_QUESTION } from "../words";

const props = defineProps({ code: { type: String, required: true }, transport: { type: Object, required: true } });
const p = usePlayer(props.code, props.transport);
const { me, view, act, myScore, rank } = p;

const nameInput = ref(me.name);
const editingName = ref(!me.name);
function submitName() {
  const n = nameInput.value.trim().slice(0, MAX_NAME);
  if (!n) return;
  editingName.value = false;
  p.join(n);
}

const s = computed(() => view.s);
const phase = computed(() => (s.value ? s.value.phase : "wait"));
const playerCount = computed(() => (s.value ? Object.keys(s.value.players).length : 0));

/* Seçim: poll'de sunucudaki son oy, quizde yerel seçim (cevap değişmez) */
const picked = ref({});
const myPick = computed(() => {
  const a = act.value;
  if (!a) return -1;
  if (a.mine && a.mine[me.pid] !== undefined && picked.value[a.id] === undefined) return a.mine[me.pid];
  if (a.result && a.result[me.pid]) return a.result[me.pid].v;
  return picked.value[a.id] ?? -1;
});
const answered = computed(() => !!act.value && (act.value.answered || []).includes(me.pid));
function choose(i) {
  const a = act.value;
  if (!a || phase.value !== "open") return;
  if (a.type === "quiz" && (picked.value[a.id] !== undefined || answered.value)) return;
  picked.value = { ...picked.value, [a.id]: i };
  if (navigator.vibrate) navigator.vibrate(15);
  p.answer(a.id, i);
}

const myResult = computed(() => (act.value && act.value.result ? act.value.result[me.pid] : null));
const correctNow = computed(() => !!myResult.value && myResult.value.v === act.value.correct);

/* Kelime bulutu */
const word = ref("");
const sentWords = ref({}); // aid → [kelime]
const mySent = computed(() => (act.value && act.value.sent ? act.value.sent[me.pid] || 0 : 0));
const myWords = computed(() => (act.value ? sentWords.value[act.value.id] || [] : []));
const wordLeft = computed(() => (act.value ? Math.max(0, (act.value.perPerson || 3) - Math.max(mySent.value, myWords.value.length)) : 0));
function sendWord() {
  const a = act.value;
  const w = word.value.trim().slice(0, MAX_WORD);
  if (!a || !w || wordLeft.value <= 0) return;
  sentWords.value = { ...sentWords.value, [a.id]: [...myWords.value, w] };
  p.words(a.id, [w]);
  word.value = "";
}

/* Soru-cevap */
const question = ref("");
const anon = ref(false);
const qs = computed(() => {
  const list = (act.value && act.value.questions) || [];
  return [...list].sort((a, b) => a.answered - b.answered || b.votes.length - a.votes.length);
});
const myVotes = ref({});
function sendQuestion() {
  const a = act.value;
  const t = question.value.trim().slice(0, MAX_QUESTION);
  if (!a || !t) return;
  p.ask(a.id, t, anon.value);
  question.value = "";
}
function toggleVote(q) {
  const on = !(myVotes.value[q.id] ?? q.votes.includes(me.pid));
  myVotes.value = { ...myVotes.value, [q.id]: on };
  p.vote(act.value.id, q.id, on);
}
const voted = (q) => myVotes.value[q.id] ?? q.votes.includes(me.pid);
const voteCount = (q) => q.votes.length + (myVotes.value[q.id] === undefined ? 0 : (myVotes.value[q.id] ? 1 : 0) - (q.votes.includes(me.pid) ? 1 : 0));

/* Bağlantı: host uzun süre sessizse uyar */
const now = ref(Date.now());
let clock = 0;
const stale = computed(() => view.lastSeen && now.value - view.lastSeen > 20000);

/* Quiz sonucu gelince titret */
watch(correctNow, (ok) => {
  if (phase.value === "reveal" && navigator.vibrate) navigator.vibrate(ok ? [30, 50, 30] : 120);
});

onMounted(() => {
  p.start();
  clock = setInterval(() => (now.value = Date.now()), 2000);
  document.body.classList.add("player-mode");
});
onBeforeUnmount(() => {
  p.stop();
  clearInterval(clock);
  document.body.classList.remove("player-mode");
});
</script>

<template>
  <main class="pl" :class="act && `pl--${act.type}`">
    <Teleport to="#barActions">
      <span v-if="me.joined && !editingName" class="badge pl__me" @click="editingName = true">{{ me.name }}<span v-if="myScore" class="num"> · <AnimatedNumber :value="myScore" /></span></span>
    </Teleport>

    <!-- İsim -->
    <section v-if="editingName" class="pl__card pl__join">
      <p class="kicker"><span class="pulse-dot"></span>Oturum <span class="num">{{ code }}</span></p>
      <h2 class="pl__h">Adın ne?</h2>
      <form class="stack" @submit.prevent="submitName">
        <input v-model="nameInput" class="input pl__input" :maxlength="MAX_NAME" autocomplete="nickname" placeholder="Adın ya da takma adın" autofocus />
        <button class="btn btn--primary pl__big" type="submit" :disabled="!nameInput.trim()">Katıl<Icon name="arrow-right" size="sm" /></button>
      </form>
      <p class="small muted">Adın sunum ekranında ve skor tablosunda görünür.</p>
    </section>

    <section v-else-if="!s" class="pl__card pl__center">
      <span class="dots"><i></i><i></i><i></i></span>
      <p>{{ view.connected ? "Sunum ekranı bekleniyor…" : "Bağlanıyor…" }}</p>
      <p class="small muted">Kod <span class="num">{{ code }}</span> doğru mu? Sunum ekranı kapalıysa burada bekleriz.</p>
      <a class="btn btn--ghost btn--sm" :href="HOME_URL">Başka koda gir</a>
    </section>

    <Transition v-else name="pl" mode="out-in">
      <!-- Lobi -->
      <section v-if="phase === 'lobby'" key="lobby" class="pl__card pl__center">
        <div class="pl__wave" aria-hidden="true"><span></span><span></span><span></span></div>
        <h2 class="pl__h">Hazırsın, {{ me.name }}!</h2>
        <p class="muted">{{ s.title }} · {{ playerCount }} kişi burada. Sunum başlayınca ilk soru buraya gelecek.</p>
      </section>

      <!-- Bitiş -->
      <section v-else-if="phase === 'end'" key="end" class="pl__card pl__center">
        <Confetti v-if="rank && rank <= 3 && myScore > 0" />
        <p class="kicker">{{ s.title }}</p>
        <template v-if="myScore > 0">
          <div class="pl__rank num">{{ rank }}.</div>
          <h2 class="pl__h">{{ rank === 1 ? "Birincisin!" : rank <= 3 ? "Kürsüdesin!" : "Tebrikler!" }}</h2>
          <p class="muted"><AnimatedNumber :value="myScore" :from="0" :duration="1500" /> puan</p>
        </template>
        <h2 v-else class="pl__h">Teşekkürler!</h2>
        <p class="small muted">Oturum bitti. Bu sekmeyi kapatabilirsin.</p>
      </section>

      <!-- Skor tablosu arası -->
      <section v-else-if="phase === 'board'" key="board" class="pl__card pl__center">
        <p class="kicker">Skor tablosu</p>
        <div class="pl__rank num">{{ rank }}.</div>
        <p class="muted"><AnimatedNumber :value="myScore" /> puan · {{ playerCount }} kişi arasında</p>
      </section>

      <section v-else-if="act" :key="act.id + phase" class="pl__card">
        <p class="kicker"><Icon :name="TYPES[act.type].icon" size="sm" />{{ TYPES[act.type].label }} · {{ s.index + 1 }}/{{ s.total }}</p>
        <h2 class="pl__q">{{ act.title }}</h2>

        <!-- Quiz -->
        <template v-if="act.type === 'quiz'">
          <div v-if="phase === 'intro'" class="pl__center pl__intro">
            <div class="pl__ready">Hazır ol</div>
          </div>
          <template v-else-if="phase === 'open'">
            <div class="pl__timer"><Countdown v-if="view.deadline" :deadline="view.deadline" :total="act.time" :size="64" /></div>
            <div v-if="myPick >= 0" class="pl__locked">
              <span class="opt-chip opt-chip--lg" :data-opt="myPick">{{ String.fromCharCode(65 + myPick) }}</span>
              <p><strong>Cevabın kilitlendi.</strong><br /><span class="muted">{{ answered ? "Sunum ekranı aldı. Süre bitince sonucu göreceksin." : "Gönderiliyor…" }}</span></p>
            </div>
            <div v-else class="pl__opts">
              <button v-for="(o, i) in act.options" :key="i" class="pl__opt" :data-opt="i" type="button" :style="{ '--i': i }" @click="choose(i)">
                <span class="pl__opt-k">{{ String.fromCharCode(65 + i) }}</span><span>{{ o }}</span>
              </button>
            </div>
          </template>
          <template v-else>
            <div class="pl__verdict" :class="myResult ? (correctNow ? 'is-ok' : 'is-bad') : 'is-none'">
              <span class="pl__verdict-icon"><Icon :name="myResult ? (correctNow ? 'check' : 'x') : 'clock'" /></span>
              <strong>{{ myResult ? (correctNow ? "Doğru!" : "Olmadı") : "Süre doldu" }}</strong>
              <span v-if="myResult && correctNow" class="pl__points num">+<AnimatedNumber :value="myResult.p" :from="0" /></span>
              <span v-else class="small">Doğru cevap: {{ act.options[act.correct] }}</span>
            </div>
            <Bars :options="act.options" :counts="act.counts" :correct="act.correct" :mine="myPick" />
          </template>
        </template>

        <!-- Anket -->
        <template v-else-if="act.type === 'poll'">
          <div v-if="phase === 'open'" class="pl__opts pl__opts--poll">
            <button v-for="(o, i) in act.options" :key="i" class="pl__opt pl__opt--poll" :class="{ 'is-picked': myPick === i }" :data-opt="i" type="button" :style="{ '--i': i }" :aria-pressed="myPick === i" @click="choose(i)">
              <span class="pl__opt-k">{{ String.fromCharCode(65 + i) }}</span><span>{{ o }}</span>
              <Icon v-if="myPick === i" name="check" class="pl__tick" />
            </button>
            <p class="small muted">{{ myPick >= 0 ? (answered ? "Oyun alındı. Fikrini değiştirebilirsin." : "Gönderiliyor…") : "Birini seç." }}</p>
          </div>
          <Bars v-else :options="act.options" :counts="act.counts" :mine="myPick" />
        </template>

        <!-- Kelime bulutu -->
        <template v-else-if="act.type === 'wordcloud'">
          <form v-if="phase === 'open' && wordLeft > 0" class="pl__row" @submit.prevent="sendWord">
            <input v-model="word" class="input pl__input" :maxlength="MAX_WORD" placeholder="Kısa bir cevap yaz" enterkeyhint="send" />
            <button class="btn btn--primary" type="submit" :disabled="!word.trim()" title="Gönder"><Icon name="send" size="sm" /></button>
          </form>
          <p class="small muted">
            <template v-if="phase !== 'open'">Gönderim kapandı.</template>
            <template v-else-if="wordLeft > 0">{{ wordLeft }} cevap hakkın kaldı.</template>
            <template v-else>Hepsi gönderildi, teşekkürler!</template>
          </p>
          <TransitionGroup v-if="myWords.length" tag="ul" name="mine" class="pl__mine">
            <li v-for="(w, i) in myWords" :key="i + w">{{ w }}</li>
          </TransitionGroup>
          <div class="pl__cloud"><WordCloud :words="act.words || []" :max-size="44" :min-size="13" /></div>
        </template>

        <!-- Soru-cevap -->
        <template v-else-if="act.type === 'qa'">
          <form class="stack pl__ask" @submit.prevent="sendQuestion">
            <textarea v-model="question" class="textarea" rows="2" :maxlength="MAX_QUESTION" placeholder="Sorunu yaz"></textarea>
            <div class="row">
              <label class="check small"><input v-model="anon" type="checkbox" />Anonim sor</label>
              <span class="spacer"></span>
              <button class="btn btn--primary btn--sm" type="submit" :disabled="!question.trim()"><Icon name="send" size="sm" />Sor</button>
            </div>
          </form>
          <TransitionGroup tag="ul" name="qa" class="pl__qa">
            <li v-for="q in qs" :key="q.id" :class="{ 'is-done': q.answered }">
              <button class="pl__vote" :class="{ on: voted(q) }" type="button" :aria-pressed="voted(q)" :title="voted(q) ? 'Oyunu geri al' : 'Bu soruyu destekle'" @click="toggleVote(q)">
                <Icon name="thumbs-up" size="sm" /><span class="num">{{ voteCount(q) }}</span>
              </button>
              <span class="pl__qtext">{{ q.text }}<span class="small muted">{{ q.pid === me.pid ? "Sen" : q.name || "Anonim" }}{{ q.answered ? " · cevaplandı" : "" }}</span></span>
            </li>
          </TransitionGroup>
        </template>
      </section>
    </Transition>

    <p v-if="stale" class="note note--warn pl__stale"><Icon name="alert" size="sm" />Sunum ekranından bir süredir haber yok. Bağlantı geri gelince kaldığın yerden devam eder.</p>
  </main>
</template>

<style scoped>
.pl { max-width: 560px; margin: 0 auto; padding: var(--s4) var(--s4) var(--s8); min-height: calc(100dvh - var(--bar-h)); }
.pl__card { background: var(--surface); border: 1px solid var(--border); border-radius: 20px; padding: var(--s5); box-shadow: 0 12px 40px -24px rgba(20, 33, 61, 0.35); }
.pl__center { display: flex; flex-direction: column; align-items: center; text-align: center; gap: var(--s2); padding-block: var(--s7); }
.kicker { display: inline-flex; align-items: center; gap: var(--s2); margin: 0 0 var(--s2); color: var(--accent); font-weight: 600; font-size: 12px; text-transform: uppercase; letter-spacing: 0.06em; }
.pl__h { margin: 0; font-size: 26px; letter-spacing: -0.02em; }
.pl__q { margin: 0 0 var(--s4); font-size: 21px; line-height: 1.25; letter-spacing: -0.015em; animation: rise 450ms var(--ease) both; }
.pl__input { height: 48px; font-size: 17px; }
.pl__big { height: 48px; font-size: 16px; justify-content: center; }
.pl__me { cursor: pointer; }
.pl__row { display: flex; gap: var(--s2); margin-bottom: var(--s2); }
.pl__row .btn { height: 48px; width: 52px; justify-content: center; }
.pl__opts { display: grid; gap: var(--s3); }
.pl__opt {
  display: flex; align-items: center; gap: var(--s3); min-height: 64px; padding: var(--s3) var(--s4); width: 100%;
  border: 0; border-radius: 16px; background: var(--opt-color); color: #fff; font: inherit; font-size: 18px; font-weight: 600; text-align: left; cursor: pointer;
  box-shadow: inset 0 -5px 0 rgba(0, 0, 0, 0.18); transition: transform 120ms var(--ease), filter 150ms;
  animation: optIn 420ms cubic-bezier(0.2, 1.3, 0.4, 1) both; animation-delay: calc(var(--i) * 60ms);
}
.pl__opt:active { transform: scale(0.96); }
.pl__opt:focus-visible { outline: 3px solid var(--ink); outline-offset: 2px; }
.pl__opt-k { display: grid; place-items: center; width: 36px; height: 36px; border-radius: 10px; background: rgba(255, 255, 255, 0.22); flex: none; }
.pl__opt--poll { background: var(--surface-sunken); color: var(--ink); border: 2px solid var(--border); box-shadow: none; }
.pl__opt--poll .pl__opt-k { background: var(--opt-color); color: #fff; }
.pl__opt--poll.is-picked { border-color: var(--opt-color); background: color-mix(in srgb, var(--opt-color) 12%, var(--surface)); }
.pl__tick { margin-left: auto; color: var(--opt-color); animation: pop 400ms cubic-bezier(0.2, 1.5, 0.4, 1); }
.pl__timer { display: flex; justify-content: flex-end; margin: calc(-1 * var(--s7)) 0 var(--s2); min-height: 64px; }
.pl__locked { display: flex; align-items: center; gap: var(--s4); padding: var(--s5); border-radius: 16px; background: var(--surface-sunken); animation: pop 450ms cubic-bezier(0.2, 1.4, 0.4, 1); }
.pl__locked p { margin: 0; }
.opt-chip--lg { width: 56px; height: 56px; font-size: 24px; border-radius: 14px; animation: spinIn 700ms cubic-bezier(0.2, 1.3, 0.4, 1); }
.pl__intro { padding-block: var(--s6); }
.pl__ready { font-size: 32px; font-weight: 800; color: var(--accent); animation: breathe 1.2s ease-in-out infinite; }
.pl__verdict { display: flex; flex-direction: column; align-items: center; gap: 4px; padding: var(--s5); margin-bottom: var(--s4); border-radius: 16px; text-align: center; animation: pop 600ms cubic-bezier(0.2, 1.4, 0.4, 1); }
.pl__verdict strong { font-size: 28px; }
.pl__verdict.is-ok { background: var(--ok-soft); color: var(--ok); }
.pl__verdict.is-bad { background: var(--danger-soft); color: var(--danger); animation: shake 500ms; }
.pl__verdict.is-none { background: var(--surface-sunken); color: var(--muted); }
.pl__verdict-icon { display: grid; place-items: center; width: 56px; height: 56px; border-radius: 50%; background: currentColor; }
.pl__verdict-icon .icon { color: var(--surface); width: 30px; height: 30px; stroke-width: 2.4; }
.pl__points { font-size: 22px; font-weight: 800; }
.pl__rank { font-size: 72px; font-weight: 800; color: var(--accent); line-height: 1; animation: pop 700ms cubic-bezier(0.2, 1.4, 0.4, 1); }
.pl__wave { display: flex; gap: 6px; height: 40px; align-items: center; margin-bottom: var(--s2); }
.pl__wave span { width: 8px; height: 100%; border-radius: 4px; background: var(--accent); animation: wave 1s ease-in-out infinite; }
.pl__wave span:nth-child(2) { animation-delay: 0.15s; }
.pl__wave span:nth-child(3) { animation-delay: 0.3s; }
.pl__mine { list-style: none; margin: 0 0 var(--s3); padding: 0; display: flex; flex-wrap: wrap; gap: 6px; }
.pl__mine li { padding: 4px 12px; border-radius: 999px; background: var(--accent-soft); color: var(--accent-hover); font-weight: 600; font-size: 14px; }
.mine-enter-active { animation: pop 450ms cubic-bezier(0.2, 1.5, 0.4, 1); }
.pl__cloud { height: 260px; border: 1px solid var(--border); border-radius: 14px; background: var(--surface-sunken); }
.pl__ask { margin-bottom: var(--s4); }
.pl__qa { list-style: none; margin: 0; padding: 0; display: grid; gap: var(--s2); }
.pl__qa li { display: flex; gap: var(--s3); align-items: flex-start; padding: var(--s3); border: 1px solid var(--border); border-radius: 12px; }
.pl__qa li.is-done { opacity: 0.55; }
.pl__qtext { display: grid; gap: 2px; min-width: 0; overflow-wrap: anywhere; }
.pl__vote { display: inline-flex; align-items: center; gap: 4px; flex: none; height: 34px; padding: 0 10px; border-radius: 999px; border: 1px solid var(--border); background: var(--surface); color: var(--muted); font: inherit; font-weight: 600; cursor: pointer; transition: all 150ms var(--ease); }
.pl__vote.on { background: var(--accent); border-color: var(--accent); color: var(--accent-ink); animation: pop 350ms cubic-bezier(0.2, 1.5, 0.4, 1); }
.qa-move { transition: transform 500ms var(--ease); }
.pl__stale { margin-top: var(--s4); }
.pl-enter-active { transition: opacity 300ms var(--ease), transform 400ms var(--ease); }
.pl-leave-active { transition: opacity 150ms; }
.pl-enter-from { opacity: 0; transform: translateY(18px) scale(0.98); }
.pl-leave-to { opacity: 0; }
@keyframes optIn { from { opacity: 0; transform: translateY(14px) scale(0.95); } }
@keyframes pop { from { opacity: 0; transform: scale(0.6); } }
@keyframes spinIn { from { transform: rotate(-180deg) scale(0.3); } }
@keyframes breathe { 50% { transform: scale(1.12); } }
@keyframes shake { 20%, 60% { transform: translateX(-8px); } 40%, 80% { transform: translateX(8px); } }
@keyframes wave { 0%, 100% { transform: scaleY(0.35); } 50% { transform: scaleY(1); } }
@keyframes rise { from { opacity: 0; transform: translateY(8px); } }
@media (prefers-reduced-motion: reduce) {
  .pl__opt, .pl__q, .pl__locked, .opt-chip--lg, .pl__ready, .pl__verdict, .pl__rank, .pl__wave span, .pl__vote.on, .pl__tick { animation: none; }
}
</style>
