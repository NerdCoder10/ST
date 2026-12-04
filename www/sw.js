// Service worker: offline caching + background daily reminder (where the browser allows it).
const CACHE = "daily-quiz-v2";
const ASSETS = ["./", "index.html", "styles.css", "app.js", "japanese.js", "vendor/anthropic-sdk.js", "manifest.webmanifest", "icon.svg", "icon-192.png", "icon-512.png"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== self.location.origin) return;
  e.respondWith(
    fetch(e.request)
      .then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(e.request, copy));
        return res;
      })
      .catch(() => caches.match(e.request).then((r) => r || caches.match("index.html")))
  );
});

// ---- tiny IndexedDB key/value store shared with the page (localStorage isn't available here) ----
function idb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open("daily-quiz", 1);
    req.onupgradeneeded = () => req.result.createObjectStore("kv");
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
async function kvGet(key) {
  const db = await idb();
  return new Promise((resolve) => {
    const r = db.transaction("kv").objectStore("kv").get(key);
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => resolve(undefined);
  });
}

function todayKey(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

async function maybeRemind() {
  const state = (await kvGet("state")) || {};
  const time = state.remindTime || "09:00";
  const [h, m] = time.split(":").map(Number);
  const now = new Date();
  const due = new Date(now); due.setHours(h, m, 0, 0);
  if (now < due) return;
  if (state.lastCompleted === todayKey()) return;
  await self.registration.showNotification("🧠 今日のクイズ: your daily Japanese quiz", {
    body: "Keep your streak alive — it only takes a minute.",
    tag: "daily-quiz",
    renotify: true,
    requireInteraction: true,
    icon: "icon-192.png",
    badge: "icon-192.png",
    data: { url: "./?quiz=1" }
  });
}

// Chrome on Android (installed PWA) — fires roughly on the interval we register, at the browser's discretion.
self.addEventListener("periodicsync", (e) => {
  if (e.tag === "daily-quiz") e.waitUntil(maybeRemind());
});

// Server push support, if you later hook up a push server (see README).
self.addEventListener("push", (e) => {
  let data = {};
  try { data = e.data ? e.data.json() : {}; } catch { /* plain text push */ }
  e.waitUntil(
    self.registration.showNotification(data.title || "🧠 今日のクイズ: your daily Japanese quiz", {
      body: data.body || "Tap to take today's quiz.",
      tag: "daily-quiz",
      renotify: true,
      requireInteraction: true,
      icon: "icon-192.png",
      data: { url: "./?quiz=1" }
    })
  );
});

self.addEventListener("message", (e) => {
  if (e.data === "check-reminder") e.waitUntil(maybeRemind());
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = (e.notification.data && e.notification.data.url) || "./";
  e.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      for (const c of list) {
        if ("focus" in c) { c.navigate(url).catch(() => {}); return c.focus(); }
      }
      return self.clients.openWindow(url);
    })
  );
});
