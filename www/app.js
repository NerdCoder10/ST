/* Daily Japanese Quiz — website, installable PWA, and native app (via Capacitor).
 * - A 25-question pop-up quiz each day, weighted toward vocabulary so every word gets taught.
 * - New words get a "learn" card first; missed questions are asked again later in the same quiz.
 * - A question is "mastered" after 3 correct answers on non-consecutive days; until then it keeps coming back.
 * - Every answer is saved in an on-device database (IndexedDB) to show what you struggle with and what you know.
 * - The app checks for a new version when opened and updates itself.
 */
(() => {
  "use strict";

  // ---------- platform ----------
  const Cap = window.Capacitor;
  const isNative = !!(Cap && Cap.isNativePlatform && Cap.isNativePlatform());
  const LocalNotifications = isNative ? Cap.Plugins.LocalNotifications : null;

  // ---------- settings & quick state (localStorage) ----------
  const K = { state: "jq-state", prog: "jq-progress", ai: "jq-ai-items", key: "jq-claude-key" };
  const SCHEMA = 2;
  const defaults = {
    schema: SCHEMA, remindTime: "09:00", perDay: 25, factsPerDay: 2,
    nag: true, nagInterval: 30, nagCount: 6, enabled: false,
    model: "claude-opus-5-5", autoGenerate: true, lastGenAttempt: 0, genStatus: "",
    lastCompleted: null, streak: 0, history: {}, daily: null, appVersion: null
  };
  const load = (k, fb) => { try { return JSON.parse(localStorage.getItem(k)) ?? fb; } catch { return fb; } };
  const saved = load(K.state, {});
  let state = { ...defaults, ...saved };
  let prog = load(K.prog, {});      // id -> { count, last, seen, wrong, right, tries }
  let aiItems = load(K.ai, []);     // questions Claude generated
  if (Object.keys(saved).length && (saved.schema || 1) < SCHEMA) { // upgrade from the 10-question version
    state.perDay = 25; state.schema = SCHEMA;
    if (state.daily && state.daily.idx === 0 && !state.daily.answered) state.daily = null;
  }

  function save() {
    localStorage.setItem(K.state, JSON.stringify(state));
    localStorage.setItem(K.prog, JSON.stringify(prog));
    localStorage.setItem(K.ai, JSON.stringify(aiItems));
    DB.put("kv", { remindTime: state.remindTime, lastCompleted: state.lastCompleted }, "state"); // read by the service worker
  }

  // ---------- results database (IndexedDB, on this device) ----------
  const DB = (() => {
    let opening = null;
    function open() {
      if (!("indexedDB" in window)) return Promise.reject(new Error("no IndexedDB"));
      return opening ||= new Promise((resolve, reject) => {
        const r = indexedDB.open("daily-quiz", 2);
        r.onupgradeneeded = () => {
          const db = r.result;
          if (!db.objectStoreNames.contains("kv")) db.createObjectStore("kv");
          if (!db.objectStoreNames.contains("attempts")) {
            const s = db.createObjectStore("attempts", { keyPath: "n", autoIncrement: true });
            s.createIndex("item", "item");
            s.createIndex("day", "day");
          }
        };
        r.onsuccess = () => { r.result.onversionchange = () => r.result.close(); resolve(r.result); };
        r.onerror = () => reject(r.error);
      });
    }
    const tx = (store, mode, fn) => open().then((db) => new Promise((resolve, reject) => {
      const t = db.transaction(store, mode);
      const req = fn(t.objectStore(store));
      t.oncomplete = () => resolve(req && req.result);
      t.onerror = () => reject(t.error);
    }));
    return {
      put: (store, val, key) => tx(store, "readwrite", (s) => s.put(val, key)).catch(() => {}),
      add: (store, val) => tx(store, "readwrite", (s) => s.add(val)).catch((e) => console.warn("db", e)),
      all: (store) => tx(store, "readonly", (s) => s.getAll()).catch(() => []),
      clear: (store) => tx(store, "readwrite", (s) => s.clear()).catch(() => {})
    };
  })();
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {}); // ask the browser not to evict it

  // ---------- dates & seeded randomness ----------
  const pad = (n) => String(n).padStart(2, "0");
  const dayKey = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
  const daysBetween = (a, b) => Math.round((new Date(b + "T12:00") - new Date(a + "T12:00")) / 86400000);
  function seeded(seedStr) {
    let h = 2166136261;
    for (const c of seedStr) { h ^= c.codePointAt(0); h = Math.imul(h, 16777619); }
    return () => { h += 0x6D2B79F5; let t = h; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  function shuffle(arr, rnd) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }
  function hash(s) { let h = 5381; for (const c of s) h = (Math.imul(h, 33) ^ c.codePointAt(0)) >>> 0; return h.toString(36); }

  // ---------- items & mastery ----------
  const MASTER_AT = 3;
  let itemMap = new Map();
  function rebuildItems() {
    itemMap = new Map();
    for (const it of window.JP.items) itemMap.set(it.id, it);
    aiItems.forEach((it, i) => itemMap.set(it.id, { ...it, cat: "ai", order: i }));
  }
  const isMastered = (id) => (prog[id]?.count || 0) >= MASTER_AT;
  // A correct answer only counts if the last counted day was at least 2 days ago (non-consecutive days).
  const canCountOn = (id, day) => !prog[id]?.last || daysBetween(prog[id].last, day) >= 2;

  function recordAnswer(id, correct, day) {
    const p = prog[id] || (prog[id] = { count: 0, last: null, seen: null, wrong: null, right: 0, tries: 0 });
    p.tries++; p.seen = day;
    if (correct) {
      p.right++;
      if (p.count < MASTER_AT && canCountOn(id, day)) { p.count++; p.last = day; }
    } else p.wrong = day;
  }
  const errRate = (id) => { const p = prog[id]; return p && p.tries ? (p.tries - p.right) / p.tries : 0; };

  // ---------- choose today's questions ----------
  // Weighted toward vocabulary so the whole word list gets taught.
  const NEW_ORDER = ["vocab", "hiragana", "vocab", "numbers", "vocab", "particles", "vocab", "ai", "vocab"];

  function buildDaily(day) {
    const N = Math.max(1, state.perDay);
    const maxFacts = Math.min(3, Math.max(0, state.factsPerDay));
    const rnd = seeded("pick" + day);
    const all = [...itemMap.values()];
    const chosen = [];
    const bases = new Set();
    let facts = 0;
    // "kana:あ:read" and "kana:あ:write" share a base; asking both on one day would give the answer away.
    const baseOf = (id) => (/^(kana|num|voc):/.test(id) ? id.replace(/:[^:]+$/, "") : id);
    const take = (it) => {
      if (chosen.includes(it.id) || bases.has(baseOf(it.id))) return false;
      if (it.cat === "facts") { if (facts >= maxFacts) return false; facts++; }
      chosen.push(it.id); bases.add(baseOf(it.id)); return true;
    };

    // 1) Reviews: seen, not mastered, and a correct answer today would count.
    //    Missed most recently first, then the ones you get wrong most often, then fewest correct days.
    const reviews = all.filter((it) => prog[it.id] && !isMastered(it.id) && canCountOn(it.id, day))
      .sort((a, b) => {
        const pa = prog[a.id], pb = prog[b.id];
        return (pb.wrong || "").localeCompare(pa.wrong || "") || errRate(b.id) - errRate(a.id) ||
          pa.count - pb.count || (pa.seen || "").localeCompare(pb.seen || "");
      });
    // 2) New items, one queue per category. Hiragana/numbers/vocab in teaching order; others shuffled.
    const queues = {};
    for (const it of all) { if (!prog[it.id]) (queues[it.cat] ||= []).push(it); }
    for (const [cat, q] of Object.entries(queues)) {
      queues[cat] = ["hiragana", "numbers", "vocab"].includes(cat)
        ? q.sort((a, b) => a.order - b.order || (a.id < b.id ? -1 : 1)) : shuffle(q, rnd);
    }

    const newSlots = Math.min(Math.max(3, Math.ceil(N * 0.4)), N); // keep learning new things every day
    for (const it of reviews) { if (chosen.length >= N - newSlots) break; take(it); }
    for (const it of queues.facts || []) { if (facts >= maxFacts || chosen.length >= N) break; take(it); }

    let progress = true;
    while (chosen.length < N && progress) {
      progress = false;
      for (const cat of NEW_ORDER) {
        if (chosen.length >= N) break;
        const q = queues[cat];
        const k = q ? q.findIndex((it) => take(it)) : -1; // skipped twins stay queued for another day
        if (k >= 0) { q.splice(k, 1); progress = true; }
      }
    }
    for (const it of reviews) { if (chosen.length >= N) break; take(it); }
    return shuffle(chosen, rnd);
  }

  // Steps shown in the pop-up: "learn" cards for new words, the questions, and retries of missed ones.
  function buildSteps(ids) {
    const steps = ids.map((id) => ({ t: "q", id }));
    for (const id of ids) {
      const it = itemMap.get(id);
      if (prog[id] || !isTeachable(it)) continue;
      const pos = steps.findIndex((s) => s.t === "q" && s.id === id);
      steps.splice(Math.max(0, pos - 2), 0, { t: "learn", id });
    }
    return steps;
  }
  const isTeachable = (it) => it && (it.learn || (it.cat === "ai" && it.kind === "vocab"));
  function learnCard(it) {
    if (it.learn) return { jp: it.learn.jp, en: it.learn.en };
    return it.big ? { jp: it.big, en: it.a } : { jp: it.a, en: it.prompt };
  }

  function optionsFor(it, day) {
    const rnd = seeded(day + it.id);
    const cands = [...new Set(it.w)].filter((x) => x && x !== it.a);
    const strong = shuffle(cands.slice(0, 4), rnd).slice(0, 2); // look-alikes / common mistakes come first in w
    const rest = shuffle(cands.filter((x) => !strong.includes(x)), rnd);
    return shuffle([it.a, ...strong, ...rest].slice(0, 4), rnd);
  }

  function ensureDaily() {
    const today = dayKey();
    if (!state.daily || state.daily.date !== today) {
      const ids = buildDaily(today);
      state.daily = { date: today, ids, steps: buildSteps(ids), idx: 0, score: 0, answered: false, missed: [] };
      save();
    }
    const d = state.daily;
    if (!d.steps) d.steps = d.ids.map((id) => ({ t: "q", id }));
    d.missed ||= [];
    d.steps = d.steps.filter((s) => itemMap.has(s.id)); // drop deleted Claude questions
    d.ids = d.ids.filter((id) => itemMap.has(id));
    return d;
  }

  // ---------- UI helpers ----------
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const catName = (k) => (window.JP.CATEGORIES.find((c) => c.key === k) || { name: k }).name;
  const describe = (it) => (it.big ? `${it.prompt} ${it.big}` : it.prompt);

  function showView(name) {
    document.querySelectorAll(".tab").forEach((t) => t.classList.toggle("active", t.dataset.view === name));
    document.querySelectorAll(".view").forEach((v) => v.classList.toggle("active", v.id === "view-" + name));
    if (name === "progress") renderProgress();
  }
  document.querySelectorAll(".tab").forEach((t) => t.addEventListener("click", () => showView(t.dataset.view)));

  function renderStreak() {
    const y = dayKey(addDays(new Date(), -1));
    if (state.lastCompleted && state.lastCompleted !== dayKey() && state.lastCompleted !== y) state.streak = 0;
    $("#streak").textContent = `🔥 ${state.streak}`;
  }

  // ---------- Today tab (summary + button that opens the pop-up) ----------
  function renderToday() {
    const today = dayKey();
    const d = ensureDaily();
    renderStreak();
    const due = isDueNow();
    $("#banner").classList.toggle("hidden", !due);
    $("#banner").textContent = "⏰ Today's quiz is due. Finish it to stop the reminders.";
    const card = $("#today-card");
    if (state.lastCompleted === today) {
      const h = state.history[today] || { score: 0, total: d.ids.length };
      const missed = d.missed.map((id) => itemMap.get(id)).filter(Boolean);
      card.innerHTML = `<div class="done">
        <p class="big-emoji">✅</p>
        <h2>おつかれさま！ Done for today</h2>
        <p>You scored <b>${h.score} / ${h.total}</b>. Streak: <b>${state.streak}</b> day${state.streak === 1 ? "" : "s"}.</p>
        ${missed.length ? `<h3>To review</h3><ul class="mini-list">${missed.map((it) => `<li><span class="jp">${esc(describe(it))}</span><b class="jp">${esc(it.a)}</b></li>`).join("")}</ul>` : ""}
        <p class="muted">Missed questions, and ones not yet right on 3 separate days, will come back.</p>
      </div>`;
      return;
    }
    const total = d.steps.filter((s) => s.t !== "learn" && s.t !== "retry").length;
    const doneQ = d.steps.slice(0, d.idx).filter((s) => s.t === "q").length;
    const newWords = d.steps.filter((s) => s.t === "learn").length;
    card.innerHTML = `
      <h2>Today's quiz</h2>
      <p>${total} questions${newWords ? ` · ${newWords} new word${newWords === 1 ? "" : "s"} to learn` : ""} · about ${Math.max(3, Math.round(total * 0.25))} min</p>
      ${doneQ ? `<div class="progress"><div style="width:${(doneQ / total) * 100}%"></div></div><p class="muted">${doneQ} of ${total} done</p>` : ""}
      <button class="primary wide" id="start-btn">${doneQ ? "Continue" : "Start"} today's quiz</button>`;
    $("#start-btn").addEventListener("click", openQuiz);
  }

  // ---------- the quiz pop-up ----------
  const modal = $("#quiz-modal");
  let shownAt = 0;
  function openQuiz() {
    if (state.lastCompleted === dayKey()) return;
    modal.classList.remove("hidden");
    document.body.classList.add("modal-open");
    renderStep();
  }
  function closeQuiz() {
    modal.classList.add("hidden");
    document.body.classList.remove("modal-open");
    renderToday();
  }
  $("#quiz-close").addEventListener("click", closeQuiz);

  function renderStep() {
    const today = dayKey();
    const d = ensureDaily();
    // Answered but closed the app before tapping Next: move on instead of asking again.
    if (d.answered) { d.answered = false; d.idx++; save(); }
    if (d.idx >= d.steps.length) { if (state.lastCompleted !== today) completeToday(); return showFinish(); }

    const step = d.steps[d.idx];
    const it = itemMap.get(step.id);
    const qSteps = d.steps.filter((s) => s.t === "q");
    const qNum = d.steps.slice(0, d.idx + 1).filter((s) => s.t === "q").length;
    $("#quiz-count").textContent = step.t === "learn" ? "New word" : step.t === "retry" ? "Try again" : `Question ${qNum} of ${qSteps.length}`;
    $("#quiz-bar").style.width = `${(d.steps.slice(0, d.idx).filter((s) => s.t === "q").length / qSteps.length) * 100}%`;
    const body = $("#quiz-body");

    if (step.t === "learn") {
      const c = learnCard(it);
      body.innerHTML = `
        <div class="learn">
          <span class="chip chip-vocab">New word</span>
          <p class="big jp">${esc(c.jp)}</p>
          <p class="learn-en">${esc(c.en)}</p>
          <p class="muted">Remember it: you'll be asked in a moment.</p>
        </div>
        <button class="primary next">Got it</button>`;
      body.querySelector(".next").addEventListener("click", () => { d.idx++; save(); renderStep(); });
      return;
    }

    const opts = optionsFor(it, today + (step.t === "retry" ? "r" : ""));
    const p = prog[it.id];
    const status = step.t === "retry" ? "Practice (doesn't affect progress)" : !p ? "New" : `Correct on ${p.count}/${MASTER_AT} days`;
    body.innerHTML = `
      <div class="meta"><span class="chip chip-${it.cat}">${esc(it.label || catName(it.cat))}</span><span class="muted">${status}</span></div>
      <p class="question">${esc(it.prompt)}</p>
      ${it.big ? `<p class="big jp">${esc(it.big)}</p>` : ""}
      ${it.sub ? `<p class="muted sub">${esc(it.sub)}</p>` : ""}
      <div class="options ${it.bigOptions ? "grid2" : ""}">${opts.map((o, i) => `<button class="option jp ${it.bigOptions ? "big-opt" : ""}" data-i="${i}">${esc(o)}</button>`).join("")}</div>
      <p class="explain hidden"></p>
      <button class="primary next hidden">${d.idx + 1 === d.steps.length ? "Finish" : "Next"}</button>`;
    shownAt = Date.now();

    const buttons = body.querySelectorAll(".option");
    buttons.forEach((b) => b.addEventListener("click", () => {
      const chosen = opts[+b.dataset.i];
      const right = chosen === it.a;
      DB.add("attempts", {
        item: it.id, cat: it.cat, day: today, ts: Date.now(), correct: right, chosen, answer: it.a,
        question: describe(it), retry: step.t === "retry", ms: Date.now() - shownAt
      });
      if (step.t === "q") {
        if (right) d.score++;
        recordAnswer(it.id, right, today);
      }
      if (!right) {
        if (!d.missed.includes(it.id)) d.missed.push(it.id);
        // Ask it again a few questions later (once) so it sticks.
        if (step.t === "q") d.steps.splice(Math.min(d.idx + 4, d.steps.length), 0, { t: "retry", id: it.id });
      }
      buttons.forEach((x) => { x.disabled = true; if (opts[+x.dataset.i] === it.a) x.classList.add("correct"); });
      if (!right) b.classList.add("wrong");
      if (navigator.vibrate) navigator.vibrate(right ? 30 : [60, 40, 60]);
      const q = prog[it.id];
      const note = step.t === "retry" ? (right ? "Nice, you've got it now." : "We'll keep practicing this one.")
        : isMastered(it.id) ? "🏆 Mastered! This one is retired."
        : right ? (q.last === today ? `Counted: ${q.count}/${MASTER_AT} days.` : "Correct, but it only counts on a day that isn't right after the last one.")
        : "You'll see it again in a few questions, and on a later day.";
      const ex = body.querySelector(".explain");
      ex.innerHTML = `${right ? "✔" : `✘ Answer: <b class="jp">${esc(it.a)}</b>.`} ${esc(it.explain || "")} <span class="muted">${note}</span>`;
      ex.classList.remove("hidden");
      d.answered = true;
      save();
      const next = body.querySelector(".next");
      next.textContent = d.idx + 1 === d.steps.length ? "Finish" : "Next";
      next.classList.remove("hidden");
      next.focus();
    }));
    body.querySelector(".next").addEventListener("click", () => { d.answered = false; d.idx++; save(); renderStep(); });
  }

  function showFinish() {
    const d = state.daily;
    $("#quiz-count").textContent = "Finished";
    $("#quiz-bar").style.width = "100%";
    $("#quiz-body").innerHTML = `<div class="done">
      <p class="big-emoji">🎉</p>
      <h2>Done for today!</h2>
      <p>You scored <b>${d.score} / ${d.steps.filter((s) => s.t === "q").length}</b>. Streak: <b>${state.streak}</b>.</p>
      <button class="primary wide" id="finish-close">Close</button></div>`;
    $("#finish-close").addEventListener("click", closeQuiz);
  }

  function completeToday() {
    const d = state.daily;
    const today = dayKey(), y = dayKey(addDays(new Date(), -1));
    state.streak = state.lastCompleted === y ? state.streak + 1 : 1;
    state.lastCompleted = today;
    state.history[today] = { score: d.score, total: d.steps.filter((s) => s.t === "q").length };
    save();
    scheduleReminders(); // cancels today's remaining nags
    maybeAutoGenerate();
  }

  function isDueNow() {
    const [h, m] = state.remindTime.split(":").map(Number);
    const due = new Date(); due.setHours(h, m, 0, 0);
    return new Date() >= due && state.lastCompleted !== dayKey();
  }

  // ---------- Progress tab: mastery + insights from the database ----------
  async function itemStats() {
    const rows = await DB.all("attempts");
    const by = new Map();
    for (const r of rows) {
      if (r.retry) continue;
      const s = by.get(r.item) || { item: r.item, cat: r.cat, question: r.question, answer: r.answer, tries: 0, wrong: 0, ms: 0, lastWrong: null, picks: {} };
      s.tries++; s.ms += r.ms || 0;
      if (!r.correct) { s.wrong++; s.lastWrong = r.day; s.picks[r.chosen] = (s.picks[r.chosen] || 0) + 1; }
      by.set(r.item, s);
    }
    return { rows, stats: [...by.values()] };
  }

  async function renderProgress() {
    $("#stats").innerHTML = window.JP.CATEGORIES.map(({ key, name }) => {
      const list = [...itemMap.values()].filter((i) => i.cat === key);
      const mastered = list.filter((i) => isMastered(i.id)).length;
      const learning = list.filter((i) => prog[i.id] && !isMastered(i.id)).length;
      const total = list.length;
      const pm = total ? (mastered / total) * 100 : 0, pl = total ? (learning / total) * 100 : 0;
      return `<div class="stat"><div class="stat-head"><b>${esc(name)}</b><span class="muted">${mastered} mastered · ${learning} learning · ${total - mastered - learning} new</span></div>
        <div class="bar"><div class="m" style="width:${pm}%"></div><div class="l" style="width:${pl}%"></div></div></div>`;
    }).join("");

    const { rows, stats } = await itemStats();
    const firstTries = rows.filter((r) => !r.retry);
    // Accuracy by topic
    const acc = window.JP.CATEGORIES.map(({ key, name }) => {
      const r = firstTries.filter((x) => x.cat === key);
      if (!r.length) return "";
      const pct = Math.round((r.filter((x) => x.correct).length / r.length) * 100);
      return `<li><span>${esc(name)}</span><span class="muted">${r.length} answers</span><b>${pct}%</b></li>`;
    }).join("");
    $("#accuracy").innerHTML = acc || `<li class="muted">Answer some questions to see your accuracy.</li>`;

    // Struggling: missed at least once and not mastered, worst first.
    const score = (s) => (s.wrong + 0.5) / (s.tries + 1);
    const struggle = stats.filter((s) => s.wrong > 0 && !isMastered(s.item) && itemMap.has(s.item))
      .sort((a, b) => score(b) - score(a) || b.wrong - a.wrong).slice(0, 25);
    $("#struggle").innerHTML = struggle.length ? struggle.map((s) => {
      const mix = Object.entries(s.picks).sort((a, b) => b[1] - a[1])[0];
      return `<li><div><span class="jp">${esc(s.question)}</span><small>Answer: <b class="jp">${esc(s.answer)}</b>${mix ? ` · you often pick <span class="jp">${esc(mix[0])}</span>` : ""}</small></div>
        <b class="bad">${s.wrong}✘ / ${s.tries}</b></li>`;
    }).join("") : `<li class="muted">Nothing yet. Questions you miss will show up here.</li>`;

    // Known: mastered, or answered at least twice without a mistake.
    const known = stats.filter((s) => itemMap.has(s.item) && (isMastered(s.item) || (s.tries >= 2 && s.wrong === 0)));
    $("#known-count").textContent = `${known.length}`;
    $("#known").innerHTML = known.length ? known.slice(-40).reverse().map((s) =>
      `<li><span class="jp">${esc(s.question)}</span><b class="jp good">${esc(s.answer)}</b></li>`).join("")
      : `<li class="muted">Nothing yet. Get a question right on a few days to see it here.</li>`;

    const days = Object.keys(state.history).sort().slice(-14);
    $("#history").innerHTML = days.length
      ? days.reverse().map((d) => `<li><span>${d}</span><b>${state.history[d].score}/${state.history[d].total}</b></li>`).join("")
      : `<li class="muted">No quizzes finished yet.</li>`;
    $("#db-count").textContent = `${rows.length} answers saved on this device.`;
  }

  $("#export-csv").addEventListener("click", async () => {
    const rows = await DB.all("attempts");
    const cols = ["day", "ts", "cat", "item", "question", "answer", "chosen", "correct", "retry", "ms"];
    const q = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const csv = "﻿" + [cols.join(","), ...rows.map((r) => cols.map((c) => q(c === "ts" ? new Date(r.ts).toISOString() : r[c])).join(","))].join("\n");
    const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(new Blob([csv], { type: "text/csv" })), download: "japanese-quiz-results.csv" });
    a.click(); URL.revokeObjectURL(a.href);
  });
  $("#reset-progress").addEventListener("click", async () => {
    if (!confirm("Erase all progress, saved answers, streak and history? (Claude questions are kept.)")) return;
    prog = {}; state.history = {}; state.streak = 0; state.lastCompleted = null; state.daily = null;
    await DB.clear("attempts");
    save(); renderProgress(); renderToday();
  });

  // ---------- Claude: generate new questions ----------
  const GEN_SCHEMA = {
    type: "object",
    properties: {
      questions: {
        type: "array",
        items: {
          type: "object",
          properties: {
            kind: { type: "string", enum: ["vocab", "particle"] },
            question: { type: "string" },
            japanese: { type: "string" },
            english_hint: { type: "string" },
            answer: { type: "string" },
            wrong_answers: { type: "array", items: { type: "string" } },
            explanation: { type: "string" }
          },
          required: ["kind", "question", "japanese", "english_hint", "answer", "wrong_answers", "explanation"],
          additionalProperties: false
        }
      }
    },
    required: ["questions"],
    additionalProperties: false
  };
  const GEN_SYSTEM = `You write multiple-choice quiz questions for a first-year university student of Japanese (Genki I / JLPT N5 level).

Rules:
- "vocab" questions are in romaji and English only (no kana, no kanji). Ask either for the English meaning of a romaji word, or for the romaji word for an English meaning. Test first-year vocabulary (nouns, verbs, い/な-adjectives, adverbs, counters, set expressions).
- Spell romaji the way the student's hiragana chart does: si, ti, tu, hu, zi, di, du for し ち つ ふ じ ぢ づ, but sha shu sho, cha chu cho, ja ju jo for combinations. Write long vowels as they are spelled in kana (ou, ei, oo, uu), double the consonant for small っ (gakkou), and write ん before a vowel or y as n'. Examples: susi, tukue, hurui, sensei, gakkou, kin'youbi, ohayou gozaimasu.
- "particle" questions are written in hiragana (katakana only for loanwords, no kanji).
- "particle" questions show one short sentence in "japanese" with exactly one blank written as ＿, and the English meaning in "english_hint". Use は が を に で へ と も の か ね よ から まで.
- Every question has exactly one correct answer and exactly 3 wrong answers. Each wrong answer must be clearly wrong in context: never offer a particle that would also make a natural sentence (for example, don't offer へ when に is correct for a destination, or は when が is also natural).
- "question" is the instruction shown to the student in English, such as "What does this mean?" or "Which particle fills the blank?".
- "japanese" holds the word or sentence to display, or "" if the question text already contains everything.
- "english_hint" is "" for vocab questions.
- "explanation" is one short sentence a beginner can understand.`;

  async function generateWithClaude(n = 20) {
    const apiKey = localStorage.getItem(K.key);
    if (!apiKey) throw new Error("Add your Claude API key first.");
    if (!window.Anthropic) throw new Error("Claude SDK failed to load.");
    const client = new window.Anthropic({ apiKey, dangerouslyAllowBrowser: true });

    const builtInWords = window.JP.items.filter((i) => i.id.startsWith("voc:") && i.id.endsWith(":en")).map((i) => i.big);
    const already = aiItems.map(describe).slice(-200);
    // Tell Claude what the student keeps getting wrong so it can practice those in new ways.
    const { stats } = await itemStats();
    const weak = stats.filter((s) => s.wrong > 0 && !isMastered(s.item)).sort((a, b) => b.wrong / b.tries - a.wrong / a.tries)
      .slice(0, 15).map((s) => `${s.question} → ${s.answer}`);
    const nVocab = Math.ceil(n / 2), nParticle = n - nVocab;
    const user = `Write ${nVocab} new "vocab" questions and ${nParticle} new "particle" questions.

Words already covered by the built-in deck, in romaji (mostly test different words):
${builtInWords.join("、")}

The student keeps getting these wrong. Include a few questions that practice the same words or particles in a new way:
${weak.length ? weak.join("\n") : "(nothing yet)"}

Questions you already wrote (do not repeat them):
${already.length ? already.join("\n") : "(none yet)"}`;

    const req = {
      model: state.model,
      max_tokens: 16000,
      system: GEN_SYSTEM,
      messages: [{ role: "user", content: user }],
      output_config: { effort: "low", format: { type: "json_schema", schema: GEN_SCHEMA } }
    };
    // Opus/Sonnet: if a request is ever declined, the API retries it on a fallback model automatically.
    let res;
    if (state.model.startsWith("claude-haiku")) res = await client.messages.create(req);
    else {
      try {
        res = await client.beta.messages.create({ ...req, betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" });
      } catch (err) {
        if (err && err.status === 400) res = await client.messages.create(req); // fallback option not accepted: send a plain request
        else throw err;
      }
    }

    if (res.stop_reason === "refusal") throw new Error("Claude declined this request. Try again later.");
    if (res.stop_reason === "max_tokens") throw new Error("The response was cut off. Try generating fewer questions.");
    const text = res.content.find((b) => b.type === "text")?.text;
    const data = JSON.parse(text);

    const seen = new Set(aiItems.map((i) => i.id));
    let added = 0;
    for (const q of data.questions || []) {
      const a = String(q.answer || "").trim();
      const w = [...new Set((q.wrong_answers || []).map((x) => String(x).trim()))].filter((x) => x && x !== a);
      if (!q.question || !a || w.length < 3) continue;
      if (q.kind === "particle" && !String(q.japanese).includes("＿")) continue;
      const id = "ai:" + hash(`${q.question}|${q.japanese}|${a}`);
      if (seen.has(id)) continue;
      seen.add(id);
      aiItems.push({
        id, kind: q.kind, label: q.kind === "particle" ? "Particles · Claude" : "Vocabulary · Claude",
        prompt: q.question, big: q.japanese || "", sub: q.english_hint || "", a, w: w.slice(0, 3), explain: q.explanation || ""
      });
      added++;
    }
    save(); rebuildItems();
    return added;
  }

  const unseenAiCount = () => aiItems.filter((i) => !prog[i.id]).length;

  async function runGenerate(manual) {
    const btn = $("#gen-btn");
    btn.disabled = true;
    setGenStatus("Asking Claude for new questions…");
    state.lastGenAttempt = Date.now(); save();
    try {
      const added = await generateWithClaude(20);
      setGenStatus(`Added ${added} new questions from Claude (${new Date().toLocaleString()}).`);
    } catch (err) {
      const msg = err && err.status === 401 ? "Your API key was rejected. Check it and try again."
        : err && err.status === 429 ? "Rate limited. Try again in a minute."
        : (err && err.message) || String(err);
      setGenStatus("Couldn't generate questions: " + msg);
      if (manual) console.error(err);
    } finally {
      btn.disabled = false;
      renderClaude();
    }
  }
  function setGenStatus(s) { state.genStatus = s; save(); $("#gen-status").textContent = s; }

  function maybeAutoGenerate() {
    if (!state.autoGenerate || !localStorage.getItem(K.key) || !navigator.onLine) return;
    if (unseenAiCount() >= 10) return;
    if (Date.now() - (state.lastGenAttempt || 0) < 6 * 3600 * 1000) return;
    runGenerate(false);
  }

  function renderClaude() {
    const hasKey = !!localStorage.getItem(K.key);
    $("#api-key").value = "";
    $("#api-key").placeholder = hasKey ? "Key saved. Paste a new one to replace it." : "sk-ant-…";
    $("#ai-count").textContent = `${aiItems.length} Claude questions (${unseenAiCount()} not yet seen)`;
    $("#gen-status").textContent = state.genStatus || "";
    $("#gen-btn").disabled = !hasKey;
  }
  $("#save-key").addEventListener("click", () => {
    const v = $("#api-key").value.trim();
    if (!v) return;
    localStorage.setItem(K.key, v);
    renderClaude(); setGenStatus("Key saved.");
  });
  $("#forget-key").addEventListener("click", () => { localStorage.removeItem(K.key); renderClaude(); setGenStatus("Key removed."); });
  $("#gen-btn").addEventListener("click", () => runGenerate(true));
  $("#clear-ai").addEventListener("click", () => {
    if (!confirm("Delete all questions Claude wrote (and their progress)?")) return;
    aiItems.forEach((i) => delete prog[i.id]);
    aiItems = []; save(); rebuildItems(); renderClaude(); renderToday();
  });

  // ---------- reminders ----------
  const TITLE = "🧠 今日のクイズ: your daily Japanese quiz";
  const NAG_TITLE = "⏰ You still haven't done today's quiz!";

  function reminderTimes(date) {
    const [h, m] = state.remindTime.split(":").map(Number);
    const base = new Date(date); base.setHours(h, m, 0, 0);
    const times = [base];
    if (state.nag) for (let k = 1; k <= state.nagCount; k++) times.push(new Date(base.getTime() + k * state.nagInterval * 60000));
    return times;
  }

  async function scheduleNative() {
    const pending = await LocalNotifications.getPending();
    if (pending.notifications.length) await LocalNotifications.cancel({ notifications: pending.notifications.map((n) => ({ id: n.id })) });
    if (!state.enabled) return;
    const now = new Date();
    const list = [];
    // Rolling 7-day window, refreshed whenever the app opens or a quiz is finished. (iOS allows 64 pending.)
    for (let d = 0; d < 7 && list.length < 60; d++) {
      if (d === 0 && state.lastCompleted === dayKey()) continue;
      reminderTimes(addDays(now, d)).forEach((at, k) => {
        if (at <= now || list.length >= 60) return;
        list.push({
          id: d * 100 + k + 1,
          title: k === 0 ? TITLE : NAG_TITLE,
          body: k === 0 ? `Keep your ${state.streak}-day streak alive. がんばって！` : "These reminders stop as soon as you finish.",
          schedule: { at, allowWhileIdle: true },
          channelId: "quiz",
          extra: { quiz: true }
        });
      });
    }
    if (list.length) await LocalNotifications.schedule({ notifications: list });
  }

  let webTimer = null;
  async function scheduleWeb() {
    clearTimeout(webTimer);
    if (!state.enabled || !("Notification" in window) || Notification.permission !== "granted") return;
    const reg = await navigator.serviceWorker?.ready;
    if (reg && "periodicSync" in reg) {
      try { await reg.periodicSync.register("daily-quiz", { minInterval: 60 * 60 * 1000 }); } catch { /* not allowed */ }
    }
    const now = new Date();
    const next = reminderTimes(now).find((t) => t > now && state.lastCompleted !== dayKey());
    if (next) webTimer = setTimeout(async () => { await notifyNow(NAG_TITLE); scheduleWeb(); }, next - now);
    if (isDueNow()) reg?.active?.postMessage("check-reminder");
  }

  async function notifyNow(title = TITLE, body = "Tap to take today's quiz.") {
    if (isNative) {
      await LocalNotifications.schedule({ notifications: [{ id: 9999, title, body, channelId: "quiz", schedule: { at: new Date(Date.now() + 1000) } }] });
      return;
    }
    const reg = await navigator.serviceWorker?.ready;
    const opts = { body, tag: "daily-quiz", renotify: true, requireInteraction: true, icon: "icon-192.png", data: { url: "./?quiz=1" } };
    if (reg) reg.showNotification(title, opts); else new Notification(title, opts);
  }

  async function scheduleReminders() {
    try { if (isNative) await scheduleNative(); else await scheduleWeb(); } catch (err) { console.error("scheduling failed", err); }
    updatePermStatus();
  }

  async function requestPermission() {
    if (isNative) {
      const r = await LocalNotifications.requestPermissions();
      if (Cap.getPlatform() === "android") {
        await LocalNotifications.createChannel({ id: "quiz", name: "Daily quiz", description: "Daily quiz reminders", importance: 5, visibility: 1, vibration: true });
        try {
          const ex = await LocalNotifications.checkExactNotificationSetting?.();
          if (ex && ex.exact_alarm !== "granted") await LocalNotifications.changeExactNotificationSetting();
        } catch { /* older plugin/OS */ }
      }
      return r.display === "granted";
    }
    if (!("Notification" in window)) return false;
    return (await Notification.requestPermission()) === "granted";
  }

  async function updatePermStatus() {
    let perm = "unsupported";
    if (isNative) perm = (await LocalNotifications.checkPermissions()).display;
    else if ("Notification" in window) perm = Notification.permission;
    const btn = $("#enable-btn");
    if (perm === "granted" && state.enabled) {
      btn.textContent = "Notifications on (tap to turn off)";
      $("#perm-status").textContent = `Daily at ${state.remindTime}` + (state.nag ? `, then every ${state.nagInterval} min (up to ${state.nagCount}×) until done.` : ".");
    } else {
      btn.textContent = "Enable notifications";
      $("#perm-status").textContent = perm === "denied" ? "Notifications are blocked. Turn them on in your phone's settings for this app." :
        perm === "unsupported" ? "This browser doesn't support notifications. Install the app (see below)." : "";
    }
  }

  // ---------- settings ----------
  const settingEls = {
    remindTime: "#remind-time", perDay: "#per-day", factsPerDay: "#facts-per-day",
    nag: "#nag", nagInterval: "#nag-interval", nagCount: "#nag-count", model: "#model", autoGenerate: "#auto-gen"
  };
  for (const [k, sel] of Object.entries(settingEls)) {
    const el = $(sel);
    if (el.type === "checkbox") el.checked = state[k]; else el.value = state[k];
    el.addEventListener("change", () => {
      state[k] = el.type === "checkbox" ? el.checked : (el.type === "number" || k === "nagInterval" || k === "factsPerDay") ? Number(el.value) : el.value;
      if ((k === "perDay" || k === "factsPerDay") && state.daily && state.daily.idx === 0 && !state.daily.answered) state.daily = null;
      save(); scheduleReminders(); renderToday();
    });
  }
  $("#enable-btn").addEventListener("click", async () => {
    if (state.enabled) { state.enabled = false; save(); await scheduleReminders(); return; }
    const ok = await requestPermission();
    state.enabled = ok; save();
    if (!ok) { $("#perm-status").textContent = "Permission was not granted."; return; }
    await scheduleReminders();
  });
  $("#test-btn").addEventListener("click", async () => {
    if (!(await requestPermission())) return alert("Allow notifications first.");
    notifyNow("🔔 Test reminder", "This is what your daily quiz reminder looks like.");
  });

  $("#platform-note").textContent = isNative
    ? "Native app: reminders are scheduled on your phone and arrive even when the app is closed."
    : "Web app: for reminders while the app is closed, install it to your home screen (Android works best) or build the native app.";

  // ---------- install prompt ----------
  let deferredInstall = null;
  window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); deferredInstall = e; $("#install-btn").classList.remove("hidden"); });
  $("#install-btn").addEventListener("click", async () => { if (!deferredInstall) return; deferredInstall.prompt(); deferredInstall = null; $("#install-btn").classList.add("hidden"); });
  if (isNative || matchMedia("(display-mode: standalone)").matches) $("#install-card").classList.add("hidden");

  // ---------- automatic updates ----------
  // Each deploy writes a new version.json. When it changes, reload to pick up the new files
  // (the service worker always fetches fresh files when online). Never reload in the middle of a quiz.
  async function checkForUpdate() {
    try {
      const res = await fetch("version.json", { cache: "no-store" });
      if (!res.ok) return;
      const { version } = await res.json();
      $("#app-version").textContent = `Version ${version}`;
      if (!state.appVersion) { state.appVersion = version; save(); return; }
      if (version !== state.appVersion) {
        if (!modal.classList.contains("hidden")) return; // wait until the quiz is closed
        state.appVersion = version; save();
        const reg = await navigator.serviceWorker?.getRegistration();
        if (reg) await reg.update().catch(() => {});
        location.reload();
      }
    } catch { /* offline */ }
  }

  // ---------- boot ----------
  if (!isNative && "serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(console.error);
  if (isNative) LocalNotifications.addListener("localNotificationActionPerformed", () => { showView("quiz"); openQuiz(); });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) return;
    checkForUpdate();
    if (state.daily && state.daily.date !== dayKey() && !modal.classList.contains("hidden")) closeQuiz(); // new day
    renderToday(); scheduleReminders();
  });

  rebuildItems();
  save();
  renderToday();
  renderClaude();
  scheduleReminders();
  maybeAutoGenerate();
  checkForUpdate();
  // The quiz pops up by itself until today's is done.
  if (state.lastCompleted !== dayKey()) openQuiz();
})();
