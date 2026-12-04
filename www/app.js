/* Daily Quiz — works as a website, an installable PWA, and a native app (via Capacitor). */
(() => {
  "use strict";

  // ---------- platform ----------
  const Cap = window.Capacitor;
  const isNative = !!(Cap && Cap.isNativePlatform && Cap.isNativePlatform());
  const LocalNotifications = isNative ? Cap.Plugins.LocalNotifications : null;

  // ---------- storage ----------
  const LS_STATE = "dq-state";
  const LS_QUESTIONS = "dq-questions";
  const defaults = {
    remindTime: "09:00",
    perDay: 5,
    nag: true,
    nagInterval: 30,
    nagCount: 6,
    lastCompleted: null,
    streak: 0,
    history: {},
    progress: null,
    enabled: false
  };
  const load = (k, fallback) => {
    try { const v = JSON.parse(localStorage.getItem(k)); return v ?? fallback; } catch { return fallback; }
  };
  let state = { ...defaults, ...load(LS_STATE, {}) };
  let questions = load(LS_QUESTIONS, null) || structuredClone(window.DEFAULT_QUESTIONS);

  function save() {
    localStorage.setItem(LS_STATE, JSON.stringify(state));
    localStorage.setItem(LS_QUESTIONS, JSON.stringify(questions));
    mirrorToIDB(); // service worker can't read localStorage
  }
  function mirrorToIDB() {
    if (!("indexedDB" in window)) return;
    const req = indexedDB.open("daily-quiz", 1);
    req.onupgradeneeded = () => req.result.createObjectStore("kv");
    req.onsuccess = () => {
      const tx = req.result.transaction("kv", "readwrite");
      tx.objectStore("kv").put({ remindTime: state.remindTime, lastCompleted: state.lastCompleted }, "state");
    };
  }

  // ---------- dates & seeded randomness ----------
  const pad = (n) => String(n).padStart(2, "0");
  const dayKey = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
  function seededRandom(seedStr) {
    let h = 2166136261;
    for (const c of seedStr) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); }
    return () => { h += 0x6D2B79F5; let t = h; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  function shuffle(arr, rnd) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }

  // Same quiz all day, different each day.
  function todaysQuiz() {
    const key = dayKey();
    const rnd = seededRandom(key);
    const n = Math.min(state.perDay, questions.length);
    return shuffle(questions.map((_, i) => i), rnd).slice(0, n).map((i) => {
      const q = questions[i];
      return { q: q.q, a: q.a, options: shuffle([q.a, ...q.w], rnd) };
    });
  }

  // ---------- UI: tabs ----------
  const $ = (s) => document.querySelector(s);
  function showView(name) {
    document.querySelectorAll(".tab").forEach((t) => t.classList.toggle("active", t.dataset.view === name));
    document.querySelectorAll(".view").forEach((v) => v.classList.toggle("active", v.id === "view-" + name));
  }
  document.querySelectorAll(".tab").forEach((t) => t.addEventListener("click", () => showView(t.dataset.view)));

  // ---------- UI: quiz ----------
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  function renderStreak() {
    // Streak breaks if yesterday was missed.
    const y = dayKey(addDays(new Date(), -1));
    if (state.lastCompleted && state.lastCompleted !== dayKey() && state.lastCompleted !== y) state.streak = 0;
    $("#streak").textContent = `🔥 ${state.streak}`;
  }

  function renderQuiz() {
    const card = $("#quiz-card");
    const today = dayKey();
    const quiz = todaysQuiz();
    renderStreak();
    renderBanner();

    if (!quiz.length) {
      card.innerHTML = `<p>No questions yet. Add some in the <b>Questions</b> tab.</p>`;
      return;
    }

    if (state.lastCompleted === today) {
      const h = state.history[today] || { score: 0, total: quiz.length };
      card.innerHTML = `<div class="done">
        <p class="big">✅</p>
        <h2>Done for today!</h2>
        <p>You scored <b>${h.score} / ${h.total}</b>. Streak: <b>${state.streak}</b> day${state.streak === 1 ? "" : "s"}.</p>
        <p class="muted">Next quiz unlocks tomorrow.</p>
      </div>`;
      return;
    }

    if (!state.progress || state.progress.date !== today) state.progress = { date: today, idx: 0, score: 0 };
    const p = state.progress;
    const item = quiz[p.idx];
    card.innerHTML = `
      <div class="progress"><div style="width:${(p.idx / quiz.length) * 100}%"></div></div>
      <p class="muted">Question ${p.idx + 1} of ${quiz.length}</p>
      <p class="question">${esc(item.q)}</p>
      <div class="options">${item.options.map((o, i) => `<button class="option" data-i="${i}">${esc(o)}</button>`).join("")}</div>
      <button class="primary next hidden">${p.idx + 1 === quiz.length ? "Finish" : "Next"}</button>`;

    const buttons = card.querySelectorAll(".option");
    buttons.forEach((b) => b.addEventListener("click", () => {
      const chosen = item.options[+b.dataset.i];
      const right = chosen === item.a;
      if (right) p.score++;
      buttons.forEach((x) => {
        x.disabled = true;
        if (item.options[+x.dataset.i] === item.a) x.classList.add("correct");
      });
      if (!right) b.classList.add("wrong");
      if (navigator.vibrate) navigator.vibrate(right ? 30 : [60, 40, 60]);
      save();
      card.querySelector(".next").classList.remove("hidden");
    }));

    card.querySelector(".next").addEventListener("click", () => {
      p.idx++;
      if (p.idx >= quiz.length) completeToday(p.score, quiz.length);
      save();
      renderQuiz();
    });
  }

  function completeToday(score, total) {
    const today = dayKey();
    const y = dayKey(addDays(new Date(), -1));
    state.streak = state.lastCompleted === y ? state.streak + 1 : 1;
    state.lastCompleted = today;
    state.history[today] = { score, total };
    state.progress = null;
    save();
    scheduleReminders(); // drops today's remaining nags
  }

  function isDueNow() {
    const [h, m] = state.remindTime.split(":").map(Number);
    const due = new Date(); due.setHours(h, m, 0, 0);
    return new Date() >= due && state.lastCompleted !== dayKey();
  }
  function renderBanner() {
    const b = $("#banner");
    if (isDueNow()) { b.textContent = "⏰ Today's quiz is due — finish it to stop the reminders."; b.classList.remove("hidden"); }
    else b.classList.add("hidden");
  }

  // ---------- UI: question bank ----------
  function renderQuestions() {
    $("#q-count").textContent = `(${questions.length})`;
    $("#q-list").innerHTML = questions.map((q, i) =>
      `<li><div>${esc(q.q)}<small>✔ ${esc(q.a)} · ✘ ${q.w.map(esc).join(", ")}</small></div>
       <button data-del="${i}" aria-label="Delete">✕</button></li>`).join("");
  }
  $("#q-list").addEventListener("click", (e) => {
    const i = e.target.dataset.del;
    if (i === undefined) return;
    questions.splice(+i, 1);
    state.progress = null; save(); renderQuestions(); renderQuiz();
  });
  $("#add-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    const w = String(f.get("w")).split(",").map((s) => s.trim()).filter(Boolean);
    if (!w.length) return alert("Add at least one wrong answer.");
    questions.push({ q: String(f.get("q")).trim(), a: String(f.get("a")).trim(), w });
    e.target.reset(); save(); renderQuestions();
  });
  $("#export-btn").addEventListener("click", () => {
    const blob = new Blob([JSON.stringify(questions, null, 2)], { type: "application/json" });
    const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: "quiz-questions.json" });
    a.click(); URL.revokeObjectURL(a.href);
  });
  $("#import-file").addEventListener("change", async (e) => {
    const file = e.target.files[0]; if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      const ok = Array.isArray(data) && data.every((q) => q && typeof q.q === "string" && typeof q.a === "string" && Array.isArray(q.w) && q.w.length);
      if (!ok) throw new Error("bad format");
      questions = data; state.progress = null; save(); renderQuestions(); renderQuiz();
      alert(`Imported ${data.length} questions.`);
    } catch { alert('Invalid file. Expected a JSON array of {"q","a","w":[...]} objects.'); }
    e.target.value = "";
  });
  $("#reset-btn").addEventListener("click", () => {
    if (!confirm("Replace your questions with the defaults?")) return;
    questions = structuredClone(window.DEFAULT_QUESTIONS); state.progress = null; save(); renderQuestions(); renderQuiz();
  });

  // ---------- reminders ----------
  const TITLE = "🧠 Your daily quiz is waiting";
  const NAG_TITLE = "⏰ You still haven't done today's quiz!";

  // Times for a given day: the main reminder plus follow-up nags.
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
    // Roll a 7-day window; it's refreshed every time the app opens or a quiz is finished.
    // (iOS allows at most 64 pending notifications, so cap there.)
    for (let d = 0; d < 7 && list.length < 60; d++) {
      const day = addDays(now, d);
      if (d === 0 && state.lastCompleted === dayKey()) continue;
      reminderTimes(day).forEach((at, k) => {
        if (at <= now || list.length >= 60) return;
        list.push({
          id: d * 100 + k + 1,
          title: k === 0 ? TITLE : NAG_TITLE,
          body: k === 0 ? `Keep your ${state.streak}-day streak alive. Tap to start.` : "These reminders stop as soon as you finish.",
          schedule: { at, allowWhileIdle: true },
          channelId: "quiz",
          extra: { quiz: true }
        });
      });
    }
    if (list.length) await LocalNotifications.schedule({ notifications: list });
    return list.length;
  }

  let webTimer = null;
  async function scheduleWeb() {
    clearTimeout(webTimer);
    if (!state.enabled || !("Notification" in window) || Notification.permission !== "granted") return;
    const reg = await navigator.serviceWorker?.ready;

    // Background: Periodic Background Sync (Chrome/Android installed PWA only). Browser decides exact timing.
    if (reg && "periodicSync" in reg) {
      try { await reg.periodicSync.register("daily-quiz", { minInterval: 60 * 60 * 1000 }); } catch { /* not allowed */ }
    }
    // Foreground: while the app is open, fire at the next due time.
    const now = new Date();
    const next = reminderTimes(now).find((t) => t > now && state.lastCompleted !== dayKey());
    if (next) webTimer = setTimeout(async () => { await notifyNow(NAG_TITLE); scheduleWeb(); }, next - now);
    // If already overdue when opened, nudge right away.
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
    try {
      if (isNative) await scheduleNative(); else await scheduleWeb();
    } catch (err) { console.error("scheduling failed", err); }
    updatePermStatus();
  }

  async function requestPermission() {
    if (isNative) {
      const r = await LocalNotifications.requestPermissions();
      if (Cap.getPlatform() === "android") {
        await LocalNotifications.createChannel({ id: "quiz", name: "Daily quiz", description: "Daily quiz reminders", importance: 5, visibility: 1, vibration: true });
        // Android 12+: exact alarms make reminders fire on time instead of being batched.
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
      btn.textContent = "Notifications on — tap to turn off";
      $("#perm-status").textContent = `Daily at ${state.remindTime}` + (state.nag ? `, then every ${state.nagInterval} min (up to ${state.nagCount}×) until done.` : ".");
    } else {
      btn.textContent = "Enable notifications";
      $("#perm-status").textContent = perm === "denied" ? "Notifications are blocked. Enable them in your phone's settings for this app." :
        perm === "unsupported" ? "This browser doesn't support notifications. Install the app (see below)." : "";
    }
  }

  // ---------- settings ----------
  const settingEls = { remindTime: "#remind-time", perDay: "#per-day", nag: "#nag", nagInterval: "#nag-interval", nagCount: "#nag-count" };
  for (const [k, sel] of Object.entries(settingEls)) {
    const el = $(sel);
    if (el.type === "checkbox") el.checked = state[k]; else el.value = state[k];
    el.addEventListener("change", () => {
      state[k] = el.type === "checkbox" ? el.checked : el.type === "time" ? el.value : Number(el.value);
      if (k === "perDay") state.progress = null;
      save(); scheduleReminders(); renderQuiz();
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
    ? "Native app: reminders are scheduled on your phone and fire even when the app is closed."
    : "Web app: for reminders while the app is closed, install it to your home screen (Android works best) or build the native app.";

  // ---------- install prompt (Android/desktop Chrome) ----------
  let deferredInstall = null;
  window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); deferredInstall = e; $("#install-btn").classList.remove("hidden"); });
  $("#install-btn").addEventListener("click", async () => { if (!deferredInstall) return; deferredInstall.prompt(); deferredInstall = null; $("#install-btn").classList.add("hidden"); });
  if (isNative || matchMedia("(display-mode: standalone)").matches) $("#install-card").classList.add("hidden");

  // ---------- boot ----------
  if (!isNative && "serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(console.error);
  if (isNative) {
    LocalNotifications.addListener("localNotificationActionPerformed", () => { showView("quiz"); renderQuiz(); });
  }
  if (new URLSearchParams(location.search).has("quiz")) showView("quiz");

  // Re-render and re-schedule whenever the app comes back to the foreground (also handles day rollover).
  document.addEventListener("visibilitychange", () => { if (!document.hidden) { renderQuiz(); scheduleReminders(); } });

  save();
  renderQuiz();
  renderQuestions();
  scheduleReminders();
})();
