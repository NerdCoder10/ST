# Daily Japanese Quiz (毎日クイズ)

A daily multiple-choice quiz for first-year Japanese. It works as a website, installs on your phone as an app, and keeps sending reminders until you've done the day's quiz.

| Question | After answering | Progress |
|---|---|---|
| ![Quiz](docs/screenshot-quiz.png) | ![Answer](docs/screenshot-answer.png) | ![Progress](docs/screenshot-progress.png) |

## What's in the quiz

| Topic | What's covered |
|---|---|
| **Hiragana** | Every character on your chart: the 46 basic ones, ゛/゜ (が…ぽ), and combinations (きゃ…ぴょ). Questions go both ways (read the kana, or pick the kana), and wrong answers are look-alikes (ぬ/め, ね/れ/わ, は/ほ, ば/ぱ…). Romanization follows the chart (si, ti, tu, hu, zi, di, du). |
| **Numbers** | 1–30, 100–2,500 in hundreds, and 3,000–10,000 in thousands. Wrong answers include the usual mistakes (さんひゃく instead of さんびゃく, はちせん instead of はっせん). |
| **Vocabulary** | 161 first-year words (people, family, school, places, food, time, days of the week, verbs, adjectives, greetings, question words), both directions. |
| **Particles** | 30 fill-in-the-blank sentences (は が を に で へ と も の か ね よ から まで) with a short explanation. |
| **From Claude** | New vocabulary and particle questions that Claude writes for you, so you don't run out (see below). |
| **Fun facts** | Things a first-year student should know, like the school year starting in April. **At most 2–3 a day** (you choose 0–3). |

### How questions come back

A question is **mastered** only after you answer it correctly on **3 days that aren't back-to-back**.

- Got it wrong? It comes back on a later day.
- Got it right? It doesn't come back the next day, because a correct answer on the day right after wouldn't count. It comes back the day after that.
- Each day starts with questions that are due for review (the ones you missed most recently first). It always saves some room for new questions, so you keep learning new material.
- "Read あ" and "Which is あ?" are never asked on the same day, so one can't give away the other.

The **Progress** tab shows mastered, learning and new counts for each topic.

## Claude questions

In **Settings → Claude questions**, paste a Claude API key. You can get one at platform.claude.com under Settings → API keys. The key is stored only on your phone.

- **Generate 20 questions now** asks Claude for 10 vocabulary and 10 particle questions. It sends Claude the words you've already been tested on, so you get new ones.
- With **Automatically get more** turned on, the app asks for more when fewer than 10 unseen Claude questions are left. It asks at most once every 6 hours.
- The default model is **Claude Opus 5.5**. You can switch to Sonnet 5.5 or Haiku 5.5 to make it cheaper. With Opus or Sonnet, if Claude ever declines a request, the API automatically retries it on a fallback model.
- Each batch costs a few cents on Opus and much less on Haiku. Claude questions show up under their own "From Claude" label.

Anyone holding your phone with the app unlocked could read the key from the app's storage. It's fine for a personal app, but don't publish a build with your key inside it.

The quiz works fully without a key; you just won't get the extra Claude questions.

## Three ways to put it on your phone

How well reminders work when the app is **closed** depends on how you install it:

| Option | Reminders when the app is closed | Effort |
|---|---|---|
| **1. Native app (Capacitor)** ✅ recommended | Yes, reliable, at the exact time, on Android and iPhone | Needs Android Studio or Xcode |
| 2. Installed web app (PWA), Android Chrome | Sometimes. Chrome decides when, about once a day | Host the site, then "Install app" |
| 3. Installed web app (PWA), iPhone | Only while the app is open, unless you add a push server | Host the site, then "Add to Home Screen" |

Browsers can't schedule a notification for a set time on their own. That's why option 1 is the one that really *forces* daily reminders onto your phone.

### Option 1: Build the native app (recommended)

This wraps the same website in a real Android or iOS app. It uses Capacitor's **Local Notifications**, so the phone schedules the reminders itself. They arrive even if the app is closed or the phone has restarted, and you don't need a server.

Requirements: **Node.js 24+**, plus **Android Studio** (for Android) or **Xcode on a Mac** (for iPhone).

```bash
npm install
```

**Android:**

```bash
npm run android
```

Before you build, open `android/app/src/main/AndroidManifest.xml` and add these lines inside `<manifest>` so reminders fire on time:

```xml
<uses-permission android:name="android.permission.POST_NOTIFICATIONS" />
<uses-permission android:name="android.permission.SCHEDULE_EXACT_ALARM" />
<uses-permission android:name="android.permission.RECEIVE_BOOT_COMPLETED" />
```

Plug in your phone (with USB debugging on) and press ▶ Run in Android Studio. Or use *Build → Build APK* and copy the APK to your phone.

**iPhone:**

```bash
npm run ios
```

In Xcode, pick your Apple ID under *Signing & Capabilities*, plug in your iPhone and press ▶ Run.

**In the app:** open **Reminders**, then tap **Enable notifications** and allow them. On Android 12 and later, also allow **Alarms & reminders** when the app asks. Use **Send a test notification** to check that they work.

After you edit anything in `www/`, run `npx cap sync` and build again.

**Tips so Android doesn't silence it:** Settings → Apps → Daily Quiz → Battery → **Unrestricted**. Leave the "Daily quiz" notification channel on high priority.

### Option 2/3: Use it as a website or PWA

**Hosting on GitHub Pages (free):** on GitHub, open the repository's **Settings → Pages**. Under **Build and deployment**, set **Source** to *Deploy from a branch*, choose this branch and the **/ (root)** folder, then press **Save**. After a minute or two the app is live at `https://nerdcoder10.github.io/ST/`. Every push to that branch updates it.


Put the `www/` folder on any HTTPS host, for example GitHub Pages, Netlify or Cloudflare Pages. To try it on your computer:

```bash
npm start
```

Then open <http://localhost:8080>.

- **Android (Chrome):** menu ⋮ → **Install app**, then turn on notifications in the Reminders tab.
- **iPhone (Safari, iOS 16.4+):** Share → **Add to Home Screen**. Open it from the home screen, then turn on notifications.

Reminders that reliably arrive while a PWA is closed (mainly on iPhone) need a push server that sends a Web Push message each day. The service worker (`www/sw.js`) already handles `push` events, so you only need to add the server.

## Files

```
www/                  the website (also what goes inside the native app)
  index.html          page layout
  styles.css          styles (light and dark)
  app.js              daily picker, mastery tracking, Claude generation, reminders
  japanese.js         hiragana, numbers, vocabulary, particles and fun facts
  vendor/anthropic-sdk.js   Claude SDK bundled for the browser (rebuild: npm run build:sdk)
  sw.js               service worker: offline use, background reminder, push, notification taps
  manifest.webmanifest, icon*.png/svg   install info and app icons
capacitor.config.json native app settings (app id, name)
package.json          Capacitor packages and scripts
```

To change the app's id or name before publishing, edit `capacitor.config.json` (for example, change `appId` to `com.yourname.dailyquiz`).

## Tests

```bash
npm test
```

This checks the content, simulates 30 days of quizzes against the mastery rule, and tests offline mode, installability, reminders, and Claude generation with a mocked API.

To add or change built-in content, edit the lists in `www/japanese.js`.
