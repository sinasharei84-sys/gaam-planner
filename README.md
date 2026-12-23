# گام · Gaam

A calm, bilingual (فارسی / English) daily planner that installs on your phone as an app and works offline.

**Main features:** three importance levels (Normal +10, Important +20, Critical +40 — at most 3 critical a day; the day's ring shows the share of *that day's* points, and 80% counts as a successful day), routines (daily / chosen weekdays / weekly / monthly, Jalali-aware), habits (yes/no and countable with +1), a focus timer linked to tasks, an evening planning ritual, honest stats, light/dark/black modes with 7 color themes, and points that reward real work.

**Quick gestures:** swipe a task left to delete it, right to move it to the next day (both can be undone). In the editor, the trash icon at the top deletes; on a keyboard, focus a task and press Delete. Unfinished tasks from earlier days are collected in one card with *Move all to today*. Search (🔍) finds any task across all your years. In the calendar, tap a day to see its tasks, tap it again to open it; the small *Today* pill jumps back.

## Install on your phone
The app has to be served over HTTPS (GitHub Pages works and is free):
1. Push this folder to a GitHub repository → Settings → Pages → Deploy from branch `main`, folder `/ (root)`.
2. Open the Pages URL on your phone.
   - **Android (Chrome):** menu ⋮ → *Install app*.
   - **iPhone (Safari):** Share → *Add to Home Screen*.

## Android app with a home-screen widget
`android/` wraps the same web app in a small native shell (no extra libraries) and adds:
- a **4×2 widget**: the day's score ring, tasks and points, the next task, habit dots and a short nudge; **+** opens quick add;
- **real reminders** through the system alarm clock — they ring even when the app is closed, and survive a reboot;
- saving backups and `.ics` files through Android's file picker.

GitHub Actions (`.github/workflows/android.yml`) builds it on every push and publishes
`releases/download/android/gaam.apk`. The release is signed with `android/gaam-release.p12`; its password lives only in the
repository secret `ANDROID_KEY_PASSWORD` (without it the workflow builds an unsigned test APK and publishes nothing).
Install: open the link on the phone → allow *Install unknown apps* for the browser → open `gaam.apk`. New builds install over the old one and keep your data.
The APK keeps its own data: move it with **Settings → Data → Download backup** in the browser version, then **Restore** in the app (or use Sync).

## Sync between devices (optional, free)
Settings → Sync → follow the 6 steps (Firebase Spark plan). Each record is its own Firestore document
(`users/{uid}/{collection}/{id}`), merged **field by field**, so editing on two devices never erases anything.
Firestore rules:
```
rules_version = '2';
service cloud.firestore {
  match /databases/{db}/documents {
    match /users/{uid}/{col}/{id} {
      allow read, write: if request.auth != null && request.auth.uid == uid;
    }
  }
}
```

## Reminders, honestly
In the Android app reminders are real system alarms. In the browser version a web app can only show notifications while it is open or was used recently (no push server).
For guaranteed alarms use **Settings → Reminders → Export .ics** and open the file: your phone's calendar will ring.

## Data
- Local storage: IndexedDB (one row per task, indexed by day). Tested with 5 years (~12k tasks): cold start <150 ms.
- Backup: Settings → Data → Download backup (JSON). Restore shows a preview and lets you **merge** or **replace**.

## Developing
Plain ES modules, no build step. Serve the folder (`python3 -m http.server`) and open it.
When you publish changes, bump `VERSION` in `sw.js` so phones pick up the new version.

Fonts: Vazirmatn (SIL OFL, see `fonts/OFL.txt`). Sync library: Firebase JS SDK (Apache-2.0), vendored in `vendor/`.
