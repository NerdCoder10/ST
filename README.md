# Daily Japanese Quiz (毎日クイズ)

A daily multiple-choice quiz for first-year Japanese. It works as a website, installs on your phone as an app, and keeps sending reminders until you've done the day's quiz.

**Live:** https://nerdcoder10.github.io/ST/

## The daily quiz

- **Pops up on its own** when you open the app, until today's quiz is done. You can close it and your place is saved.
- **25 questions a day**, about 60% vocabulary, so the whole word list gets taught. The rest are hiragana, numbers, particles, Claude questions and at most 2–3 fun facts.
- **New words are taught first.** Before a word is tested for the first time, a "New word" card shows it with its meaning.
- **Missed questions are asked again** a few questions later in the same quiz. Those retries are practice and don't count toward progress.

## Your results database

Every answer (question, your pick, right or wrong, time taken) is saved in a database on your device (IndexedDB). The **Progress** tab uses it to show:

- **Accuracy by topic**
- **You're struggling with:** questions you miss, worst first, and which wrong answer you usually pick. These are prioritized in later quizzes and sent to Claude so it writes extra practice on them.
- **You know these:** questions you've mastered or never missed.
- **Export results (CSV)** to open in a spreadsheet.

The data stays on your device. It isn't synced between phones, and clearing the browser's or app's data erases it.

## Automatic updates

Run `npm run deploy` to publish. It stamps a new `www/version.json` and pushes to GitHub Pages. Installed apps check that file when they're opened and reload to the new version, but never in the middle of a quiz. The native app (below) loads the live website, so it updates the same way without rebuilding.

| Question | After answering | Progress |
|---|---|---|
| ![Quiz](docs/screenshot-quiz.png) | ![Answer](docs/screenshot-answer.png) | ![Progress](docs/screenshot-progress.png) |

## What's in the quiz

| Topic | What's covered |
|---|---|
| **Hiragana** | Every character on your chart: the 46 basic ones, ゛/゜ (が…ぽ), and combinations (きゃ…ぴょ). Each question shows one character and asks for its romaji; wrong answers are romaji of look-alike characters (ぬ/め, ね/れ/わ, は/ほ, ば/ぱ…). |
| **Numbers** | 1–30, 100–2,500 in hundreds, and 3,000–10,000 in thousands. Wrong answers include the usual mistakes (さんひゃく instead of さんびゃく, はちせん instead of はっせん). |
| **Vocabulary** | 161 first-year words (people, family, school, places, food, time, days of the week, verbs, adjectives, greetings, question words) in **romaji ↔ English**, both directions. Romaji is spelled like your hiragana chart (si, ti, tu, hu, zi; sha, cha, ja): *susi*, *gakkou*, *kin'youbi*. |
| **Particles** | 30 fill-in-the-blank sentences (は が を に で へ と も の か ね よ から まで) with a short explanation. |
| **From Claude** | New vocabulary and particle questions that Claude writes for you, so you don't run out (see below). |
| **Fun facts** | Things a first-year student should know, like the school year starting in April. **At most 2–3 a day** (you choose 0–3). |

### How questions come back

A question is **mastered** only after you answer it correctly on **3 days that aren't back-to-back**.

- Got it wrong? It comes back on a later day.
- Got it right? It doesn't come back the next day, because a correct answer on the day right after wouldn't count. It comes back the day after that.
- Each day starts with questions that are due for review (the ones you missed most recently first). It always saves some room for new questions, so you keep learning new material.
- The two directions of a word ("What does *neko* mean?" and "How do you say *cat*?") are never asked on the same day, so one can't give away the other.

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

The app loads the live site (`server.url` in `capacitor.config.json`), so it always runs the latest deployed version and needs an internet connection to start. To bundle the files inside the app instead, remove the `server` block.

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

**Live site:** https://nerdcoder10.github.io/ST/ is served by GitHub Pages from the `gh-pages` branch. To publish changes:

```bash
npm run deploy
```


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
  app.js              daily picker, quiz pop-up, mastery tracking, results database, Claude generation, reminders, auto-update
  version.json        written by npm run deploy; installed apps update when it changes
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

To test the live site instead: `BASE=https://nerdcoder10.github.io/ST/www/ node tests/full.test.js`. This checks the content, simulates 30 days of quizzes against the mastery rule, and tests the pop-up, learn cards, retries, the results database, auto-update, offline mode, installability, reminders, and Claude generation with a mocked API.

To add or change built-in content, edit the lists in `www/japanese.js`.
