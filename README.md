# گام · Gaam

A calm, bilingual (فارسی / English) daily planner that installs on your phone as an app and works offline.

**Main features:** Top 3 (Ivy Lee method), routines (daily / chosen weekdays / weekly / monthly, Jalali-aware), habits (yes/no and countable with +1), a focus timer linked to tasks, an evening planning ritual, honest stats, light/dark/black modes with 7 color themes, and points that reward real work.

## Install on your phone
The app has to be served over HTTPS (GitHub Pages works and is free):
1. Push this folder to a GitHub repository → Settings → Pages → Deploy from branch `main`, folder `/ (root)`.
2. Open the Pages URL on your phone.
   - **Android (Chrome):** menu ⋮ → *Install app*.
   - **iPhone (Safari):** Share → *Add to Home Screen*.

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
A web app can only show notifications while it is open or was used recently (no push server).
For guaranteed alarms use **Settings → Reminders → Export .ics** and open the file: your phone's calendar will ring.

## Data
- Local storage: IndexedDB (one row per task, indexed by day). Tested with 5 years (~12k tasks): cold start <150 ms.
- Backup: Settings → Data → Download backup (JSON). Restore shows a preview and lets you **merge** or **replace**.

## Developing
Plain ES modules, no build step. Serve the folder (`python3 -m http.server`) and open it.
When you publish changes, bump `VERSION` in `sw.js` so phones pick up the new version.

Fonts: Vazirmatn (SIL OFL, see `fonts/OFL.txt`). Sync library: Firebase JS SDK (Apache-2.0), vendored in `vendor/`.
