<script setup>
/* Sunum ekranı: projeksiyona ya da ekran paylaşımına yansıtılan görünüm ve sunucunun kontrolleri. */
import { computed, onMounted, onBeforeUnmount, ref } from "vue";
import Icon from "./Icon.vue";
import Qr from "./Qr.vue";
import Bars from "./Bars.vue";
import Countdown from "./Countdown.vue";
import WordCloud from "./WordCloud.vue";
import Leaderboard from "./Leaderboard.vue";
import Confetti from "./Confetti.vue";
import AnimatedNumber from "./AnimatedNumber.vue";
import { useHost } from "../host";
import { TYPES } from "../deck";
import { joinUrl, HOME_URL } from "../base";
import { tally } from "../words";

const props = defineProps({ code: { type: String, required: true }, transport: { type: Object, required: true } });
const h = useHost(props.code, props.transport);
const { st, live, act, playerList, answeredCount } = h;

const url = computed(() => joinUrl(props.code));
const shortUrl = computed(() => url.value.replace(/^https?:\/\//, ""));
const prettyCode = computed(() => props.code.replace(/(\d{3})(\d{3})/, "$1 $2"));
const players = computed(() => [...playerList.value].sort((a, b) => a.joinedAt - b.joinedAt));
const total = computed(() => (st.activities ? st.activities.length : 0));

const resp = computed(() => (act.value && st.responses[act.value.id]) || {});
const counts = computed(() => {
  const a = act.value;
  if (!a || !a.options) return [];
  const c = a.options.map(() => 0);
  for (const r of Object.values(resp.value)) if (c[r.value] !== undefined) c[r.value]++;
  return c;
});
const words = computed(() => (act.value && act.value.type === "wordcloud" ? tally(st.words[act.value.id]).map((x) => [x.text, x.count]) : []));
const wordSenders = computed(() => (act.value ? Object.keys(st.words[act.value.id] || {}).length : 0));
const questions = computed(() => {
  const list = (act.value && st.questions[act.value.id]) || [];
  return [...list].sort((a, b) => a.answered - b.answered || b.votes.length - a.votes.length || a.at - b.at);
});
const fastest = computed(() => {
  const list = Object.entries(resp.value).filter(([, r]) => r.correct).sort((a, b) => a[1].ms - b[1].ms);
  if (!list.length || !st.players[list[0][0]]) return null;
  return { name: st.players[list[0][0]].name, s: (list[0][1].ms / 1000).toFixed(1) };
});
const correctCount = computed(() => Object.values(resp.value).filter((r) => r.correct).length);
const boardRows = computed(() => playerList.value.map((p) => ({ pid: p.pid, name: p.name, score: p.score, prev: st.phase === "board" ? st.prevScores[p.pid] ?? 0 : p.score })));
const podium = computed(() => [...playerList.value].filter((p) => p.score > 0).sort((a, b) => b.score - a.score).slice(0, 3));
const hasQuiz = computed(() => st.activities && st.activities.some((a) => a.type === "quiz"));

const nextLabel = computed(() => {
  const a = act.value;
  if (st.phase === "lobby") return "Başlat";
  if (st.phase === "end") return null;
  if (a && a.type === "quiz") {
    if (st.phase === "intro") return "Seçenekleri aç";
    if (st.phase === "open") return "Süreyi bitir";
    if (st.phase === "reveal") return "Skor tablosu";
  }
  return st.index === total.value - 1 ? "Oturumu bitir" : "Sonraki";
});

/* Quiz girişinde ilerleme çubuğu */
const introLeft = ref(0);
let raf = 0;
const tick = () => {
  introLeft.value = Math.max(0, st.openedAt - Date.now());
  raf = requestAnimationFrame(tick);
};

const full = ref(false);
function toggleFull() {
  if (document.fullscreenElement) document.exitFullscreen();
  else document.documentElement.requestFullscreen && document.documentElement.requestFullscreen().catch(() => {});
}
const onFull = () => {
  full.value = !!document.fullscreenElement;
  document.body.classList.toggle("is-full", full.value);
};

function onKey(e) {
  if (e.target.closest && e.target.closest("input, textarea, select, button")) return;
  if (e.key === "ArrowRight" || e.key === "PageDown" || e.key === " ") {
    e.preventDefault();
    if (nextLabel.value) h.next();
  } else if (e.key === "ArrowLeft" || e.key === "PageUp") {
    e.preventDefault();
    h.prev();
  } else if (e.key === "f" || e.key === "F") toggleFull();
}

const copied = ref(false);
async function copyLink() {
  try {
    await navigator.clipboard.writeText(url.value);
    copied.value = true;
    setTimeout(() => (copied.value = false), 1500);
  } catch {}
}

onMounted(() => {
  if (h.exists) h.start();
  raf = requestAnimationFrame(tick);
  window.addEventListener("keydown", onKey);
  document.addEventListener("fullscreenchange", onFull);
});
onBeforeUnmount(() => {
  h.stop();
  cancelAnimationFrame(raf);
  window.removeEventListener("keydown", onKey);
  document.removeEventListener("fullscreenchange", onFull);
});
</script>

<template>
  <main v-if="!h.exists" class="wrap wrap--narrow missing">
    <div class="card"><div class="card__body stack">
      <h2>Bu oturum bu tarayıcıda yok</h2>
      <p class="muted">Sunum ekranı oturumu açan tarayıcıda çalışır. Katılımcı olarak girmek istiyorsan katılım linkini kullan.</p>
      <div class="row"><a class="btn btn--primary" :href="`?join=${code}`">Katılımcı olarak gir</a><a class="btn" :href="HOME_URL">Yeni oturum hazırla</a></div>
    </div></div>
  </main>

  <div v-else class="stage" :class="[`stage--${st.phase}`, act && `stage--${act.type}`]">
    <Teleport to="#barActions">
      <span class="status" :class="live.connected ? 'status--on' : 'status--busy'">{{ live.connected ? "Canlı" : "Bağlanıyor" }}</span>
      <span class="badge"><Icon name="users" size="sm" /><AnimatedNumber :value="players.length" /></span>
      <button class="btn btn--ghost btn--sm" type="button" title="Tam ekran (F)" @click="toggleFull"><Icon name="fullscreen" size="sm" />{{ full ? "Küçült" : "Tam ekran" }}</button>
      <a class="btn btn--ghost btn--sm" :href="HOME_URL" title="Hazırlık ekranına dön; oturum açık kalır">Hazırlık</a>
    </Teleport>

    <!-- Sağ üstte her zaman: kod ve QR (lobide büyük görünür) -->
    <aside v-if="st.phase !== 'lobby' && st.phase !== 'end'" class="joinbox">
      <Qr :text="url" class="joinbox__qr" />
      <div>
        <div class="joinbox__url">{{ shortUrl.replace(/\?join=.*/, "") }}</div>
        <div class="joinbox__code num">{{ prettyCode }}</div>
      </div>
    </aside>

    <Transition name="scene" mode="out-in">
      <!-- Lobi -->
      <section v-if="st.phase === 'lobby'" key="lobby" class="scene lobby">
        <div class="lobby__left">
          <p class="kicker"><span class="pulse-dot"></span>{{ st.title }}</p>
          <h2 class="lobby__h">Telefonunla katıl</h2>
          <ol class="lobby__steps">
            <li>QR kodu okut <span class="muted">ya da</span> <button class="linkish" type="button" @click="copyLink">{{ shortUrl.replace(/\?join=.*/, "") }}</button> adresine git</li>
            <li>Kodu gir</li>
          </ol>
          <div class="lobby__code num" aria-label="Oturum kodu">
            <span v-for="(d, i) in code" :key="i" :style="{ '--i': i }">{{ d }}</span>
          </div>
          <p v-if="copied" class="small ok">Link kopyalandı</p>
        </div>
        <Qr :text="url" class="lobby__qr" />
        <div class="lobby__players">
          <p class="lobby__count"><strong class="num"><AnimatedNumber :value="players.length" /></strong> kişi katıldı<span v-if="!players.length" class="muted"> · ilk katılanı bekliyoruz</span></p>
          <TransitionGroup tag="ul" name="chip" class="chips">
            <li v-for="p in players" :key="p.pid" class="chip" :title="'Çıkar: ' + p.name" @dblclick="h.kick(p.pid)">{{ p.name }}</li>
          </TransitionGroup>
        </div>
      </section>

      <!-- Bitiş -->
      <section v-else-if="st.phase === 'end'" key="end" class="scene end">
        <Confetti />
        <p class="kicker">{{ st.title }}</p>
        <h2 class="scene__q">{{ hasQuiz && podium.length ? "Kazananlar" : "Teşekkürler!" }}</h2>
        <div v-if="hasQuiz && podium.length" class="podium">
          <div v-for="(p, i) in [podium[1], podium[0], podium[2]]" :key="i" class="podium__col" :class="p && `podium__col--${[2, 1, 3][i]}`">
            <template v-if="p">
              <div class="podium__name">{{ p.name }}</div>
              <div class="podium__score num"><AnimatedNumber :value="p.score" :from="0" :duration="1600" :delay="[600, 1200, 300][i]" /></div>
              <div class="podium__block"><span>{{ [2, 1, 3][i] }}</span></div>
            </template>
          </div>
        </div>
        <p v-else class="muted end__lead">{{ players.length }} kişi katıldı, {{ total }} etkinlik tamamlandı.</p>
      </section>

      <!-- Etkinlik -->
      <section v-else-if="act" :key="act.id + (st.phase === 'board' ? '-board' : '')" class="scene">
        <p class="kicker"><Icon :name="TYPES[act.type].icon" size="sm" />{{ TYPES[act.type].label }} · {{ st.index + 1 }}/{{ total }}</p>

        <!-- Skor tablosu -->
        <template v-if="st.phase === 'board'">
          <h2 class="scene__q">Skor tablosu</h2>
          <div class="board-wrap"><Leaderboard :rows="boardRows" /></div>
        </template>

        <template v-else>
          <h2 class="scene__q" :class="{ 'scene__q--intro': st.phase === 'intro' }">{{ act.title }}</h2>

          <!-- Quiz -->
          <template v-if="act.type === 'quiz'">
            <div v-if="st.phase === 'intro'" class="intro">
              <div class="intro__bar"><div class="intro__fill" :style="{ transform: `scaleX(${1 - introLeft / 3500})` }"></div></div>
              <p class="muted">Hazır ol…</p>
            </div>
            <template v-else-if="st.phase === 'open'">
              <div class="quiz-meta">
                <Countdown :deadline="st.endsAt" :total="act.time" :size="120" />
                <div class="answered"><strong class="num"><AnimatedNumber :value="answeredCount" /></strong><span class="muted">/ {{ players.length }} cevap</span></div>
              </div>
              <ul class="tiles">
                <li v-for="(o, i) in act.options" :key="i" class="tile" :data-opt="i" :style="{ '--i': i }"><span class="tile__k">{{ String.fromCharCode(65 + i) }}</span>{{ o }}</li>
              </ul>
            </template>
            <template v-else>
              <p class="reveal-line">
                <span class="badge badge--ok"><Icon name="check" size="sm" />{{ act.options[act.correct] }}</span>
                <span class="muted">{{ correctCount }}/{{ Object.keys(resp).length }} doğru</span>
                <span v-if="fastest" class="fastest"><Icon name="bolt" size="sm" />En hızlı: <strong>{{ fastest.name }}</strong> · {{ fastest.s }} sn</span>
              </p>
              <Bars :options="act.options" :counts="counts" :correct="act.correct" big />
            </template>
          </template>

          <!-- Anket -->
          <template v-else-if="act.type === 'poll'">
            <p class="muted resp-count"><AnimatedNumber :value="Object.keys(resp).length" /> oy</p>
            <Bars :options="act.options" :counts="counts" big />
          </template>

          <!-- Kelime bulutu -->
          <template v-else-if="act.type === 'wordcloud'">
            <p class="muted resp-count">
              <AnimatedNumber :value="wordSenders" /> kişi yazdı
              <button class="btn btn--sm" type="button" @click="h.setPhase(st.phase === 'open' ? 'closed' : 'open')">{{ st.phase === "open" ? "Gönderimi kapat" : "Gönderimi aç" }}</button>
              <span class="small">Bir kelimeye tıklayınca buluttan kalkar.</span>
            </p>
            <div class="cloud-wrap">
              <WordCloud :words="words" :max-size="96" :min-size="20" removable @remove="(t) => h.removeWord(t.toLocaleLowerCase('tr'))">
                <template #empty><p class="muted waiting"><span class="dots"><i></i><i></i><i></i></span>Cevaplar burada belirecek</p></template>
              </WordCloud>
            </div>
          </template>

          <!-- Soru-cevap -->
          <template v-else-if="act.type === 'qa'">
            <p class="muted resp-count">{{ questions.length }} soru · katılımcılar telefondan soru sorup oylayabilir</p>
            <TransitionGroup v-if="questions.length" tag="ul" name="qa" class="qa">
              <li v-for="q in questions" :key="q.id" class="qa__item" :class="{ 'qa__item--done': q.answered }">
                <span class="qa__votes"><Icon name="thumbs-up" size="sm" /><AnimatedNumber :value="q.votes.length" /></span>
                <span class="qa__text">{{ q.text }}<span class="qa__by small muted">{{ q.name || "Anonim" }}</span></span>
                <button class="btn btn--sm" :class="q.answered ? 'btn--ghost' : ''" type="button" @click="h.markAnswered(q.id)"><Icon name="check" size="sm" />{{ q.answered ? "Geri al" : "Cevaplandı" }}</button>
              </li>
            </TransitionGroup>
            <p v-else class="muted waiting"><span class="dots"><i></i><i></i><i></i></span>İlk soru bekleniyor</p>
          </template>
        </template>
      </section>
    </Transition>

    <!-- Kontroller -->
    <nav class="controls" aria-label="Oturum kontrolleri">
      <button class="btn" type="button" :disabled="st.index < 0" title="Önceki (←)" @click="h.prev()"><Icon name="arrow-left" size="sm" />Önceki</button>
      <ol class="dots-nav">
        <li v-for="(a, i) in st.activities" :key="a.id">
          <button type="button" class="dot" :class="{ 'dot--on': i === st.index, 'dot--done': i < st.index }" :title="`${i + 1}. ${TYPES[a.type].label}: ${a.title}`" @click="h.goto(i)"><Icon :name="TYPES[a.type].icon" size="sm" /></button>
        </li>
      </ol>
      <button v-if="nextLabel" class="btn btn--primary btn--next" type="button" title="Sonraki adım (→ ya da boşluk)" @click="h.next()">{{ nextLabel }}<Icon name="arrow-right" size="sm" /></button>
      <a v-else class="btn" :href="HOME_URL">Yeni oturum</a>
    </nav>
  </div>
</template>

<style scoped>
.missing { padding-top: var(--s8); }
.stage {
  position: relative; display: grid; grid-template-rows: 1fr auto;
  min-height: calc(100vh - var(--bar-h)); min-height: calc(100dvh - var(--bar-h));
  background:
    radial-gradient(1200px 500px at 85% -10%, color-mix(in srgb, var(--accent) 10%, transparent), transparent 70%),
    radial-gradient(900px 400px at -10% 110%, color-mix(in srgb, #6d28d9 7%, transparent), transparent 70%),
    var(--bg);
  overflow: hidden;
}
:global(body.is-full) .stage { min-height: 100vh; }
.scene { padding: clamp(20px, 4vh, 48px) clamp(20px, 5vw, 72px) var(--s5); display: flex; flex-direction: column; min-height: 0; }
.kicker { display: inline-flex; align-items: center; gap: var(--s2); margin: 0 0 var(--s3); color: var(--accent); font-weight: 600; font-size: 14px; text-transform: uppercase; letter-spacing: 0.06em; }
.scene__q { margin: 0 0 var(--s5); font-size: clamp(26px, 3.6vw, 52px); line-height: 1.12; letter-spacing: -0.03em; max-width: 26ch; padding-right: 200px; animation: qIn 600ms var(--ease) both; }
.scene__q--intro { font-size: clamp(32px, 5vw, 72px); max-width: 22ch; margin-top: 6vh; }
@keyframes qIn { from { opacity: 0; transform: translateY(16px); filter: blur(4px); } }

/* Sahne geçişi */
.scene-enter-active { transition: opacity 350ms var(--ease), transform 450ms var(--ease); }
.scene-leave-active { transition: opacity 200ms, transform 200ms; }
.scene-enter-from { opacity: 0; transform: translateX(40px); }
.scene-leave-to { opacity: 0; transform: translateX(-40px); }

/* Sağ üst katılım kutusu */
.joinbox { position: absolute; top: var(--s4); right: var(--s4); z-index: 5; display: flex; align-items: center; gap: var(--s3); padding: var(--s2) var(--s3) var(--s2) var(--s2); background: var(--surface); border: 1px solid var(--border); border-radius: var(--r-lg); box-shadow: 0 6px 24px -12px rgba(20, 33, 61, 0.25); }
.joinbox__qr { width: 72px; }
.joinbox__url { font-size: 12px; color: var(--muted); max-width: 160px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.joinbox__code { font-size: 22px; font-weight: 700; letter-spacing: 0.08em; }

/* Lobi */
.lobby { display: grid; grid-template-columns: minmax(0, 1fr) auto; grid-template-rows: auto 1fr; gap: var(--s5) var(--s7); align-items: start; }
.lobby__h { margin: 0 0 var(--s3); font-size: clamp(30px, 4.4vw, 64px); letter-spacing: -0.035em; line-height: 1.05; }
.lobby__steps { margin: 0 0 var(--s5); padding-left: 1.3em; font-size: clamp(16px, 1.5vw, 22px); display: grid; gap: 4px; }
.linkish { border: 0; background: none; padding: 0; font: inherit; font-weight: 600; color: var(--accent); cursor: pointer; text-decoration: underline; text-underline-offset: 3px; }
.lobby__code { display: flex; gap: clamp(6px, 0.8vw, 12px); }
.lobby__code span {
  display: grid; place-items: center; width: clamp(48px, 5.5vw, 84px); height: clamp(64px, 7.5vw, 110px);
  font-size: clamp(34px, 4.4vw, 68px); font-weight: 700; background: var(--surface); border: 1px solid var(--border); border-bottom-width: 4px; border-radius: var(--r-lg);
  animation: digit 700ms cubic-bezier(0.2, 1.4, 0.4, 1) both; animation-delay: calc(var(--i) * 80ms + 200ms);
}
.lobby__code span:nth-child(3) { margin-right: clamp(6px, 1vw, 18px); }
@keyframes digit { from { opacity: 0; transform: translateY(-30px) rotateX(70deg); } }
.lobby__qr { width: clamp(200px, 22vw, 320px); box-shadow: 0 20px 50px -24px rgba(20, 33, 61, 0.45); border: 1px solid var(--border); padding: 12px; border-radius: 18px; animation: qrIn 800ms var(--ease) both 300ms; }
@keyframes qrIn { from { opacity: 0; transform: scale(0.85) rotate(-4deg); } }
.lobby__players { grid-column: 1 / -1; }
.lobby__count { margin: 0 0 var(--s3); font-size: 18px; }
.lobby__count strong { font-size: 28px; color: var(--accent); }
.chips { list-style: none; margin: 0; padding: 0; display: flex; flex-wrap: wrap; gap: var(--s2); }
.chip { padding: 8px 16px; border-radius: 999px; background: var(--surface); border: 1px solid var(--border); font-weight: 600; font-size: clamp(14px, 1.3vw, 19px); box-shadow: 0 4px 14px -8px rgba(20, 33, 61, 0.3); cursor: default; }
.chip-enter-active { animation: chipIn 600ms cubic-bezier(0.2, 1.5, 0.4, 1); }
.chip-enter-active { background: var(--accent-soft); border-color: var(--accent); }
.chip-leave-active { transition: opacity 200ms, transform 200ms; }
.chip-leave-to { opacity: 0; transform: scale(0.5); }
@keyframes chipIn { from { opacity: 0; transform: scale(0.3) translateY(20px); } }

/* Quiz */
.intro { max-width: 720px; }
.intro__bar { height: 10px; border-radius: 999px; background: var(--border); overflow: hidden; margin-bottom: var(--s2); }
.intro__fill { height: 100%; background: linear-gradient(90deg, var(--accent), #14b8a6); transform-origin: left; }
.quiz-meta { display: flex; align-items: center; gap: var(--s5); margin-bottom: var(--s5); }
.answered { display: flex; align-items: baseline; gap: 6px; font-size: 18px; }
.answered strong { font-size: 40px; }
.tiles { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--s3); }
.tile {
  display: flex; align-items: center; gap: var(--s3); min-height: clamp(64px, 11vh, 120px); padding: var(--s3) var(--s5);
  border-radius: var(--r-lg); background: var(--opt-color); color: #fff; font-size: clamp(18px, 2vw, 30px); font-weight: 600;
  box-shadow: inset 0 -5px 0 rgba(0, 0, 0, 0.18); animation: tileIn 500ms cubic-bezier(0.2, 1.3, 0.4, 1) both; animation-delay: calc(var(--i) * 90ms);
}
.tile__k { display: grid; place-items: center; width: 1.8em; height: 1.8em; border-radius: 10px; background: rgba(255, 255, 255, 0.22); flex: none; font-size: 0.8em; }
@keyframes tileIn { from { opacity: 0; transform: scale(0.8) translateY(20px); } }
.reveal-line { display: flex; align-items: center; gap: var(--s3); flex-wrap: wrap; margin: 0 0 var(--s5); font-size: 17px; }
.reveal-line .badge { font-size: 16px; padding: 6px 12px; height: auto; animation: tileIn 600ms cubic-bezier(0.2, 1.4, 0.4, 1) both; }
.fastest { display: inline-flex; align-items: center; gap: 6px; padding: 4px 12px; border-radius: 999px; background: #fef3c7; color: #92400e; animation: tileIn 600ms cubic-bezier(0.2, 1.4, 0.4, 1) both 400ms; }
.board-wrap { max-width: 760px; width: 100%; }
.resp-count { display: flex; align-items: center; gap: var(--s3); margin: calc(-1 * var(--s3)) 0 var(--s4); font-size: 16px; flex-wrap: wrap; }
.scene .bars { max-width: 980px; }
.cloud-wrap { flex: 1; min-height: 320px; height: 52vh; background: var(--surface); border: 1px solid var(--border); border-radius: 20px; padding: var(--s3); }
.waiting { display: flex; align-items: center; gap: var(--s3); font-size: 18px; }

/* Soru-cevap */
.qa { list-style: none; margin: 0; padding: 0; display: grid; gap: var(--s2); max-width: 980px; }
.qa__item { display: flex; align-items: center; gap: var(--s4); padding: var(--s3) var(--s4); border-radius: var(--r-lg); background: var(--surface); border: 1px solid var(--border); font-size: clamp(16px, 1.5vw, 22px); transition: opacity 300ms; }
.qa__item--done { opacity: 0.5; }
.qa__votes { display: inline-flex; align-items: center; gap: 6px; min-width: 64px; padding: 6px 10px; border-radius: 999px; background: var(--accent-soft); color: var(--accent); font-weight: 700; font-size: 0.85em; justify-content: center; }
.qa__text { flex: 1; min-width: 0; overflow-wrap: anywhere; display: grid; gap: 2px; font-weight: 500; }
.qa-move { transition: transform 600ms cubic-bezier(0.3, 1.2, 0.4, 1); }
.qa-enter-active { animation: chipIn 500ms cubic-bezier(0.2, 1.3, 0.4, 1); }

/* Bitiş */
.end { align-items: center; text-align: center; }
.end .scene__q { padding-right: 0; }
.end__lead { font-size: 20px; }
.podium { display: grid; grid-template-columns: repeat(3, minmax(120px, 220px)); align-items: end; gap: var(--s3); margin-top: var(--s4); }
.podium__col { display: flex; flex-direction: column; align-items: center; gap: var(--s2); }
.podium__name { font-size: clamp(18px, 2vw, 28px); font-weight: 700; animation: qIn 600ms var(--ease) both; }
.podium__score { font-size: 18px; color: var(--muted); font-weight: 600; }
.podium__block { width: 100%; display: grid; place-items: start center; padding-top: var(--s3); border-radius: 14px 14px 0 0; color: #fff; font-size: 44px; font-weight: 800; transform-origin: bottom; animation: grow 900ms cubic-bezier(0.2, 1.2, 0.4, 1) both; }
.podium__col--1 .podium__block { height: 220px; background: linear-gradient(#eab308, #ca8a04); animation-delay: 900ms; }
.podium__col--2 .podium__block { height: 160px; background: linear-gradient(#94a3b8, #64748b); animation-delay: 500ms; }
.podium__col--3 .podium__block { height: 110px; background: linear-gradient(#d97706, #b45309); animation-delay: 200ms; }
.podium__col--1 .podium__name { animation-delay: 1500ms; }
.podium__col--2 .podium__name { animation-delay: 1100ms; }
.podium__col--3 .podium__name { animation-delay: 800ms; }
@keyframes grow { from { transform: scaleY(0); } }

/* Kontroller */
.controls { display: flex; align-items: center; gap: var(--s3); padding: var(--s3) var(--s5); background: color-mix(in srgb, var(--surface) 85%, transparent); backdrop-filter: blur(8px); border-top: 1px solid var(--border); }
.dots-nav { list-style: none; margin: 0 auto; padding: 0; display: flex; gap: 6px; flex-wrap: wrap; justify-content: center; }
.dot { display: grid; place-items: center; width: 32px; height: 32px; border-radius: 50%; border: 1px solid var(--border); background: var(--surface); color: var(--muted); cursor: pointer; transition: all 200ms var(--ease); }
.dot--done { background: var(--accent-soft); color: var(--accent); border-color: transparent; }
.dot--on { background: var(--accent); color: var(--accent-ink); border-color: var(--accent); transform: scale(1.15); box-shadow: 0 0 0 4px var(--accent-ring); }
.dot:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.btn--next { min-width: 150px; justify-content: center; height: 40px; }
@media (max-width: 900px) {
  .lobby { grid-template-columns: 1fr; }
  .scene__q { padding-right: 0; }
  .joinbox { display: none; }
  .tiles { grid-template-columns: 1fr; }
}
@media (prefers-reduced-motion: reduce) {
  .scene__q, .lobby__code span, .lobby__qr, .tile, .podium__block, .podium__name, .reveal-line .badge, .fastest { animation: none; }
  .scene-enter-active, .scene-leave-active { transition: none; }
}
</style>
