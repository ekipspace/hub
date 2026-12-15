/* Sunum ekranının (host) oyun motoru. Oturumun tek doğru kaynağı budur:
   katılımcıların mesajlarını işler, puanı hesaplar, herkese "state" anlık görüntüsü yayar.
   Durum tarayıcıda saklanır; sayfa yenilenince oturum kaldığı yerden sürer. */

import { reactive, computed } from "vue";
import { connect } from "./transport";
import { readJson, writeJson, makeId } from "./base";
import { cleanText, tally, MAX_WORD, MAX_QUESTION, MAX_NAME } from "./words";

const STATE_PREFIX = "nabiz-host-";
export const RECENT_KEY = "nabiz-recent-v1";
const INTRO_MS = 3500; // quiz sorusu seçenekler açılmadan önce okunur
const BROADCAST_EVERY = 300; // yayınları birleştir (Realtime mesaj kotası)
const KEEPALIVE = 8000;

export function newCode() {
  const n = new Uint32Array(1);
  crypto.getRandomValues(n);
  return String(100000 + (n[0] % 900000));
}

export function createSession(code, deck) {
  const s = {
    code,
    title: deck.title || "Nabız",
    activities: deck.activities,
    index: -1, // -1: lobi; activities.length: bitiş
    phase: "lobby", // lobby | intro | open | reveal | board | closed | end
    players: {}, // pid → { name, score, joinedAt }
    responses: {}, // aid → { pid → { value, ms, points, correct } }
    words: {}, // aid → { pid → [kelime] }
    questions: {}, // aid → [{ id, pid, name, text, votes: [pid], answered, at }]
    prevScores: {},
    seen: {}, // işlenmiş kelime gönderimleri (yeniden yollamaya karşı) // quiz açılmadan önceki puanlar (skor tablosu animasyonu için)
    openedAt: 0,
    endsAt: 0,
    createdAt: Date.now(),
  };
  writeJson(STATE_PREFIX + code, s);
  const recent = readJson(RECENT_KEY, []).filter((r) => r.code !== code);
  recent.unshift({ code, title: s.title, at: s.createdAt });
  writeJson(RECENT_KEY, recent.slice(0, 5));
  return s;
}

export function loadSession(code) {
  return readJson(STATE_PREFIX + code);
}

export function useHost(code, transportInfo) {
  const saved = loadSession(code);
  const st = reactive(saved || {});
  const live = reactive({ connected: false, now: Date.now() });

  const act = computed(() => st.activities && st.activities[st.index]);
  const playerList = computed(() =>
    Object.entries(st.players || {}).map(([pid, p]) => ({ pid, ...p }))
  );
  const answeredCount = computed(() => (act.value ? Object.keys(st.responses[act.value.id] || {}).length : 0));

  let channel = null;
  let timer = null;
  let sendTimer = null;
  let keepalive = null;
  let saveTimer = null;

  function save() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => writeJson(STATE_PREFIX + code, st), 200);
  }

  /* ---------- Katılımcıya giden görünüm ---------- */
  function snapshot() {
    const a = act.value;
    const view = {
      code: st.code,
      title: st.title,
      index: st.index,
      total: st.activities.length,
      phase: st.phase,
      players: Object.fromEntries(Object.entries(st.players).map(([pid, p]) => [pid, { n: p.name, s: p.score }])),
      act: null,
    };
    if (a) {
      const pub = { id: a.id, type: a.type, title: a.title };
      if (a.type === "poll" || a.type === "quiz") {
        pub.options = st.phase === "intro" ? [] : a.options;
        const resp = st.responses[a.id] || {};
        pub.answered = Object.keys(resp);
        if (a.type === "poll") {
          pub.counts = counts(a, resp);
          pub.mine = Object.fromEntries(Object.entries(resp).map(([pid, r]) => [pid, r.value]));
        }
        if (a.type === "quiz") {
          pub.time = a.time;
          if (st.phase === "reveal" || st.phase === "board") {
            pub.correct = a.correct;
            pub.counts = counts(a, resp);
            pub.result = Object.fromEntries(Object.entries(resp).map(([pid, r]) => [pid, { v: r.value, p: r.points }]));
          }
        }
      }
      if (a.type === "wordcloud") {
        const w = st.words[a.id] || {};
        pub.perPerson = a.perPerson || 3;
        pub.words = tally(w).slice(0, 80).map((x) => [x.text, x.count]);
        pub.sent = Object.fromEntries(Object.entries(w).map(([pid, l]) => [pid, l.length]));
      }
      if (a.type === "qa") {
        pub.questions = (st.questions[a.id] || []).map((q) => ({
          id: q.id,
          pid: q.pid,
          name: q.name,
          text: q.text,
          votes: q.votes,
          answered: q.answered,
        }));
      }
      view.act = pub;
    }
    return view;
  }

  function counts(a, resp) {
    const c = a.options.map(() => 0);
    for (const r of Object.values(resp)) if (c[r.value] !== undefined) c[r.value]++;
    return c;
  }

  function broadcastNow() {
    sendTimer = null;
    if (!channel) return;
    const rem = st.phase === "open" && st.endsAt ? Math.max(0, st.endsAt - Date.now()) : st.phase === "intro" ? Math.max(0, st.openedAt - Date.now()) : null;
    channel.send({ t: "state", s: snapshot(), rem });
  }

  function broadcast() {
    save();
    if (!sendTimer) sendTimer = setTimeout(broadcastNow, BROADCAST_EVERY);
  }

  /* ---------- Katılımcıdan gelen ---------- */
  function onMessage(m) {
    if (!m || typeof m !== "object" || typeof m.pid !== "string" || m.pid.length > 64) return;
    const pid = m.pid;
    if (m.t === "join") {
      const name = cleanText(m.name, MAX_NAME) || "Katılımcı";
      const p = st.players[pid];
      if (!p) st.players[pid] = { name, score: 0, joinedAt: Date.now() };
      else p.name = name;
      broadcast();
      return;
    }
    if (m.t === "hello") return broadcast();
    if (!st.players[pid]) return; // önce katılmalı
    const a = act.value;
    if (!a || m.aid !== a.id) return;

    if (m.t === "answer" && (a.type === "poll" || a.type === "quiz")) {
      const v = Number(m.value);
      if (!Number.isInteger(v) || v < 0 || v >= a.options.length) return;
      const resp = (st.responses[a.id] ||= {});
      if (a.type === "poll") {
        if (st.phase !== "open") return;
        resp[pid] = { value: v };
      } else {
        if (st.phase !== "open" || resp[pid]) return; // quizde cevap değişmez
        const ms = Date.now() - st.openedAt;
        const limit = a.time * 1000;
        const correct = v === a.correct;
        const points = correct ? Math.round(1000 * (1 - Math.min(ms, limit) / limit / 2)) : 0;
        resp[pid] = { value: v, ms, points, correct };
        if (Object.keys(resp).length >= Object.keys(st.players).length) reveal();
      }
      broadcast();
      return;
    }

    if (m.t === "words" && a.type === "wordcloud" && st.phase === "open") {
      // Katılımcı onay görene kadar yeniden yollar: aynı gönderimi iki kez sayma
      const seen = (st.seen ||= {});
      if (typeof m.wid !== "string" || seen[m.wid]) return broadcast();
      seen[m.wid] = 1;
      const list = (st.words[a.id] ||= {});
      const mine = (list[pid] ||= []);
      const max = a.perPerson || 3;
      for (const w of Array.isArray(m.words) ? m.words : []) {
        const t = cleanText(w, MAX_WORD);
        if (t && mine.length < max) mine.push(t);
      }
      broadcast();
      return;
    }

    if (a.type === "qa") {
      const qs = (st.questions[a.id] ||= []);
      if (m.t === "ask") {
        const text = cleanText(m.text, MAX_QUESTION);
        if (!text || typeof m.qid !== "string" || qs.some((q) => q.id === m.qid)) return broadcast();
        if (qs.length >= 200) return;
        qs.push({ id: m.qid, pid, name: m.anon ? "" : st.players[pid].name, text, votes: [], answered: false, at: Date.now() });
        broadcast();
      }
      if (m.t === "vote") {
        const q = qs.find((x) => x.id === m.qid);
        if (!q) return;
        const has = q.votes.includes(pid);
        if (m.on && !has) q.votes.push(pid);
        if (!m.on && has) q.votes = q.votes.filter((x) => x !== pid);
        broadcast();
      }
    }
  }

  /* ---------- Akış ---------- */
  function enter(i) {
    clearTimeout(timer);
    st.index = i;
    st.endsAt = 0;
    const a = act.value;
    if (!a) st.phase = i < 0 ? "lobby" : "end";
    else if (a.type === "quiz") {
      if (st.responses[a.id] && Object.keys(st.responses[a.id]).length) {
        // Daha önce oynanmış soruya geri dönüldü: sonucu göster, tekrar puanlama
        st.phase = "reveal";
      } else {
        st.phase = "intro";
        st.openedAt = Date.now() + INTRO_MS;
        timer = setTimeout(openQuiz, INTRO_MS);
      }
    } else st.phase = "open";
    broadcastSoon();
  }

  function broadcastSoon() {
    save();
    clearTimeout(sendTimer);
    sendTimer = null;
    broadcastNow();
  }

  function openQuiz() {
    const a = act.value;
    if (!a || a.type !== "quiz") return;
    st.prevScores = Object.fromEntries(Object.entries(st.players).map(([pid, p]) => [pid, p.score]));
    st.phase = "open";
    st.openedAt = Date.now();
    st.endsAt = st.openedAt + a.time * 1000;
    timer = setTimeout(reveal, a.time * 1000 + 300);
    broadcastSoon();
  }

  function reveal() {
    clearTimeout(timer);
    const a = act.value;
    if (!a || a.type !== "quiz" || st.phase !== "open") return;
    st.phase = "reveal";
    st.endsAt = 0;
    for (const [pid, r] of Object.entries(st.responses[a.id] || {})) {
      if (st.players[pid] && !r.scored) {
        st.players[pid].score += r.points;
        r.scored = true;
      }
    }
    broadcastSoon();
  }

  /* Sunucunun sonraki adımı: quizde açık → sonuç → skor tablosu → sonraki soru */
  function next() {
    const a = act.value;
    if (a && a.type === "quiz") {
      if (st.phase === "intro") return openQuiz();
      if (st.phase === "open") return reveal();
      if (st.phase === "reveal") {
        st.phase = "board";
        return broadcastSoon();
      }
    }
    if (st.index < st.activities.length) enter(st.index + 1);
  }

  function prev() {
    if (st.index > -1) enter(st.index - 1);
  }

  function goto(i) {
    enter(i);
  }

  function setPhase(p) {
    st.phase = p;
    broadcastSoon();
  }

  function markAnswered(qid) {
    const a = act.value;
    const q = a && (st.questions[a.id] || []).find((x) => x.id === qid);
    if (q) {
      q.answered = !q.answered;
      broadcastSoon();
    }
  }

  function removeWord(key) {
    const a = act.value;
    const list = a && st.words[a.id];
    if (!list) return;
    for (const pid of Object.keys(list)) {
      list[pid] = list[pid].filter((w) => cleanText(w, MAX_WORD).toLocaleLowerCase("tr") !== key);
    }
    broadcastSoon();
  }

  function kick(pid) {
    delete st.players[pid];
    broadcastSoon();
  }

  async function start() {
    channel = await connect({
      ...transportInfo,
      code,
      role: "host",
      onMessage,
      onStatus(on) {
        live.connected = on;
        if (on) broadcastSoon();
      },
    });
    keepalive = setInterval(broadcastNow, KEEPALIVE);
    // Yenilemeden sonra: açık quizin süresi devam etsin ya da bitmişse sonucu göster
    const a = act.value;
    if (a && a.type === "quiz") {
      if (st.phase === "intro") openQuiz();
      else if (st.phase === "open") {
        const left = st.endsAt - Date.now();
        if (left <= 0) reveal();
        else timer = setTimeout(reveal, left + 300);
      }
    }
  }

  function stop() {
    clearTimeout(timer);
    clearTimeout(sendTimer);
    clearInterval(keepalive);
    if (channel) channel.close();
  }

  return { st, live, act, playerList, answeredCount, exists: !!saved, start, stop, next, prev, goto, setPhase, reveal, markAnswered, removeWord, kick, makeId };
}
