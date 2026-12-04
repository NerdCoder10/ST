const { chromium } = require('playwright');
// Run: npm test (serves the repo on :8080 and drives the app in headless Chromium).
const BASE = process.env.BASE || 'http://localhost:8080/www/';
let fails = 0;
const ok = (cond, msg) => { console.log((cond ? 'PASS ' : 'FAIL ') + msg); if (!cond) fails++; };

(async () => {
  const b = await chromium.launch();

  // ---------- 1. content checks ----------
  {
    const p = await b.newPage();
    await p.goto(BASE);
    const r = await p.evaluate(() => {
      const items = window.JP.items, bad = [];
      for (const it of items) {
        const w = [...new Set(it.w)].filter((x) => x && x !== it.a);
        if (w.length < 3) bad.push(it.id);
      }
      const counts = {};
      items.forEach((i) => counts[i.cat] = (counts[i.cat] || 0) + 1);
      const kana = items.filter((i) => i.id.endsWith(':read') && i.cat === 'hiragana').length;
      const nums = items.filter((i) => i.id.endsWith(':say')).map((i) => i.id.split(':')[1] * 1);
      const R = window.JP._reading;
      const spot = { 300: R(300), 600: R(600), 800: R(800), 3000: R(3000), 8000: R(8000), 10000: R(10000), 1400: R(1400), 2700: undefined, 17: R(17), 24: R(24) };
      const kanaRe = /[\u3040-\u30ff]/;
      const vocabKana = items.filter((i) => i.cat === 'vocab' && (kanaRe.test(i.big || '') || kanaRe.test(i.a) || i.w.some((x) => kanaRe.test(x)))).length;
      const kanaOk = items.filter((i) => i.cat === 'hiragana').every((i) => [...i.big].length <= 2 && kanaRe.test(i.big) && /^[a-z]+$/.test(i.a) && i.w.every((x) => /^[a-z]+$/.test(x)));
      const romaji = ['すし', 'がっこう', 'きんようび', 'コーヒー', 'ちち', 'ふるい', 'じしょ', 'こんにちは'].map(window.JP.toRomaji).join(' ');
      return { bad, counts, kana, nums, spot, ids: items.length, uniq: new Set(items.map((i) => i.id)).size, vocabKana, kanaOk, romaji };
    });
    ok(r.bad.length === 0, `every question has at least 3 different wrong answers (${r.ids} questions)`);
    ok(r.ids === r.uniq, 'all question ids unique');
    ok(r.kana === 104 && r.counts.hiragana === 104, `all 104 hiragana from the chart, one question each (found ${r.counts.hiragana})`);
    ok(r.kanaOk, 'hiragana questions show only the character and ask for its romaji');
    ok(r.vocabKana === 0, 'vocabulary questions are romaji ↔ English only (no kana)');
    ok(r.romaji === "susi gakkou kin'youbi koohii titi hurui zisho konnitiwa", `romaji follows the chart's spelling (${r.romaji})`);
    const want = [...Array(30).keys()].map((i) => i + 1).concat([...Array(25).keys()].map((i) => (i + 1) * 100), [3000, 4000, 5000, 6000, 7000, 8000, 9000, 10000]);
    ok(JSON.stringify(r.nums) === JSON.stringify(want), 'numbers are exactly 1–30, 100–2500 by 100, 3000–10000 by 1000');
    const s = r.spot;
    ok(s[300] === 'さんびゃく' && s[600] === 'ろっぴゃく' && s[800] === 'はっぴゃく' && s[3000] === 'さんぜん' && s[8000] === 'はっせん' && s[10000] === 'いちまん' && s[1400] === 'せんよんひゃく' && s[17] === 'じゅうなな' && s[24] === 'にじゅうよん', 'number readings incl. sound changes');
    console.log('     counts', JSON.stringify(r.counts));
    await p.close();
  }

  // ---------- 2. 30-day simulation: pop-up quiz, mastery rule, database ----------
  // Plays one day's quiz in the pop-up. Returns the first-attempt log.
  async function playDay(p, correctFn) {
    const log = [];
    let learnBeforeQ = true, retries = 0, retryOk = true;
    const learned = new Set();
    for (let guard = 0; guard < 200; guard++) {
      if (await p.locator('#quiz-modal').evaluate((el) => el.classList.contains('hidden'))) break;
      if (await p.locator('#finish-close').count()) { await p.click('#finish-close'); break; }
      const st = await p.evaluate(() => { const d = JSON.parse(localStorage.getItem('jq-state')).daily; return { step: d.steps[d.idx], date: d.date }; });
      if (st.step.t === 'learn') { learned.add(st.step.id); await p.click('.next'); continue; }
      const ans = await p.evaluate((id) => { const ai = JSON.parse(localStorage.getItem('jq-ai-items')) || []; return (window.JP.items.find((x) => x.id === id) || ai.find((x) => x.id === id)).a; }, st.step.id);
      const texts = (await p.locator('.option').allInnerTexts()).map((t) => t.trim());
      let k = texts.indexOf(ans);
      if (k < 0 || texts.length !== 4 || new Set(texts).size !== 4) throw new Error(`options broken for ${st.step.id}: ${texts}`);
      const isRetry = st.step.t === 'retry';
      const progBefore = isRetry ? await p.evaluate((id) => JSON.stringify(JSON.parse(localStorage.getItem('jq-progress'))[id]), st.step.id) : null;
      const correct = isRetry ? true : correctFn(st.step.id);
      if (!correct) k = (k + 1) % 4;
      await p.locator('.option').nth(k).click();
      await p.click('.next');
      if (isRetry) {
        retries++;
        const after = await p.evaluate((id) => JSON.stringify(JSON.parse(localStorage.getItem('jq-progress'))[id]), st.step.id);
        if (after !== progBefore) retryOk = false;
      } else log.push({ day: st.date, id: st.step.id, correct, learned: learned.has(st.step.id) });
    }
    return { log, retries, retryOk };
  }

  {
    let storage;
    const log = [];
    const days = [];
    for (let i = 0; i < 30; i++) days.push(new Date(2027, 0, 1 + i));
    const skip = new Set([9, 10, 20]);
    let twinsOk = true, factsOk = true, sizeOk = true, masteredReturned = false, consecutiveRepeat = false;
    let popupOk = true, retryOk = true, retriesSeen = 0, learnOk = true, vocabShare = 0, dayCount = 0, dbOk = true, answersTotal = 0;
    let rng = 42; const rand = () => (rng = (rng * 1103515245 + 12345) % 2147483648) / 2147483648;
    for (let i = 0; i < days.length; i++) {
      if (skip.has(i)) continue;
      const ctx = await b.newContext({ storageState: storage });
      // IndexedDB isn't part of storageState, so keep one context-independent copy via a restore script
      const p = await ctx.newPage();
      await p.clock.install({ time: new Date(days[i].getTime() + 10 * 3600e3) });
      const errs = []; p.on('pageerror', (e) => errs.push(e.message));
      await p.goto(BASE);
      if (global.__dbDump) await p.evaluate(async (rows) => {
        const db = await new Promise((res) => { const r = indexedDB.open('daily-quiz', 2); r.onupgradeneeded = () => { const d = r.result; if (!d.objectStoreNames.contains('kv')) d.createObjectStore('kv'); if (!d.objectStoreNames.contains('attempts')) { const s = d.createObjectStore('attempts', { keyPath: 'n', autoIncrement: true }); s.createIndex('item', 'item'); s.createIndex('day', 'day'); } }; r.onsuccess = () => res(r.result); });
        await new Promise((res) => { const t = db.transaction('attempts', 'readwrite'); rows.forEach((r) => t.objectStore('attempts').put(r)); t.oncomplete = res; });
      }, global.__dbDump);
      if (await p.locator('#quiz-modal').evaluate((el) => el.classList.contains('hidden'))) popupOk = false;
      const before = await p.evaluate(() => JSON.parse(localStorage.getItem('jq-progress')));
      const daily = await p.evaluate(() => JSON.parse(localStorage.getItem('jq-state')).daily);
      const ids = daily.ids;
      dayCount++;
      if (ids.length !== 25) sizeOk = false;
      vocabShare += ids.filter((x) => x.startsWith('voc:')).length / ids.length;
      if (ids.filter((x) => x.startsWith('fact:')).length > 2) factsOk = false;
      const bases = ids.map((id) => /^(kana|num|voc):/.test(id) ? id.replace(/:[^:]+$/, '') : id);
      if (new Set(bases).size !== bases.length) twinsOk = false;
      const y = new Date(days[i]); y.setDate(y.getDate() - 1);
      const ys = `${y.getFullYear()}-${String(y.getMonth() + 1).padStart(2, '0')}-${String(y.getDate()).padStart(2, '0')}`;
      for (const id of ids) {
        if ((before[id]?.count || 0) >= 3) masteredReturned = true;
        if (before[id]?.last === ys) consecutiveRepeat = true;
      }
      const res = await playDay(p, () => rand() < 0.8);
      res.log.forEach((e) => {
        log.push(e);
        // every new vocab word gets a learn card first
        if (e.id.startsWith('voc:') && !before[e.id] && !e.learned) learnOk = false;
      });
      retriesSeen += res.retries; if (!res.retryOk) retryOk = false;
      const done = await p.textContent('#today-card h2');
      if (!/Done/.test(done)) ok(false, `day ${daily.date} completes`);
      const rows = await p.evaluate(() => new Promise((res) => { const r = indexedDB.open('daily-quiz', 2); r.onsuccess = () => { const q = r.result.transaction('attempts').objectStore('attempts').getAll(); q.onsuccess = () => res(q.result); }; }));
      answersTotal += res.log.length + res.retries;
      if (rows.length !== answersTotal) dbOk = false;
      global.__dbDump = rows;
      if (errs.length) ok(false, `day ${daily.date} page errors: ${errs}`);
      storage = await ctx.storageState();
      if (i === days.length - 1) {
        // insights page reads the database
        await p.click('[data-view=progress]');
        await p.waitForTimeout(300);
        const struggle = await p.locator('#struggle li').count();
        const known = await p.textContent('#known-count');
        const acc = await p.locator('#accuracy li').count();
        ok(struggle > 0 && !(await p.textContent('#struggle')).includes('Nothing yet'), `"struggling with" list filled from the database (${struggle} items)`);
        ok(Number(known) > 0, `"you know these" list filled (${known} items)`);
        ok(acc >= 4, 'accuracy by topic shown');
        await p.evaluate(() => scrollTo(0, 0));
        await p.screenshot({ path: '/tmp/insights.png', fullPage: true });
        const [dl] = await Promise.all([p.waitForEvent('download'), p.click('#export-csv')]);
        const csv = require('fs').readFileSync(await dl.path(), 'utf8');
        ok(csv.split('\n').length === answersTotal + 1, `CSV export has every saved answer (${answersTotal})`);
      }
      await ctx.close();
    }
    const prog = JSON.parse(storage.origins[0].localStorage.find((x) => x.name === 'jq-progress').value);
    const dn = (s) => new Date(s + 'T12:00').getTime() / 86400000;
    let mismatch = 0, checked = 0;
    const byId = {};
    log.forEach((e) => (byId[e.id] ||= []).push(e));
    for (const [id, entries] of Object.entries(byId)) {
      let count = 0, last = null;
      for (const e of entries) if (e.correct && count < 3 && (last === null || dn(e.day) - dn(last) >= 2)) { count++; last = e.day; }
      checked++;
      if ((prog[id]?.count || 0) !== count) mismatch++;
    }
    const mastered = Object.values(prog).filter((x) => x.count >= 3).length;
    const vocabSeen = Object.keys(prog).filter((x) => x.startsWith('voc:')).length;
    ok(popupOk, 'quiz pops up by itself when the app opens');
    ok(sizeOk, '25 questions every day');
    ok(vocabShare / dayCount >= 0.4, `quiz is weighted toward vocabulary (${Math.round(vocabShare / dayCount * 100)}% vocab on average)`);
    ok(learnOk, 'every new word is shown on a "learn" card before it is tested');
    ok(retriesSeen > 0 && retryOk, `missed questions are asked again in the same quiz without affecting progress (${retriesSeen} retries)`);
    ok(factsOk, 'never more than 2 fun facts a day (setting = 2)');
    ok(twinsOk, 'both directions of the same item never on the same day');
    ok(!masteredReturned, 'mastered questions never come back');
    ok(!consecutiveRepeat, 'a question counted yesterday is not asked today');
    ok(mismatch === 0, `progress matches the "3 correct, non-consecutive days" rule for all ${checked} questions seen`);
    ok(mastered > 0, `${mastered} questions reached mastered within 27 study days; ${vocabSeen} of 322 vocab questions taught`);
    ok(dbOk, `every answer is saved in the database (${answersTotal} answers)`);
    const streak = JSON.parse(storage.origins[0].localStorage.find((x) => x.name === 'jq-state').value).streak;
    ok(streak === 9, `streak resets after skipped days (streak ${streak}, expected 9)`);
  }

  // ---------- 3. offline + installability ----------
  {
    const ctx = await b.newContext();
    const p = await ctx.newPage();
    await p.goto(BASE);
    await p.evaluate(() => navigator.serviceWorker.ready);
    await p.reload(); await p.evaluate(() => navigator.serviceWorker.ready);
    const cdp = await ctx.newCDPSession(p);
    const inst = await cdp.send('Page.getInstallabilityErrors');
    ok(inst.installabilityErrors.length === 0, 'Chrome says the app is installable' + (inst.installabilityErrors.length ? ': ' + JSON.stringify(inst.installabilityErrors) : ''));
    const man = await cdp.send('Page.getAppManifest');
    ok(man.errors.length === 0, 'manifest has no errors');
    await ctx.setOffline(true);
    await p.reload();
    const q = await p.locator('#quiz-body .question, #quiz-body .learn').count();
    ok(q === 1, 'app loads and shows the quiz pop-up while offline');
    await ctx.close();
  }

  // ---------- 4. reminders (web) ----------
  {
    const ctx = await b.newContext();
    await ctx.addInitScript(() => {
      // headless Chrome misreports permission; pretend the user tapped Allow
      Object.defineProperty(Notification, 'permission', { get: () => 'granted' });
      Notification.requestPermission = async () => 'granted';
      window.__shown = [];
      const orig = ServiceWorkerRegistration.prototype.showNotification;
      ServiceWorkerRegistration.prototype.showNotification = function (t, o) { window.__shown.push(t); return orig.call(this, t, o).catch(() => {}); };
    });
    const p = await ctx.newPage();
    await p.clock.install({ time: new Date('2027-03-01T08:00:00') });
    await p.goto(BASE);
    await p.click('#quiz-close');
    await p.click('[data-view=settings]');
    await p.click('#enable-btn');
    await p.waitForTimeout(300);
    ok((await p.textContent('#perm-status')).includes('Daily at 09:00'), 'enabling notifications shows the schedule');
    await p.click('#test-btn'); await p.waitForTimeout(300);
    ok((await p.evaluate(() => window.__shown)).some((t) => t.includes('Test')), 'test notification is sent');
    await p.clock.runFor(61 * 60 * 1000); // 09:01 -> first reminder/nag due while open
    await p.waitForTimeout(300);
    ok((await p.evaluate(() => window.__shown.length)) >= 2, 'reminder fires at the chosen time while the app is open');
    await ctx.close();
  }

  // ---------- 5. Claude generation (mocked API) ----------
  {
    const scenarios = [
      ['success', 200, { content: [{ type: 'text', text: JSON.stringify({ questions: [
        { kind: 'vocab', question: 'What does this mean?', japanese: 'でんしゃ', english_hint: '', answer: 'train', wrong_answers: ['bus', 'taxi', 'airplane'], explanation: 'でんしゃ = train.' },
        { kind: 'particle', question: 'Which particle fills the blank?', japanese: 'でんしゃ＿きます。', english_hint: 'I come by train.', answer: 'で', wrong_answers: ['を', 'が', 'の'], explanation: '' },
        { kind: 'particle', question: 'no blank', japanese: 'でんしゃ', english_hint: '', answer: 'で', wrong_answers: ['を', 'が', 'の'], explanation: '' }] }) }], stop_reason: 'end_turn' }, /Added 2/],
      ['bad key', 401, { type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } }, /API key was rejected/],
      ['refusal', 200, { content: [], stop_reason: 'refusal' }, /declined/],
      ['fallback param rejected', 'fallback400', null, /Added 2/]
    ];
    for (const [name, status, body, expect] of scenarios) {
      const ctx = await b.newContext();
      let calls = 0;
      await ctx.route('https://api.anthropic.com/**', async (route) => {
        calls++;
        const req = JSON.parse(route.request().postData());
        let st = status, bd = body;
        if (status === 'fallback400') {
          if (req.fallbacks) { st = 400; bd = { type: 'error', error: { type: 'invalid_request_error', message: 'fallbacks: not supported' } }; }
          else { st = 200; bd = scenarios[0][2]; }
        }
        const full = st === 200 ? { id: 'msg_x', type: 'message', role: 'assistant', model: req.model, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 }, ...bd } : bd;
        await route.fulfill({ status: st, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(full) });
      });
      const p = await ctx.newPage();
      await p.goto(BASE);
      await p.click('#quiz-close');
      await p.click('[data-view=settings]');
      await p.fill('#api-key', 'sk-ant-test'); await p.click('#save-key');
      await p.click('#gen-btn');
      await p.waitForFunction(() => /Added|Couldn/.test(document.querySelector('#gen-status').textContent), null, { timeout: 30000 });
      const st = await p.textContent('#gen-status');
      ok(expect.test(st), `Claude ${name}: "${st.slice(0, 70)}"`);
      if (name === 'success') {
        // the new questions get used in a later quiz
        const n = await p.evaluate(() => JSON.parse(localStorage.getItem('jq-ai-items')).length);
        ok(n === 2, 'invalid Claude questions are filtered out, valid ones saved');
        
      }
      await ctx.close();
    }
  }

  // ---------- 7. automatic update ----------
  {
    const ctx = await b.newContext();
    let version = 'v1';
    await ctx.route('**/www/version.json', (route) => route.fulfill({ contentType: 'application/json', body: JSON.stringify({ version }) }));
    const p = await ctx.newPage();
    await p.goto(BASE);
    await p.waitForFunction(() => JSON.parse(localStorage.getItem('jq-state')).appVersion === 'v1');
    version = 'v2';
    // mid-quiz: must not reload
    await p.evaluate(() => { window.__marker = 1; document.dispatchEvent(new Event('visibilitychange')); });
    await p.waitForTimeout(500);
    ok(await p.evaluate(() => window.__marker === 1), 'does not reload in the middle of a quiz');
    await p.click('#quiz-close');
    const nav = p.waitForNavigation({ timeout: 5000 }).then(() => true).catch(() => false);
    await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    ok(await nav, 'reloads itself to the new version when one is published');
    ok(await p.evaluate(() => JSON.parse(localStorage.getItem('jq-state')).appVersion) === 'v2', 'remembers the new version');
    await ctx.close();
  }

  // ---------- 6. screenshots (light + dark) ----------
  for (const scheme of ['light', 'dark']) {
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, colorScheme: scheme });
    const p = await ctx.newPage();
    await p.clock.install({ time: new Date('2027-03-01T08:00:00') });
    await p.goto(BASE);
    await p.screenshot({ path: `/tmp/${scheme}-quiz.png` });
    if (scheme === 'light') { await p.click('.next'); await p.screenshot({ path: '/tmp/light-quiz2.png' }); }
    if (scheme === 'light') { for (let g = 0; g < 60; g++) { const t = await p.textContent('#quiz-body'); if (/Hiragana/.test(t) && await p.locator('.option').count()) break; if (await p.locator('.option').count()) await p.locator('.option').first().click(); await p.click('.next'); } await p.screenshot({ path: '/tmp/light-kana.png' }); }
    await ctx.close();
  }

  await b.close();
  console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
