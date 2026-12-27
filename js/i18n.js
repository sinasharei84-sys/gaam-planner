// Bilingual strings (fa / en). Every visible label AND every aria-label goes through t().
import { calParts, parseKey } from './dates.js';

const en = {
  appName: 'Gaam',
  tagline: 'One step at a time, every day.',
  // nav
  navToday: 'Today', navCalendar: 'Calendar', navHabits: 'Habits', navFocus: 'Focus', navStats: 'Stats',
  mainNav: 'Main navigation',
  settings: 'Settings', close: 'Close', back: 'Back', save: 'Save', cancel: 'Cancel', delete: 'Delete', done: 'Done',
  edit: 'Edit', add: 'Add', next: 'Next', finish: 'Finish', skip: 'Skip', undo: 'Undo', ok: 'OK', yes: 'Yes', no: 'No',
  more: 'More', confirm: 'Confirm', apply: 'Apply',
  // greetings
  gMorning: 'Good morning', gAfternoon: 'Good afternoon', gEvening: 'Good evening', gNight: 'Still up',
  // today
  prevDay: 'Previous day', nextDay: 'Next day', goToday: 'Today', weekStrip: 'Choose a day',
  dailyXp: 'Today\'s score', xp: 'Points', tasksDone: 'Tasks', focusMin: 'Focus', streak: 'Streak', days: 'days',
  minShort: 'm', hourShort: 'h',
  top3: 'Critical', top3Hint: 'The few things that would make this day a win.',
  tasks: 'Tasks', completed: 'Completed', habitsToday: 'Habits today',
  emptyDay: 'A blank page. Write down the first small step.',
  emptyTop3: 'Mark up to 3 tasks with ★ as critical — the ones that make the day.',
  futureLocked: 'Not here yet — plan now, check off later.',
  pastDay: 'You are viewing a past day.',
  planTomorrow: 'Plan tomorrow', planToday: 'Plan the day',
  sortManual: 'Manual order', sortAuto: 'Smart order', sortToggle: 'Change sort mode',
  dragHandle: 'Drag to reorder: {t}', moveUp: 'Move up', moveDown: 'Move down',
  completeTask: 'Mark done: {t}', uncompleteTask: 'Mark not done: {t}', cannotFuture: 'You can\'t complete future tasks.',
  openTask: 'Edit task: {t}',
  overcommit: 'You planned {p} of work. Your recent completion rate is {r}% — consider trimming or moving a few.',
  overcommitNew: 'You planned {p} of work. That\'s a lot — be kind to future you.',
  msgStart: 'Every big day starts with one small check.',
  msgGoing: 'Nice momentum — just one more.',
  msgClose: 'Only {n} points to a successful day!',
  msgGoal: 'Successful day 🎉 The rest is a bonus.',
  msgCap: 'All done. Rest is part of the plan.',
  msgTop3Done: 'Critical tasks done — today is a win.',
  // quick add
  quickAdd: 'Add a task', quickAddPh: 'Add a task…',
  quickAddHelp: 'Quick add syntax', addTask: 'Add task',
  qaHelpTitle: 'Write faster',
  qaHelp: [
    ['!', 'Important (20 points) — at the start or after a space'],
    ['!!  *', 'Critical (40 points)'],
    ['@18:30', 'Reminder time'],
    ['~45m  ~1.5h', 'Estimated duration'],
    ['tomorrow  today', 'Date (also فردا / امروز)'],
    ['every day', 'Repeat daily (also هر روز)'],
  ],
  willSaveAs: 'Will be saved as',
  // priorities
  prio: 'Priority', p0: 'None', p1: 'High', p2: 'Medium', p3: 'Low',
  // editor
  newTask: 'New task', editTask: 'Edit task', title: 'Title', notes: 'Notes', date: 'Date', estimate: 'Estimate',
  reminder: 'Reminder', noReminder: 'No reminder', repeat: 'Repeat', checklist: 'Checklist', addStep: 'Add a step',
  removeStep: 'Remove step', stepDone: 'Step done: {t}',
  isTop3: 'Critical', isTop3Long: 'Critical (40 points)', top3Full: 'Already 3 critical tasks — make one “important” first.',
  moveTo: 'Move to…', copyTo: 'Copy to…', startFocus: 'Start focus', tracked: 'Tracked {a} of {e} estimated',
  trackedOnly: 'Tracked {a}', moved: 'Moved to {d}', copied: 'Copied to {d}', deleted: 'Deleted', saved: 'Saved',
  titleRequired: 'Give it a name first.', custom: 'Custom', minutes: 'minutes',
  rNone: 'Never', rDaily: 'Every day', rWeekdays: 'On days', rWeekly: 'Every week', rMonthly: 'Every month',
  everyN: 'Every', repeatEnds: 'Ends', noEnd: 'Never',
  seriesQ: 'This is a repeating task', seriesQDel: 'Delete repeating task',
  onlyThis: 'Only this one', thisAndFuture: 'This and all upcoming', wholeSeries: 'All upcoming in the series',
  pickDate: 'Pick a date', tomorrow: 'Tomorrow', today: 'Today', nextWeek: 'Next week', in2: 'In 2 days',
  // plan ritual
  ritualTitle: 'Evening planning', ritualStep: 'Step {a} of {b}',
  r1Title: 'Close today kindly', r1Sub: '{d} done. Choose what moves to tomorrow — the rest is let go.',
  r1Win: 'One win from today (even a small one)', r1WinPh: 'I finally…', nothingLeft: 'Nothing left open. Beautiful.',
  r2Title: 'Write tomorrow down', r2Sub: 'Empty your head. Big or small, put it here.',
  r3Title: 'Pick your Top 3', r3Sub: 'If only these three happen, tomorrow is a win.',
  r4Title: 'A promise to myself', r4Sub: 'People who decide when and where they start are far more likely to follow through.',
  intentionPh: 'Tomorrow I\'ll be proud if…', startAt: 'I\'ll start my first task at',
  ritualDone: 'Tomorrow is ready. Rest well — you\'ve earned it.',
  intention: 'My promise',
  // calendar
  prevMonth: 'Previous month', nextMonth: 'Next month', routines: 'Routines', addRoutine: 'New routine',
  noRoutines: 'No routines yet. Repeat anything — workouts, reading, planning — and it appears automatically.',
  dayCell: '{d}: {n} tasks, {c} done',
  // habits
  habits: 'Habits', newHabit: 'New habit', editHabit: 'Edit habit', habitName: 'Name',
  habitType: 'Type', hCheck: 'Yes / No', hCount: 'Count', target: 'Daily target', unit: 'Unit', unitPh: 'glasses',
  cue: 'Cue (habit stacking)', cuePh: 'After I pour my morning tea…', habitDays: 'Days', color: 'Color',
  archive: 'Archive', unarchive: 'Restore', noHabits: 'Small habits compound. Start with one you can do in two minutes.',
  plusOne: '+1 {t}', minusOne: '−1 {t}', toggleHabit: 'Toggle {t} for {d}', habitStreak: '{n}-day streak',
  notScheduled: 'Rest day', archived: 'Archived',
  // focus
  focus: 'Focus', focusTask: 'Focusing on', noTask: 'No task (free focus)', chooseTask: 'Choose a task',
  start: 'Start', pause: 'Pause', resume: 'Resume', stop: 'Stop & save', reset: 'Discard', breakTime: 'Break',
  focusDone: 'Focus session complete — {x} of deep work. Nice.', breakDone: 'Break is over. Ready for another round?',
  todayFocus: 'Today\'s focus', sessions: 'Sessions', focusRing: 'Focus timer: {t} remaining',
  minFocus: 'Sessions under 1 minute are not saved.', focusing: 'Focusing',
  // stats
  stats: 'Stats', last7: '7 days', last30: '30 days', last90: '90 days', last365: 'Year',
  totalXp: 'Total XP', completion: 'Completion', focusHours: 'Focus', bestStreak: 'Best streak',
  xpPerDay: 'XP per day', focusPerDay: 'Focus minutes per day', estVsActual: 'Estimated vs actual',
  estimated: 'Estimated', actual: 'Actual', habitConsistency: 'Habit consistency', byWeekday: 'Best days of the week', bestDay: 'Best: {d}',
  noData: 'Not enough data yet — check back after a few days.', level: 'Level {n}', toNext: '{n} XP to level {l}',
  accuracyUnder: 'Your tasks take {p}% longer than you estimate. Pad your plans a little.',
  accuracyOver: 'You finish {p}% faster than you estimate. Nice!',
  accuracyGood: 'Your estimates are spot on.',
  chartHint: 'Tap a bar for details',
  barTip: '{d}: {v}',
  // sync
  sync: 'Sync', syncLocal: 'This device only', syncOk: 'Synced', syncing: 'Syncing…', syncOffline: 'Offline — changes are kept and will upload later',
  syncError: 'Sync error', syncPending: '{n} changes waiting to upload', syncStatus: 'Sync status: {s}',
  syncSetup: 'Set up sync', syncIntro: 'Sync uses your own free Firebase project. Each task is stored as its own document, so editing on two devices at once never erases anything, and changes appear live.',
  fbConfig: 'Firebase config (paste the object from the console)', email: 'Email', password: 'Password',
  signIn: 'Sign in', signUp: 'Create account', signOut: 'Sign out', signedInAs: 'Signed in as {e}',
  syncNow: 'Sync now', lastSync: 'Last sync: {t}', never: 'never', syncGuide: 'How to set up (5 minutes)',
  syncSteps: [
    'Open console.firebase.google.com → Add project (free Spark plan).',
    'Build → Authentication → Get started → enable Email/Password.',
    'Build → Firestore Database → Create database (production mode).',
    'Firestore → Rules → paste the rules below → Publish.',
    'Project settings → Your apps → Web (</>) → copy the firebaseConfig object and paste it here.',
    'Sign up with the same email on every device.'],
  badConfig: 'That config doesn\'t look right. It must include apiKey and projectId.',
  copyRules: 'Copy rules', copiedOk: 'Copied',
  // data
  data: 'Data & backup', backupDl: 'Download backup', restore: 'Restore from file', restoreTitle: 'Restore backup',
  restoreSummary: 'Backup from {d}: {t} tasks, {h} habits, {r} routines, {f} focus sessions, {n} notes ({a} → {b}).',
  replaceAll: 'Replace everything', mergeIn: 'Merge (keep newest of each)', replaceWarn: 'Replace deletes everything currently in the app and puts the backup in its place.',
  restoredOk: 'Restored {n} records.', badBackup: 'This file is not a Gaam backup.',
  storage: 'Storage', storageUse: '{u} used · {p}', persisted: 'protected from automatic cleanup', notPersisted: 'browser may clear it under storage pressure',
  saveFailed: 'Could not save! Your last change may be lost. Free some space or download a backup now.',
  dbFailed: 'Local database is unavailable (private mode?). Nothing will be saved.',
  wipe: 'Erase all data on this device', wipeConfirm: 'Type DELETE to erase everything on this device.',
  // reminders
  reminders: 'Reminders', notifOn: 'Enable notifications', notifStatus: 'Notifications: {s}',
  nGranted: 'allowed', nDenied: 'blocked', nDefault: 'not asked yet', nUnsupported: 'not supported here',
  notifNote: 'Honest note: a web app can show reminders only while it is open or recently used. For guaranteed alerts, export to your phone\'s calendar (.ics) — each reminder gets a real alarm there.',
  icsExport: 'Export reminders to calendar (.ics)', icsDays: 'Next 60 days of tasks + all routines & habits as repeating events.',
  timeSet: 'Set', hour: 'Hour', minute: 'Minute', pickTimeOpt: 'Pick a time', noTime: 'No time',
  remIn: 'Reminds you in {d}', remNow: 'Reminds you right now', remPast: 'That time has already passed on this day — no reminder will come.',
  remNotifOff: 'Notifications are off, so reminders can’t reach you while the app is closed.', remNotifFix: 'Turn on',
  remBattery: 'To make reminders arrive on time even when the app is closed, lift the battery limit.', remBatteryFix: 'Allow',
  remKind: 'How should it remind you?', kindNotif: 'Notification', kindAlarm: 'Alarm',
  kindNotifD: 'A notification with a short sound.',
  kindAlarmD: 'Rings like an alarm clock until you turn it off, even on the lock screen.',
  kindAlarmWebD: 'Rings until you turn it off, while Gaam is open in the browser.',
  alarmNotifOff: 'Notifications are off, so the alarm can’t show on the lock screen.', alarmNotifFix: 'Turn on',
  fsiOff: 'The alarm can’t open on the lock screen yet: allow full-screen notifications for Gaam.', fsiFix: 'Allow',
  avolOff: 'Your phone’s alarm volume is at zero, so you won’t hear it.', avolFix: 'Turn it up',
  alarmStop: 'Turn off', alarmSnooze: '{n} more minutes', alarmSnoozed: 'Rings again at {t}', alarmMissed: 'Missed alarm',
  testAlarm: 'Test alarm', testAlarmSoon: 'It rings in 10 seconds: lock the phone to see it on the lock screen.', testAlarmWebSoon: 'It rings in 10 seconds.',
  openStats: 'Open stats',
  notifState: 'Notifications: {s}', notifIsOn: 'on', notifIsOff: 'off — reminders won’t show while the app is closed',
  batteryState: 'Battery: {s}', batteryFree: 'no limit', batteryLimited: 'limited — reminders may arrive late',
  testCloseHint: 'Close the app after tapping — it should still arrive',
  remSound: 'Reminder sound', sndHint: 'Tap a sound to hear it.',
  snd_gaam: 'Gaam', snd_gaam_d: 'Three rising notes, gentle (default)',
  snd_chime: 'Chime', snd_chime_d: 'Bright and clear, for noisy places',
  snd_drop: 'Drop', snd_drop_d: 'Short and soft',
  snd_system: 'Phone default', snd_system_d: 'Your phone’s notification sound',
  snd_silent: 'Silent', snd_silent_d: 'Vibrate only',
  sndMuted: 'Sound for reminders is turned off in your phone’s settings.', sndChanged: 'You picked another sound for reminders in your phone’s settings; that one will play.',
  sndOpen: 'Phone settings', sndVibrate: 'Your phone is on vibrate, so reminders will only vibrate.', sndSilentMode: 'Your phone is on silent, so reminders won’t make a sound.',
  sndVolOff: 'Your phone’s notification volume is at zero; turn it up to hear reminders.', sndDnd: 'Do Not Disturb is on, so reminders may arrive silently.',
  testNotif: 'Test reminder', reminderNow: 'Reminder', reminderBody: 'It\'s time: {t}',
  icsDone: 'Calendar file ready — open it to add the alarms to your calendar.',
  // settings
  profile: 'Profile', yourName: 'Your name', language: 'Language', calendar: 'Calendar', calAuto: 'Auto', calJalali: 'Solar Hijri (Jalali)', calGreg: 'Gregorian',
  digits: 'Persian digits', appearance: 'Appearance', mode: 'Mode', mSystem: 'System', mLight: 'Light', mDark: 'Dark', mBlack: 'Black',
  palette: 'Theme', fontSize: 'Text size', fsS: 'Small', fsM: 'Medium', fsL: 'Large', haptics: 'Vibration feedback', sounds: 'Sounds',
  dayRules: 'Your day', dayStart: 'Day starts at', dayStartHint: 'Work after midnight counts toward the previous day until this hour.',
  weekStart: 'Week starts on', dailyGoal: 'Daily XP goal', defaultSort: 'Task order',
  scoring: 'How points work',
  scoringText: [
    "Every task has an importance: normal 10, important 20, critical 40 points. Each habit done is 10.",
    "One critical task is worth more than several small ones — so the day pushes you toward what matters.",
    "Your day score is the % of THAT day’s own points. Splitting tasks or over-planning doesn’t raise it.",
    "At 80% the day counts as successful. Perfection is not required.",
    "Streak: successful days in a row. Missing one day is OK — only two misses in a row break it. Days with nothing planned are rest days.",
    "Max 3 critical tasks a day. You can’t check off future days.",
  ],
  about: 'About', install: 'Install on your phone',
  installSteps: 'Android (Chrome): menu ⋮ → Install app. iPhone (Safari): Share → Add to Home Screen.',
  installBtn: 'Install app', version: 'Version {v}',
  // onboarding
  welcome: 'Welcome to Gaam', welcomeSub: 'A calm planner that helps you do more — and feel good doing it.',
  obName: 'What should we call you?', obDay: 'When does your day really start?', obGoal: 'Daily goal',
  obGoalHint: 'Mark what really matters as critical. At 80% of your day’s points, the day is a win.',
  letsGo: 'Let\'s plan tomorrow', startNow: 'Start',
  // weekdays
  wd: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
  wdLong: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
  levelUp: 'Level up! You\'re now level {n}.',
  updateReady: 'A new version is ready.', reload: 'Reload',
  offlineReady: 'Ready to work offline.',
  nTasks: '{n} tasks',
  backToToday: 'Back to today', overdueTitle: '{n} unfinished from earlier days', rescueAll: 'Move all to today',
  swipeNext: 'Next day', swipeTip: 'Tip: swipe a task left to delete it, right to move it to the next day.',
  msgFreshWeek: 'New week — what would make it great?', msgFreshMonth: 'New month, clean slate. One small win.',
  ctaSub: 'Three minutes tonight make tomorrow easier.', allHabits: 'All',
  search: 'Search', searchPh: 'Search all tasks…', noResults: 'Nothing found.', openDay: 'Open day', addToDay: 'Add task',
  calEmpty: 'Nothing planned for this day.', routineTag: 'Routine', deleteTask: 'Delete task',
  storageFull: 'storage full',
  eRules: 'Permission denied — check Firestore rules (see setup guide).', eUnavail: 'Server unreachable — will retry.',
  eWrongPw: 'Wrong email or password.', eNoUser: 'No account with this email — create one first.', eExists: 'This email already has an account — sign in instead.',
  eWeakPw: 'Password must be at least 6 characters.', eNetwork: 'Network error — are you online?', eApiKey: 'The API key is not valid — paste the config again from Firebase.',
  eBadEmail: 'That email address looks wrong.', eNotConfigured: 'Sync is not set up yet.', eTimeout: 'The server took too long (offline?). Will retry.',
  tier: 'Importance',
  t1: 'Normal',
  t2: 'Important',
  t3: 'Critical',
  tierHint: 'Critical = the few tasks that make the day (max 3). Points: 10 / 20 / 40.',
  ptsN: '+{n}',
  ofPts: '{a} of {b} pts',
  dayScore: 'Completion % per day', dayPoints: 'Points per day', ptsEarned: 'Earned', ptsPlanned: 'Planned', avgLine: 'Average', weekTotal: '(week total)',
  successDays: 'Successful days',
  ofDays: 'of {n} planned days',
  msgFrog: 'Critical task first — the rest feels lighter.',
  msgEmptyPlan: 'One small task — starting is half the work.',
  msgRest: 'Rest day — your streak is safe.',
  exitAgain: 'Press back again to exit',
  wEmpty: 'Nothing planned yet — tap + to add', wAll: 'Everything done. Rest well ✓', wSuccess: 'Successful day ✓ The rest is a bonus',
  wFrog: 'Start with the critical one', wStart: 'One small check to start', wNeed: '{n} points to a successful day',
  wTasks: '{d} of {t} tasks', wNext: 'Next', wOpen: 'Open Gaam',
  notifNoteApp: 'Reminders ring like an alarm — even when Gaam is closed.', notifAllow: 'Allow notifications', testSoon: 'A test reminder will arrive in 10 seconds — you can close the app now.',
  notes: 'Notes', note: 'Note', notePh: 'Write anything…', notesEmpty: 'Ideas, lists, anything on your mind — write it here.',
  notePin: 'Pin to top', noteUnpin: 'Unpin', notePinned: 'Pinned to the top', noteUnpinned: 'Unpinned',
  noteToTask: 'Add to today\'s tasks', noteToTaskDone: 'Added to today\'s tasks', noteDeleted: 'Note deleted', notesDeleted: '{n} notes deleted', noteDeleteOne: 'Delete note: {t}', noteSelect: 'Select', noteSelected: '{n} selected', noteSelectAll: 'All', noteSelectNone: 'None', noteDeleteN: 'Delete ({n})', noteDelTip: 'To delete, tap the bin, or swipe a note to the left. Hold a note to choose several.', noteEdited: 'Saved · {t}', noteToTaskShort: 'To tasks',
  ringDone: 'done',
  wNext: 'Next',
};

const fa = {
  appName: 'گام',
  tagline: 'هر روز، یه گام جلوتر.',
  navToday: 'امروز', navCalendar: 'تقویم', navHabits: 'عادت‌ها', navFocus: 'تمرکز', navStats: 'آمار',
  mainNav: 'ناوبری اصلی',
  settings: 'تنظیمات', close: 'بستن', back: 'بازگشت', save: 'ذخیره', cancel: 'انصراف', delete: 'حذف', done: 'تمام',
  edit: 'ویرایش', add: 'افزودن', next: 'بعدی', finish: 'پایان', skip: 'رد کن', undo: 'برگردون', ok: 'باشه', yes: 'بله', no: 'نه',
  more: 'بیشتر', confirm: 'تأیید', apply: 'اعمال',
  gMorning: 'صبح بخیر', gAfternoon: 'ظهر بخیر', gEvening: 'عصر بخیر', gNight: 'هنوز بیداری',
  prevDay: 'روز قبل', nextDay: 'روز بعد', goToday: 'امروز', weekStrip: 'انتخاب روز',
  dailyXp: 'امتیاز امروز', xp: 'امتیاز', tasksDone: 'کارها', focusMin: 'تمرکز', streak: 'زنجیره', days: 'روز',
  minShort: 'د', hourShort: 'س',
  top3: 'کارهای حیاتی', top3Hint: 'چند کاری که اگه انجام بشن، امروز روز موفقیه.',
  tasks: 'کارها', completed: 'انجام‌شده', habitsToday: 'عادت‌های امروز',
  emptyDay: 'یه صفحهٔ سفید. اولین گام کوچیک رو بنویس.',
  emptyTop3: 'تا ۳ کار رو با ★ حیاتی کن؛ همونایی که روزت رو می‌سازن.',
  futureLocked: 'هنوز نرسیده؛ الان برنامه بریز، بعداً تیک بزن.',
  pastDay: 'داری یه روز گذشته رو می‌بینی.',
  planTomorrow: 'برنامهٔ فردا', planToday: 'برنامه‌ریزی روز',
  sortManual: 'ترتیب دستی', sortAuto: 'ترتیب هوشمند', sortToggle: 'تغییر حالت مرتب‌سازی',
  dragHandle: 'برای جابه‌جا کردن بکش: {t}', moveUp: 'ببرش بالا', moveDown: 'ببرش پایین',
  completeTask: 'انجام شد: {t}', uncompleteTask: 'برگردون به انجام‌نشده: {t}', cannotFuture: 'کارهای روزهای آینده رو نمی‌شه تیک زد.',
  openTask: 'ویرایش کار: {t}',
  overcommit: '{p} تا کار برنامه ریختی. این اواخر {r}٪ کارهات رو انجام دادی — شاید بهتر باشه چندتاش رو حذف یا جابه‌جا کنی.',
  overcommitNew: '{p} تا کار برنامه ریختی. زیاده — با خودِ فردات مهربون باش.',
  msgStart: 'هر روز بزرگ با یه تیک کوچیک شروع می‌شه.',
  msgGoing: 'خوب راه افتادی؛ یکی دیگه و حسش می‌کنی.',
  msgClose: 'فقط {n} امتیاز تا روز موفق!',
  msgGoal: 'روز موفق 🎉 از این به بعدش جایزه‌ست.',
  msgCap: 'همه تموم شد؛ استراحت هم جزو برنامه‌ست.',
  msgTop3Done: 'کارهای حیاتی تموم شد؛ امروز رو بردی.',
  quickAdd: 'افزودن کار', quickAddPh: 'یه کار بنویس…',
  quickAddHelp: 'راهنمای نوشتن سریع', addTask: 'افزودن کار',
  qaHelpTitle: 'سریع‌تر بنویس',
  qaHelp: [
    ['!', 'مهم (۲۰ امتیاز) — اول متن یا بعد از فاصله'],
    ['!!  *', 'حیاتی (۴۰ امتیاز)'],
    ['@18:30', 'ساعت یادآوری'],
    ['~45m  ~1.5h', 'زمان تخمینی (یا ~45د)'],
    ['فردا  امروز', 'تاریخ (یا tomorrow / today)'],
    ['هر روز', 'تکرار روزانه (یا every day)'],
  ],
  willSaveAs: 'این‌طوری ذخیره می‌شه',
  prio: 'اولویت', p0: 'بدون', p1: 'زیاد', p2: 'متوسط', p3: 'کم',
  newTask: 'کار جدید', editTask: 'ویرایش کار', title: 'عنوان', notes: 'یادداشت', date: 'تاریخ', estimate: 'زمان تخمینی',
  reminder: 'یادآور', noReminder: 'بدون یادآور', repeat: 'تکرار', checklist: 'گام‌ها', addStep: 'افزودن گام',
  removeStep: 'حذف گام', stepDone: 'گام انجام شد: {t}',
  isTop3: 'حیاتی', isTop3Long: 'حیاتی (۴۰ امتیاز)', top3Full: 'سه تا کار حیاتی داری؛ اول یکی رو «مهم» کن.',
  moveTo: 'انتقال به…', copyTo: 'کپی به…', startFocus: 'شروع تمرکز', tracked: '{a} از {e} تخمینی ثبت شده',
  trackedOnly: '{a} ثبت شده', moved: 'منتقل شد به {d}', copied: 'کپی شد به {d}', deleted: 'حذف شد', saved: 'ذخیره شد',
  titleRequired: 'اول یه عنوان بنویس.', custom: 'دلخواه', minutes: 'دقیقه',
  rNone: 'هرگز', rDaily: 'هر روز', rWeekdays: 'روزهای خاص', rWeekly: 'هر هفته', rMonthly: 'هر ماه',
  everyN: 'هر', repeatEnds: 'پایان', noEnd: 'هرگز',
  seriesQ: 'این یه کار تکراریه', seriesQDel: 'حذف کار تکراری',
  onlyThis: 'فقط همین یکی', thisAndFuture: 'این و همهٔ بعدی‌ها', wholeSeries: 'همهٔ موارد آیندهٔ سری',
  pickDate: 'انتخاب تاریخ', tomorrow: 'فردا', today: 'امروز', nextWeek: 'هفتهٔ بعد', in2: 'پس‌فردا',
  ritualTitle: 'برنامه‌ریزی شبانه', ritualStep: 'مرحلهٔ {a} از {b}',
  r1Title: 'امروز رو با مهربونی ببند', r1Sub: '{d} کار انجام شد. انتخاب کن چی بره برای فردا — بقیه رو ول کن.',
  r1Win: 'یه موفقیت امروز (حتی کوچیک)', r1WinPh: 'بالاخره…', nothingLeft: 'هیچ کار نیمه‌کاره‌ای نمونده. عالیه.',
  r2Title: 'فردا رو بنویس', r2Sub: 'ذهنت رو خالی کن. کوچیک یا بزرگ، اینجا بنویس.',
  r3Title: 'سه تا کار مهم رو انتخاب کن', r3Sub: 'اگه فقط همین سه تا انجام بشن، فردا روز موفقیه.',
  r4Title: 'قول فردا به خودم', r4Sub: 'کسایی که از قبل تصمیم می‌گیرن کِی و کجا شروع کنن، خیلی بیشتر به برنامه‌شون عمل می‌کنن.',
  intentionPh: 'فردا به خودم افتخار می‌کنم اگه…', startAt: 'اولین کارم رو این ساعت شروع می‌کنم',
  ritualDone: 'فردا آماده‌ست. خوب استراحت کن — حقته.',
  intention: 'قول به خودم',
  prevMonth: 'ماه قبل', nextMonth: 'ماه بعد', routines: 'روتین‌ها', addRoutine: 'روتین جدید',
  noRoutines: 'هنوز روتینی نداری. هر چیزی رو تکراری کن — ورزش، درس، برنامه‌ریزی — تا خودش هر بار بیاد توی برنامه‌ت.',
  dayCell: '{d}: {n} کار، {c} انجام‌شده',
  habits: 'عادت‌ها', newHabit: 'عادت جدید', editHabit: 'ویرایش عادت', habitName: 'نام',
  habitType: 'نوع', hCheck: 'بله / خیر', hCount: 'شمارشی', target: 'هدف روزانه', unit: 'واحد', unitPh: 'لیوان',
  cue: 'نشانه (چسبوندن عادت)', cuePh: 'بعد از اینکه چای صبحم رو ریختم…', habitDays: 'روزها', color: 'رنگ',
  archive: 'بایگانی', unarchive: 'برگردون', noHabits: 'عادت‌های کوچیک کم‌کم روی هم جمع می‌شن. با یکی شروع کن که دو دقیقه طول بکشه.',
  plusOne: '‎+۱ {t}', minusOne: '‎−۱ {t}', toggleHabit: 'تغییر وضعیت {t} برای {d}', habitStreak: 'زنجیرهٔ {n} روزه',
  notScheduled: 'روز استراحت', archived: 'بایگانی‌شده',
  focus: 'تمرکز', focusTask: 'تمرکز روی', noTask: 'بدون کار (تمرکز آزاد)', chooseTask: 'انتخاب کار',
  start: 'شروع', pause: 'مکث', resume: 'ادامه', stop: 'توقف و ذخیره', reset: 'دور بریز', breakTime: 'استراحت',
  focusDone: 'جلسهٔ تمرکز تموم شد — {x} کار عمیق. عالی بود.', breakDone: 'استراحت تموم شد. برای دور بعد آماده‌ای؟',
  todayFocus: 'تمرکز امروز', sessions: 'جلسه‌ها', focusRing: 'تایمر تمرکز: {t} مونده',
  minFocus: 'جلسه‌های کمتر از ۱ دقیقه ذخیره نمی‌شن.', focusing: 'در حال تمرکز',
  stats: 'آمار', last7: '۷ روز', last30: '۳۰ روز', last90: '۹۰ روز', last365: 'یک سال',
  totalXp: 'کل امتیاز', completion: 'نرخ انجام', focusHours: 'تمرکز', bestStreak: 'بهترین زنجیره',
  xpPerDay: 'امتیاز روزانه', focusPerDay: 'دقیقهٔ تمرکز در روز', estVsActual: 'تخمین در برابر واقعیت',
  estimated: 'تخمین', actual: 'واقعی', habitConsistency: 'پایداری عادت‌ها', byWeekday: 'بهترین روزهای هفته', bestDay: 'بهترینش: {d}',
  noData: 'هنوز دادهٔ کافی نیست — چند روز دیگه سر بزن.', level: 'سطح {n}', toNext: '{n} امتیاز تا سطح {l}',
  accuracyUnder: 'کارهات {p}٪ بیشتر از تخمینت طول می‌کشن. یه کم حاشیه توی برنامه بذار.',
  accuracyOver: 'کارهات رو {p}٪ سریع‌تر از تخمین تموم می‌کنی. عالیه!',
  accuracyGood: 'تخمین‌هات دقیقه.',
  chartHint: 'برای جزئیات روی ستون بزن',
  barTip: '{d}: {v}',
  sync: 'همگام‌سازی', syncLocal: 'فقط همین دستگاه', syncOk: 'همگامه', syncing: 'در حال همگام‌سازی…', syncOffline: 'آفلاینی — تغییرات نگه داشته می‌شن و بعداً فرستاده می‌شن',
  syncError: 'خطای همگام‌سازی', syncPending: '{n} تغییر در صف ارسال', syncStatus: 'وضعیت همگام‌سازی: {s}',
  syncSetup: 'راه‌اندازی همگام‌سازی', syncIntro: 'همگام‌سازی با پروژهٔ رایگان Firebase خودت انجام می‌شه. هر کار یه سند جداست، پس اگه هم‌زمان روی دو دستگاه ویرایش کنی چیزی پاک نمی‌شه و تغییرات زنده دیده می‌شن.',
  fbConfig: 'تنظیمات Firebase (شیء firebaseConfig رو از کنسول بچسبون)', email: 'ایمیل', password: 'رمز عبور',
  signIn: 'ورود', signUp: 'ساخت حساب', signOut: 'خروج', signedInAs: 'وارد شده با {e}',
  syncNow: 'همگام‌سازی الان', lastSync: 'آخرین همگام‌سازی: {t}', never: 'هرگز', syncGuide: 'راهنمای راه‌اندازی (۵ دقیقه)',
  syncSteps: [
    'برو به console.firebase.google.com ← Add project (طرح رایگان Spark).',
    'Build ← Authentication ← Get started ← روش Email/Password رو فعال کن.',
    'Build ← Firestore Database ← Create database (حالت production).',
    'Firestore ← Rules ← قوانین زیر رو بچسبون ← Publish.',
    'Project settings ← Your apps ← Web (</>) ← شیء firebaseConfig رو کپی کن و اینجا بچسبون.',
    'روی همهٔ دستگاه‌ها با همون ایمیل وارد شو.'],
  badConfig: 'این تنظیمات درست به نظر نمی‌رسه. باید apiKey و projectId داشته باشه.',
  copyRules: 'کپی قوانین', copiedOk: 'کپی شد',
  data: 'داده و پشتیبان', backupDl: 'دانلود فایل پشتیبان', restore: 'بازیابی از فایل', restoreTitle: 'بازیابی پشتیبان',
  restoreSummary: 'پشتیبان {d}: {t} کار، {h} عادت، {r} روتین، {f} جلسهٔ تمرکز، {n} یادداشت ({a} تا {b}).',
  replaceAll: 'جایگزینی کامل', mergeIn: 'ادغام (جدیدترینِ هر مورد می‌مونه)', replaceWarn: 'جایگزینی، همهٔ داده‌های فعلی رو پاک می‌کنه و پشتیبان رو جاش می‌ذاره.',
  restoredOk: '{n} مورد بازیابی شد.', badBackup: 'این فایل، پشتیبان «گام» نیست.',
  storage: 'فضای ذخیره', storageUse: '{u} استفاده‌شده · {p}', persisted: 'در برابر پاک‌سازی خودکار محافظت شده', notPersisted: 'ممکنه مرورگر موقع کمبود فضا پاکش کنه',
  saveFailed: 'ذخیره نشد! ممکنه آخرین تغییرت از دست بره. یه کم فضا خالی کن یا همین الان پشتیبان بگیر.',
  dbFailed: 'پایگاه دادهٔ محلی در دسترس نیست (حالت خصوصی؟). چیزی ذخیره نمی‌شه.',
  wipe: 'پاک کردن همهٔ داده‌های این دستگاه', wipeConfirm: 'برای پاک کردن همه‌چیز روی این دستگاه، کلمهٔ DELETE رو بنویس.',
  reminders: 'یادآورها', notifOn: 'فعال‌سازی اعلان‌ها', notifStatus: 'اعلان‌ها: {s}',
  nGranted: 'مجاز', nDenied: 'مسدود', nDefault: 'هنوز پرسیده نشده', nUnsupported: 'اینجا پشتیبانی نمی‌شه',
  notifNote: 'راستش رو بخوای: یه وب‌اپ فقط وقتی بازه یا تازه ازش استفاده شده می‌تونه یادآور نشون بده. برای زنگ مطمئن، یادآورها رو بفرست به تقویم گوشیت (.ics) — اونجا هر یادآور یه زنگ واقعی داره.',
  icsExport: 'خروجی یادآورها برای تقویم (.ics)', icsDays: 'کارهای ۶۰ روز آینده + همهٔ روتین‌ها و عادت‌ها به‌صورت رویداد تکراری.',
  timeSet: 'تنظیم', hour: 'ساعت', minute: 'دقیقه', pickTimeOpt: 'انتخاب ساعت', noTime: 'بدون ساعت',
  remIn: 'یادآور {d} دیگه میاد', remNow: 'یادآور همین الان میاد', remPast: 'این ساعت برای اون روز گذشته؛ یادآوری نمیاد.',
  remNotifOff: 'اعلان‌ها خاموشه؛ وقتی برنامه بسته‌ست یادآور بهت نمی‌رسه.', remNotifFix: 'روشنش کن',
  remBattery: 'برای اینکه یادآورها با برنامهٔ بسته هم سر وقت برسن، محدودیت باتری رو بردار.', remBatteryFix: 'اجازه بده',
  remKind: 'چطوری یادت بندازه؟', kindNotif: 'اعلان', kindAlarm: 'آلارم',
  kindNotifD: 'یه اعلان با یه صدای کوتاه میاد.',
  kindAlarmD: 'مثل ساعت زنگ‌دار زنگ می‌زنه تا خاموشش کنی، حتی روی صفحهٔ قفل.',
  kindAlarmWebD: 'تا خاموشش نکنی زنگ می‌زنه (وقتی «گام» توی مرورگر بازه).',
  alarmNotifOff: 'اعلان‌ها خاموشه؛ آلارم نمی‌تونه روی صفحهٔ قفل بیاد.', alarmNotifFix: 'روشنش کن',
  fsiOff: 'آلارم هنوز نمی‌تونه روی صفحهٔ قفل باز بشه؛ به «گام» اجازهٔ اعلان تمام‌صفحه بده.', fsiFix: 'اجازه بده',
  avolOff: 'صدای آلارم گوشیت روی صفره و چیزی نمی‌شنوی.', avolFix: 'زیادش کن',
  alarmStop: 'خاموش کن', alarmSnooze: '{n} دقیقه دیگه', alarmSnoozed: 'ساعت {t} دوباره زنگ می‌زنه', alarmMissed: 'آلارم بی‌جواب موند',
  testAlarm: 'آزمایش آلارم', testAlarmSoon: '۱۰ ثانیه دیگه زنگ می‌زنه؛ گوشی رو قفل کن تا روی صفحهٔ قفل ببینیش.', testAlarmWebSoon: '۱۰ ثانیه دیگه زنگ می‌زنه.',
  openStats: 'دیدن آمار',
  notifState: 'اعلان‌ها: {s}', notifIsOn: 'روشنه', notifIsOff: 'خاموشه؛ با برنامهٔ بسته یادآور نمیاد',
  batteryState: 'باتری: {s}', batteryFree: 'بدون محدودیت', batteryLimited: 'محدوده؛ ممکنه یادآور دیر برسه',
  testCloseHint: 'بعد از زدن، برنامه رو ببند؛ باید باز هم بیاد',
  remSound: 'صدای یادآور', sndHint: 'روی هر صدا بزن تا بشنویش.',
  snd_gaam: 'گام', snd_gaam_d: 'سه نت رو به بالا، ملایم (پیش‌فرض)',
  snd_chime: 'زنگوله', snd_chime_d: 'روشن و واضح، برای جاهای شلوغ',
  snd_drop: 'قطره', snd_drop_d: 'کوتاه و آروم',
  snd_system: 'صدای گوشی', snd_system_d: 'همون صدای اعلان گوشیت',
  snd_silent: 'بی‌صدا', snd_silent_d: 'فقط می‌لرزه',
  sndMuted: 'صدای یادآورها تو تنظیمات گوشی خاموش شده.', sndChanged: 'تو تنظیمات گوشی برای یادآورها صدای دیگه‌ای انتخاب کردی؛ همون پخش می‌شه.',
  sndOpen: 'تنظیمات گوشی', sndVibrate: 'گوشی روی لرزشه؛ یادآورها فقط می‌لرزن.', sndSilentMode: 'گوشی بی‌صداست؛ یادآورها صدا ندارن.',
  sndVolOff: 'صدای اعلان گوشی صفره؛ زیادش کن تا یادآورها رو بشنوی.', sndDnd: '«مزاحم نشوید» روشنه؛ ممکنه یادآورها بی‌صدا بیان.',
  testNotif: 'آزمایش یادآور', reminderNow: 'یادآور', reminderBody: 'وقتشه: {t}',
  icsDone: 'فایل تقویم آماده‌ست — بازش کن تا زنگ‌ها به تقویمت اضافه بشن.',
  profile: 'نمایه', yourName: 'اسمت', language: 'زبان', calendar: 'تقویم', calAuto: 'خودکار', calJalali: 'هجری شمسی', calGreg: 'میلادی',
  digits: 'ارقام فارسی', appearance: 'ظاهر', mode: 'حالت', mSystem: 'سیستم', mLight: 'روشن', mDark: 'تیره', mBlack: 'مشکی',
  palette: 'تم', fontSize: 'اندازهٔ متن', fsS: 'کوچک', fsM: 'متوسط', fsL: 'بزرگ', haptics: 'لرزش موقع لمس', sounds: 'صدا',
  dayRules: 'روز تو', dayStart: 'شروع روز', dayStartHint: 'کارهای بعد از نصفه‌شب تا این ساعت، جزو روز قبل حساب می‌شن.',
  weekStart: 'شروع هفته', dailyGoal: 'هدف امتیاز روزانه', defaultSort: 'ترتیب کارها',
  scoring: 'امتیازها چطوری حساب می‌شن',
  scoringText: [
    "هر کار یه اهمیت داره: معمولی ۱۰، مهم ۲۰، حیاتی ۴۰ امتیاز. هر عادتِ انجام‌شده ۱۰ امتیاز.",
    "یه کار حیاتی از چند تا کار کوچیک بیشتر می‌ارزه؛ برای همین روزت تو رو سمت کار اصلی می‌بره.",
    "امتیاز روز = درصدِ امتیازهای برنامهٔ همون روز. خرد کردن کارها یا زیاد نوشتن، درصد رو بالا نمی‌بره.",
    "از ۸۰٪ به بالا روز موفق حساب می‌شه. لازم نیست بی‌نقص باشی.",
    "زنجیره: روزهای موفقِ پشت سر هم. یه روز جا انداختن اشکالی نداره؛ فقط دو روز پشت سر هم زنجیره رو می‌شکنه. روزی که برنامه‌ای نداری، روز استراحته.",
    "حداکثر ۳ کار حیاتی در روز. روزهای آینده رو نمی‌شه تیک زد.",
  ],
  about: 'درباره', install: 'نصب روی گوشی',
  installSteps: 'اندروید (کروم): منوی ⋮ ← Install app. آیفون (سافاری): دکمهٔ Share ← Add to Home Screen.',
  installBtn: 'نصب اپ', version: 'نسخهٔ {v}',
  welcome: 'به «گام» خوش اومدی', welcomeSub: 'یه برنامه‌ریز آروم که کمکت می‌کنه بیشتر کار انجام بدی — و حس خوبی هم داشته باشی.',
  obName: 'چی صدات کنیم؟', obDay: 'روزت واقعاً از کِی شروع می‌شه؟', obGoal: 'هدف روزانه',
  obGoalHint: 'کار اصلی رو «حیاتی» کن. با ۸۰٪ امتیازِ برنامهٔ روزت، اون روز موفقه.',
  letsGo: 'بریم برنامهٔ فردا رو بنویسیم', startNow: 'شروع',
  wd: ['ی', 'د', 'س', 'چ', 'پ', 'ج', 'ش'],
  wdLong: ['یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنجشنبه', 'جمعه', 'شنبه'],
  levelUp: 'سطح جدید! حالا سطح {n} هستی.',
  updateReady: 'نسخهٔ جدید آماده‌ست.', reload: 'بارگذاری دوباره',
  offlineReady: 'آماده برای کار آفلاین.',
  nTasks: '{n} کار',
  backToToday: 'برگشت به امروز', overdueTitle: '{n} کار نیمه‌تموم از روزهای قبل', rescueAll: 'همه به امروز',
  swipeNext: 'روز بعد', swipeTip: 'نکته: کار رو به چپ بکش تا حذف بشه، به راست بکش تا بره روز بعد.',
  msgFreshWeek: 'هفتهٔ تازه؛ چی این هفته رو عالی می‌کنه؟', msgFreshMonth: 'ماه تازه، صفحهٔ تازه؛ با یه برد کوچیک شروع کن.',
  ctaSub: 'سه دقیقه امشب، فردا رو خیلی راحت‌تر می‌کنه.', allHabits: 'همه',
  search: 'جستجو', searchPh: 'جستجو توی همهٔ کارها…', noResults: 'چیزی پیدا نشد.', openDay: 'باز کردن روز', addToDay: 'افزودن کار',
  calEmpty: 'برای این روز برنامه‌ای ثبت نشده.', routineTag: 'روتین', deleteTask: 'حذف کار',
  storageFull: 'فضای ذخیره پره',
  eRules: 'دسترسی رد شد — قوانین Firestore رو چک کن (راهنمای راه‌اندازی).', eUnavail: 'سرور در دسترس نیست — دوباره امتحان می‌شه.',
  eWrongPw: 'ایمیل یا رمز عبور اشتباهه.', eNoUser: 'حسابی با این ایمیل نیست — اول حساب بساز.', eExists: 'این ایمیل قبلاً حساب داره — وارد شو.',
  eWeakPw: 'رمز عبور باید حداقل ۶ کاراکتر باشه.', eNetwork: 'خطای شبکه — به اینترنت وصلی؟', eApiKey: 'کلید API معتبر نیست — تنظیمات رو دوباره از Firebase کپی کن.',
  eBadEmail: 'آدرس ایمیل درست به نظر نمی‌رسه.', eNotConfigured: 'همگام‌سازی هنوز راه‌اندازی نشده.', eTimeout: 'سرور دیر جواب داد (آفلاینی؟). دوباره امتحان می‌شه.',
  tier: 'اهمیت',
  t1: 'معمولی',
  t2: 'مهم',
  t3: 'حیاتی',
  tierHint: 'حیاتی یعنی همون چند کاری که روز رو می‌سازن (حداکثر ۳ تا). امتیاز: ۱۰ / ۲۰ / ۴۰.',
  ptsN: '+{n}',
  ofPts: '{a} از {b} امتیاز',
  dayScore: 'درصد انجام هر روز', dayPoints: 'امتیاز هر روز', ptsEarned: 'گرفتی', ptsPlanned: 'کل برنامه', avgLine: 'میانگین', weekTotal: '(مجموع هفته)',
  successDays: 'روزهای موفق',
  ofDays: 'از {n} روز برنامه‌دار',
  msgFrog: 'اول یه کار حیاتی؛ بعدش همه‌چی سبک‌تره.',
  msgEmptyPlan: 'یه کار کوچیک بنویس؛ شروع، نصف راهه.',
  msgRest: 'روز استراحته؛ زنجیره‌ت سالم می‌مونه.',
  wEmpty: 'هنوز برنامه‌ای نیست — + رو بزن', wAll: 'همه انجام شد. خوب استراحت کن ✓', wSuccess: 'روز موفق ✓ بقیه‌ش جایزه‌ست',
  wFrog: 'با کار حیاتی شروع کن', wStart: 'با یه تیک کوچیک شروع کن', wNeed: '{n} امتیاز تا روز موفق',
  wTasks: '{d} از {t} کار', wNext: 'بعدی', wOpen: '«گام» رو باز کن',
  notifNoteApp: 'یادآورها مثل زنگ ساعت کار می‌کنن — حتی وقتی «گام» بسته‌ست.', notifAllow: 'اجازهٔ اعلان', testSoon: 'یادآور آزمایشی ۱۰ ثانیه دیگه میاد؛ می‌تونی برنامه رو ببندی.',
  notes: 'یادداشت‌ها', note: 'یادداشت', notePh: 'یه چیزی بنویس…', notesEmpty: 'ایده، لیست، هر چی توی ذهنته — اینجا بنویس.',
  notePin: 'سنجاق به بالا', noteUnpin: 'برداشتن سنجاق', notePinned: 'رفت بالای لیست', noteUnpinned: 'سنجاقش برداشته شد',
  noteToTask: 'بفرست به کارهای امروز', noteToTaskDone: 'به کارهای امروز اضافه شد', noteDeleted: 'یادداشت حذف شد', notesDeleted: '{n} یادداشت حذف شد', noteDeleteOne: 'حذف یادداشت: {t}', noteSelect: 'انتخاب', noteSelected: '{n} تا انتخاب شده', noteSelectAll: 'همه', noteSelectNone: 'هیچ‌کدوم', noteDeleteN: 'حذف ({n})', noteDelTip: 'برای حذف، سطل رو بزن یا یادداشت رو به چپ بکش. برای انتخاب چندتا، یه یادداشت رو نگه دار.', noteEdited: 'ذخیره شد · {t}', noteToTaskShort: 'به کارها',
  ringDone: 'انجام شده',
  exitAgain: 'برای خروج، یه بار دیگه «بازگشت» رو بزن',
  wNext: 'بعدی',
};

export const DICT = { en, fa };
let lang = 'fa';
let persianDigits = true;
let calPref = 'auto';

export function setLang(l) { lang = l === 'en' ? 'en' : 'fa'; }
export function getLang() { return lang; }
export function setDigits(v) { persianDigits = !!v; }
export function setCalendar(c) { calPref = c; }
export function cal() { return calPref === 'auto' ? (lang === 'fa' ? 'persian' : 'gregory') : calPref; }
export const isRTL = () => lang === 'fa';

export function t(key, vars) {
  let s = DICT[lang][key] ?? DICT.en[key] ?? key;
  if (vars && typeof s === 'string') s = s.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? '');
  return s;
}

const FA_DIG = '۰۱۲۳۴۵۶۷۸۹';
export function num(x) {
  const s = String(x);
  if (lang === 'fa' && persianDigits) return s.replace(/\d/g, d => FA_DIG[d]).replace(/\./g, '٫');
  return s;
}
// Normalise Persian/Arabic digits typed by the user into ASCII
export function toAscii(s) {
  return String(s).replace(/[۰-۹]/g, d => d.charCodeAt(0) - 1776).replace(/[٠-٩]/g, d => d.charCodeAt(0) - 1632);
}

function locale() {
  const nu = lang === 'fa' && persianDigits ? 'arabext' : 'latn';
  return (lang === 'fa' ? 'fa-IR' : 'en-US') + '-u-ca-' + cal() + '-nu-' + nu;
}
// Persian dates are assembled from parts: some ICU builds (incl. headless Chromium) emit "۱۴۰۵ آذر ۲۸, شنبه".
function faAssemble(k, opts) {
  const parts = new Intl.DateTimeFormat(locale(), opts).formatToParts(parseKey(k));
  const g = ty => parts.find(p => p.type === ty)?.value;
  return [g('weekday'), g('day'), g('month'), g('year')].filter(Boolean).join(' ');
}
export function fmtDate(k, opts = { weekday: 'long', day: 'numeric', month: 'long' }) {
  if (lang === 'fa') return faAssemble(k, opts);
  return new Intl.DateTimeFormat(locale(), opts).format(parseKey(k));
}
export function fmtMonth(k) {
  if (lang === 'fa') return faAssemble(k, { month: 'long', year: 'numeric' });
  return new Intl.DateTimeFormat(locale(), { month: 'long', year: 'numeric' }).format(parseKey(k));
}
export function dayNum(k) { return num(calParts(k, cal()).d); }
export function fmtTime(hhmm) {
  if (!hhmm) return '';
  if (lang === 'fa') return num(hhmm);
  const [h, m] = hhmm.split(':').map(Number);
  const d = new Date(2000, 0, 1, h, m);
  return new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' }).format(d);
}
export function fmtDur(min) {
  min = Math.round(min || 0);
  const h = Math.floor(min / 60), m = min % 60;
  if (lang === 'fa') {
    if (!h) return num(m) + ' دقیقه';
    return num(h) + ' ساعت' + (m ? ' و ' + num(m) + ' دقیقه' : '');
  }
  if (!h) return m + 'm';
  return h + 'h' + (m ? ' ' + m + 'm' : '');
}
export function fmtDurShort(min) {
  min = Math.round(min || 0);
  const h = Math.floor(min / 60), m = min % 60;
  if (lang === 'fa') {
    // "۱س" is easy to misread as "اس" in Persian fonts, so hours use ۱:۳۰ style
    if (!h) return num(m) + ' دقیقه';
    return num(h + (m ? ':' + String(m).padStart(2, '0') : '')) + ' ساعت';
  }
  if (!h) return m + 'm';
  return h + 'h' + (m ? ' ' + m + 'm' : '');
}
export function fmtClock(sec) {
  sec = Math.max(0, Math.round(sec));
  return num(`${pad2(Math.floor(sec / 60))}:${pad2(sec % 60)}`);
}
const pad2 = n => String(n).padStart(2, '0');
export function fmtBytes(b) {
  if (b > 1e9) return num((b / 1e9).toFixed(1)) + ' GB';
  if (b > 1e6) return num((b / 1e6).toFixed(1)) + ' MB';
  return num(Math.round(b / 1e3)) + ' KB';
}
// direction of user-written text, so mixed fa/en lists render naturally
export function dirOf(s) { return /[\u0600-\u06FF]/.test(s || '') ? 'rtl' : 'ltr'; }
