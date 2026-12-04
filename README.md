# Daily Quiz

A small quiz website that you can install on your phone as an app. Every day it gives you a new short quiz, sends you a reminder at the time you choose, and keeps sending reminders until you finish it.

| Quiz | Reminder settings |
|---|---|
| ![Quiz](docs/screenshot-quiz.png) | ![Settings](docs/screenshot-settings.png) |

## What it does

- **A new quiz every day.** It picks questions from your question bank. The quiz stays the same all day and changes the next day.
- **Reminders that keep coming.** You get a reminder at your chosen time. If "keep nagging" is on, more reminders follow every 15, 30, 60 or 120 minutes until you finish. Finishing the quiz cancels the rest of that day's reminders.
- **Streak counter** 🔥 that resets if you miss a day.
- **Your own questions.** You can add, delete, import and export questions (JSON) in the *Questions* tab. The starter questions are in `www/questions.js`.
- Works offline, and has a dark mode.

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
  app.js              quiz logic, streaks, and reminder scheduling (native + web)
  questions.js        starter question bank
  sw.js               service worker: offline use, background reminder, push, notification taps
  manifest.webmanifest, icon*.png/svg   install info and app icons
capacitor.config.json native app settings (app id, name)
package.json          Capacitor packages and scripts
```

To change the app's id or name before publishing, edit `capacitor.config.json` (for example, change `appId` to `com.yourname.dailyquiz`).
