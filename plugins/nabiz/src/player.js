/* Katılımcı tarafı: host'un yaydığı anlık görüntüyü gösterir, cevabı host'a yollar.
   Gönderilen her şey host'un görüntüsünde görünene kadar birkaç saniyede bir yeniden yollanır
   (Realtime/WS mesajı kaybolabilir; host aynı mesajı iki kez işlemekten etkilenmez). */

import { reactive, computed } from "vue";
import { connect } from "./transport";
import { readJson, writeJson, makeId } from "./base";

const ME_KEY = "nabiz-me-v1";
const RESEND = 2500;

export function usePlayer(code, transportInfo) {
  const saved = readJson(ME_KEY, {});
  const me = reactive({
    pid: saved.pid || makeId(),
    name: saved.name || "",
    joined: false,
  });
  writeJson(ME_KEY, { pid: me.pid, name: me.name });

  const view = reactive({ s: null, deadline: 0, connected: false, lastSeen: 0 });
  const act = computed(() => view.s && view.s.act);
  const myScore = computed(() => (view.s && view.s.players[me.pid] ? view.s.players[me.pid].s : 0));
  const rank = computed(() => {
    if (!view.s) return 0;
    const list = Object.entries(view.s.players).sort((a, b) => b[1].s - a[1].s);
    return list.findIndex(([pid]) => pid === me.pid) + 1;
  });

  /* Bekleyen gönderimler: anahtar → { msg, done(snapshot) } */
  const pending = new Map();
  let channel = null;
  let resendTimer = null;

  function send(key, msg, done) {
    const full = { ...msg, pid: me.pid };
    pending.set(key, { msg: full, done });
    if (channel) channel.send(full);
  }

  function flush() {
    if (!channel) return;
    for (const p of pending.values()) channel.send(p.msg);
  }

  function onMessage(m) {
    if (!m || m.t !== "state" || !m.s) return;
    view.s = m.s;
    view.lastSeen = Date.now();
    view.deadline = typeof m.rem === "number" ? Date.now() + m.rem : 0;
    if (m.s.players[me.pid]) me.joined = true;
    else if (me.joined && me.name) {
      // host listeden çıkardı ya da oturumu yeniden kurdu: yeniden katıl
      me.joined = false;
      join(me.name);
    }
    for (const [k, p] of pending) if (p.done(m.s)) pending.delete(k);
  }

  function join(name) {
    me.name = name;
    writeJson(ME_KEY, { pid: me.pid, name });
    send("join", { t: "join", name }, (s) => !!s.players[me.pid]);
  }

  function answer(aid, value) {
    send(`a:${aid}`, { t: "answer", aid, value }, (s) => {
      if (!s.act || s.act.id !== aid) return true;
      if (s.act.mine) return s.act.mine[me.pid] === value;
      return (s.act.answered || []).includes(me.pid) || s.phase !== "open";
    });
  }

  function words(aid, list) {
    const wid = makeId();
    const key = `w:${wid}`;
    const before = act.value && act.value.sent ? act.value.sent[me.pid] || 0 : 0;
    send(key, { t: "words", aid, wid, words: list }, (s) => !s.act || s.act.id !== aid || (s.act.sent && (s.act.sent[me.pid] || 0) > before) || s.phase !== "open");
  }

  function ask(aid, text, anon) {
    const qid = makeId();
    send(`q:${qid}`, { t: "ask", aid, qid, text, anon }, (s) => !s.act || s.act.id !== aid || (s.act.questions || []).some((q) => q.id === qid));
  }

  function vote(aid, qid, on) {
    send(`v:${qid}`, { t: "vote", aid, qid, on }, (s) => {
      const q = s.act && s.act.id === aid && (s.act.questions || []).find((x) => x.id === qid);
      return !q || q.votes.includes(me.pid) === on;
    });
  }

  async function start() {
    channel = await connect({
      ...transportInfo,
      code,
      role: "player",
      onMessage,
      onStatus(on) {
        view.connected = on;
        if (on) {
          if (me.name) join(me.name);
          else channel && channel.send({ t: "hello", pid: me.pid });
          flush();
        }
      },
    });
    if (view.connected) {
      if (me.name) join(me.name);
      else channel.send({ t: "hello", pid: me.pid });
    }
    resendTimer = setInterval(flush, RESEND);
  }

  function stop() {
    clearInterval(resendTimer);
    if (channel) channel.close();
  }

  return { me, view, act, myScore, rank, join, answer, words, ask, vote, start, stop };
}
