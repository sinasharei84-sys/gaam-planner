// Emulator test for the Android app (run by .github/workflows/android-test.yml).
// Drives the app's WebView through the DevTools protocol (debug builds only), checks the widget,
// reminders, notification and the back button, and prints screenshots into the log as base64.
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const PKG = 'app.gaam.planner';
const sh = c => execSync(c, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const sleep = ms => new Promise(r => setTimeout(r, ms));
const results = [];
const errors = []; // JavaScript errors seen on any connection
const check = (name, ok, info = '') => { results.push([ok ? 'PASS' : 'FAIL', name, info]); console.log(ok ? 'PASS' : 'FAIL', name, info); };

function shot(name) {
  sh(`adb exec-out screencap -p > /tmp/${name}.png`);
  sh(`python3 android/ci/shrink.py /tmp/${name}.png /tmp/${name}.jpg`);
  const b = readFileSync(`/tmp/${name}.jpg`).toString('base64');
  for (let i = 0; i < b.length; i += 8000) console.log(`SHOT:${name}:${b.slice(i, i + 8000)}`);
  console.log(`SHOTEND:${name}`);
}

async function connect() {
  // After a restart the old process can linger for a moment: look the pid up again on every round.
  let target, pid = '';
  for (let round = 0; round < 4 && !target; round++) {
    pid = '';
    for (let i = 0; i < 30 && !pid; i++) { try { pid = sh(`adb shell pidof ${PKG}`); } catch { await sleep(1000); } }
    sh('adb forward --remove-all || true');
    try { sh(`adb forward tcp:9222 localabstract:webview_devtools_remote_${pid.split(' ').pop()}`); } catch { }
    for (let i = 0; i < 12 && !target; i++) {
      try { target = (await (await fetch('http://127.0.0.1:9222/json')).json()).find(t => t.type === 'page' && t.url.includes('appassets')); } catch { }
      if (!target) await sleep(1000);
    }
    if (!target) console.log(`connect: no page yet (round ${round + 1}, pid ${pid})`);
  }
  if (!target) {
    for (const c of ['adb devices', `adb shell ps -A | grep -iE "gaam|webview|sandboxed" || true`, `adb shell dumpsys activity activities | grep -E "topResumed|ResumedActivity|gaam" | head -8 || true`,
      'adb logcat -d -b crash | tail -40', `adb logcat -d -t 600 | grep -iE "gaam|ActivityManager|ActivityTaskManager|lmkd|lowmemory|AndroidRuntime|Render process|chromium|cr_" | tail -90`])
      try { console.log(`DIAG $ ${c}\n` + sh(c)); } catch (e) { console.log(`DIAG $ ${c} failed: ${String(e.message).slice(0, 300)}`); }
    throw new Error('WebView page not found');
  }
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0; const wait = new Map();
  ws.onmessage = ev => {
    const m = JSON.parse(ev.data);
    if (m.id && wait.has(m.id)) { wait.get(m.id)(m); wait.delete(m.id); }
    if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails?.exception?.description || m.params.exceptionDetails?.text);
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push(m.params.args.map(a => a.value ?? a.description).join(' '));
  };
  let closed = false;
  ws.onclose = () => { closed = true; for (const [, res] of wait) res({ result: { exceptionDetails: { text: 'DevTools connection closed (app left or WebView destroyed)' } } }); wait.clear(); };
  const send = (method, params = {}) => new Promise(res => { if (closed) return res({ result: { exceptionDetails: { text: 'DevTools connection closed' } } }); const i = ++id; wait.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
  const ev = async (expr, gesture = false) => {
    const r = await send('Runtime.evaluate', { expression: `(async () => { ${expr} })()`, awaitPromise: true, returnByValue: true, userGesture: gesture });
    if (r.result?.exceptionDetails) throw new Error(expr.slice(0, 80) + ' -> ' + (r.result.exceptionDetails.exception?.description || r.result.exceptionDetails.text));
    return r.result?.result?.value;
  };
  await send('Runtime.enable');
  return { send, ev, close: () => ws.close() };
}

async function type(cdp, text) {
  await cdp.ev(`const i = document.querySelector('#qaInput'); i.focus(); i.value = '';`, true);
  await cdp.send('Input.insertText', { text });
  await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' });
  await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
  await sleep(400);
}

// Is the page still drawing frames? (visibility + requestAnimationFrame ticks in 600 ms)
const alive = cdp => cdp.ev(`const s = performance.now(); let n = 0; await Promise.race([new Promise(r => { (function f() { n++; if (performance.now() - s < 600) requestAnimationFrame(f); else r(); })(); }), new Promise(r => setTimeout(r, 1500))]); return document.visibilityState + ' raf=' + n;`);
const kb = () => { try { return sh('adb shell dumpsys input_method | grep -m1 -o "mInputShown=[a-z]*"'); } catch { return '?'; } };
const back = () => sh('adb shell input keyevent 4');
const resumed = () => { try { return sh('adb shell dumpsys activity activities | grep -E "topResumedActivity|mResumedActivity"'); } catch { return ''; } };
const pidOf = () => { try { return sh(`adb shell pidof ${PKG}`); } catch { return ''; } };
const uiDump = () => { try { return sh('adb shell uiautomator dump /sdcard/u.xml >/dev/null 2>&1; adb shell cat /sdcard/u.xml'); } catch { return ''; } };
// centre of the first on-screen node whose attributes match re
const findNode = (xml, re) => {
  for (const n of xml.match(/<node [^>]*>/g) || []) if (re.test(n)) { const m = n.match(/bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/); if (m) return [(+m[1] + +m[3]) / 2, (+m[2] + +m[4]) / 2, +m[2]]; }
  return null;
};
async function tapNode(re, tries = 12) {
  for (let i = 0; i < tries; i++) { const p = findNode(uiDump(), re); if (p) { sh(`adb shell input tap ${p[0]} ${p[1]}`); return true; } await sleep(700); }
  return false;
}
const ALLOW = /resource-id="com\.android\.permissioncontroller:id\/permission_allow_button"/;
const DENY = /resource-id="com\.android\.permissioncontroller:id\/permission_deny(_and_dont_ask_again)?_button"/;
const status = cdp => cdp.ev(`return JSON.parse(GaamAndroid.notifStatus())`);
// the app's reminder notification channels as Android stores them (one line each, deleted ones too)
const channels = () => { try { return sh(`adb shell dumpsys notification | grep -E "mId='reminders" || true`); } catch { return ''; } };
const channelOf = (dump, id) => dump.split('\n').find(l => l.includes(`mId='${id}'`)) || '';
const soundOk = (line, tune) => line.includes(`mSound=android.resource://${PKG}/raw/${tune}`) && line.includes('USAGE_NOTIFICATION_EVENT') && line.includes('mDeleted=false') && line.includes('mImportance=4');
// tap a page element with a real finger (adb input), through the whole Android touch pipeline
async function tapEl(cdp, sel) {
  const g = await cdp.ev(`const r = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, dpr: devicePixelRatio }`);
  const wv = findNode(uiDump(), /class="android\.webkit\.WebView"/);
  sh(`adb shell input tap ${Math.round(g.x * g.dpr)} ${Math.round((wv ? wv[2] : 0) + g.y * g.dpr)}`);
}
const health = cdp => cdp.ev(`const b = document.querySelector('.thealth'); return b && !b.hidden ? b.textContent.trim() : ''`);

(async () => {
  sh(`adb shell am start -W -n ${PKG}/.MainActivity`);
  await sleep(4000);
  let cdp = await connect();
  for (let i = 0; i < 40; i++) { if (await cdp.ev(`return !!(document.querySelector('#obGo') || document.querySelector('.today'))`)) break; await sleep(500); }
  check('app loads from bundled assets', await cdp.ev(`return location.href`).then(u => u.startsWith('https://appassets.androidplatform.net/www/')));
  check('bridge present', await cdp.ev(`return !!window.GaamAndroid && GaamAndroid.isApp()`));
  const ch0 = channels();
  console.log('DIAG reminder channels at start:\n' + ch0);
  check('reminder channel rings with the Gaam tune, as a reminder sound', soundOk(channelOf(ch0, 'reminders_gaam'), 'gaam') && /mVibration=\[0, 90, 50, 90, 50, 220\]/.test(ch0), channelOf(ch0, 'reminders_gaam').replace(/\s+/g, ' ').slice(0, 260));
  check('no service worker in app', await cdp.ev(`return !(await navigator.serviceWorker?.getRegistration?.())`));
  check('Vazirmatn font loads', await cdp.ev(`await document.fonts.ready; return [...document.fonts].some(f => f.status === 'loaded')`));

  // First run: English, light.
  await cdp.ev(`document.querySelector('#obGo')?.click()`, true); await sleep(600);
  await cdp.ev(`document.querySelector('.sheet [data-close]')?.click()`, true); await sleep(400);
  await cdp.ev(`const S = await import('./js/store.js'); await S.savePrefs({ lang: 'en', mode: 'light' });`); await sleep(800);
  // Reminders with a fresh install: notifications are not allowed yet (installed without -g, like a real phone).
  const st0 = await status(cdp);
  check('fresh install: notifications not allowed yet', st0.notif === false && st0.canAsk === true, JSON.stringify(st0));
  await cdp.ev(`import('./js/timepicker.js').then(m => { window.__pick = m.pickTime({}); })`, true); await sleep(900);
  const devTime = sh('adb shell date +%H:%M'); // device clock, same zone as the page
  const wheelTime = await cdp.ev(`return [...document.querySelectorAll('.tpick .wheel')].map(w => w.getAttribute('aria-valuenow'))`);
  const toMin = hm => { const [h, m] = hm.split(':').map(Number); return h * 60 + m; };
  const h24 = (+wheelTime[0] + (wheelTime[2] === '1' ? 12 : 0)) % 24, pickMin = h24 * 60 + +wheelTime[1];
  check('time picker opens at the current time', Math.abs(pickMin - toMin(devTime)) <= 1 || Math.abs(pickMin - toMin(devTime)) >= 1439, `device ${devTime}, wheels ${wheelTime.join(':')}`);
  const warn0 = await health(cdp);
  check('picker says notifications are off, with a fix button', /Notifications are off/.test(warn0), warn0);
  // a real finger swipe on the minute wheel (adb input, through the whole Android touch pipeline)
  const geo = await cdp.ev(`const r = document.querySelector('[data-c=m] .wheel').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, dpr: devicePixelRatio }`);
  const wv = findNode(uiDump(), /class="android\.webkit\.WebView"/);
  const top = wv ? wv[2] : 0, X = Math.round(geo.x * geo.dpr), Y = Math.round(top + geo.y * geo.dpr), R = Math.round(52 * geo.dpr);
  const m0 = await cdp.ev(`return +document.querySelector('[data-c=m] .wheel').getAttribute('aria-valuenow')`);
  sh(`adb shell input swipe ${X} ${Y + R} ${X} ${Y - 2 * R} 600`); await sleep(1500);
  let m1 = await cdp.ev(`return +document.querySelector('[data-c=m] .wheel').getAttribute('aria-valuenow')`), tries = `minute ${m0} -> ${m1}`;
  // adb's injected swipe sometimes loses most of its movement on the emulator: once more, slower
  if (m1 === m0) { sh(`adb shell input swipe ${X} ${Y + R} ${X} ${Y - 2 * R} 1200`); await sleep(1500); m1 = await cdp.ev(`return +document.querySelector('[data-c=m] .wheel').getAttribute('aria-valuenow')`); tries += ` (again, slower: -> ${m1})`; }
  check('finger swipe turns the minute wheel', m1 !== m0, tries);
  shot('picker-en-light');
  // "Turn on" -> system dialog -> Don't allow (what happens when someone dismisses it) ...
  await cdp.ev(`document.querySelector('.thealth [data-fix=notif]').click()`, true);
  const denied = await tapNode(DENY); await sleep(1200);
  const st1 = await status(cdp);
  check('after "Don\'t allow" the picker still offers to turn notifications on', denied && st1.notif === false && /Notifications are off/.test(await health(cdp)), JSON.stringify(st1));
  // ... then "Turn on" again shows the dialog a second time -> Allow
  await cdp.ev(`document.querySelector('.thealth [data-fix=notif]').click()`, true);
  const allowed = await tapNode(ALLOW); await sleep(1500);
  const st2 = await status(cdp);
  const warn2 = await health(cdp);
  check('second "Turn on" asks again; after Allow the warning goes away', allowed && st2.notif === true && !/Notifications are off/.test(warn2), JSON.stringify(st2) + ' | ' + warn2);
  await cdp.ev(`document.querySelector('.sheet:not(.closing) [data-close]')?.click()`, true); await sleep(500);

  for (const s of ['Monthly report !! @23:50', 'Gym ! @23:55', 'Buy bread', 'Read 20 pages']) await type(cdp, s);
  await cdp.ev(`const S = await import('./js/store.js'); await S.save('habits', [{ id: 'h1', name: 'Water', type: 'count', target: 8, order: 1, rem: '07:00', days: [], created: '2020-01-01', color: '#1c7ed6' }, { id: 'h2', name: 'Stretch', type: 'check', order: 2, days: [], created: '2020-01-01', color: '#ae3ec9' }]); const D = await import('./js/dates.js'); const hs = await S.habits(); await S.setHabit(hs.find(h => h.id === 'h2'), D.today(), 1);`).catch(e => console.log('habit seed:', e.message));
  await cdp.ev(`document.querySelectorAll('.task .chk')[2]?.click()`, true); await sleep(1800);
  const tasks = await cdp.ev(`return document.querySelectorAll('.task').length`);
  check('quick add creates tasks through the keyboard path', tasks >= 4, `tasks=${tasks}`);
  // Reorder with a real finger: press and hold the last open task, drag it to the top of the list, let go.
  {
    const names = `return [...document.querySelectorAll('[data-list=rest] .task')].filter(t => t.querySelector('.grip')).map(t => t.querySelector('.tt').textContent)`;
    const before = await cdp.ev(names);
    await cdp.ev(`document.activeElement?.blur(); document.querySelector('[data-list=rest]')?.scrollIntoView({ block: 'center' })`); await sleep(900);
    const g = await cdp.ev(`const ts = [...document.querySelectorAll('[data-list=rest] .task')].filter(t => t.querySelector('.grip')); if (ts.length < 2) return null;
      const a = ts[ts.length - 1].querySelector('.tb').getBoundingClientRect(), b = ts[0].getBoundingClientRect(); return { x: a.left + 40, y: a.top + a.height / 2, y2: b.top + 8, dpr: devicePixelRatio }`);
    let lifted = false, after = before;
    if (g) {
      const wv = findNode(uiDump(), /class="android\.webkit\.WebView"/), top = wv ? wv[2] : 0;
      const X = Math.round(g.x * g.dpr), Y = Math.round(top + g.y * g.dpr), Y2 = Math.round(top + g.y2 * g.dpr);
      sh(`adb shell input motionevent DOWN ${X} ${Y}`); await sleep(800);
      lifted = await cdp.ev(`return !!document.querySelector('.task.dragging')`);
      for (let i = 1; i <= 6; i++) { sh(`adb shell input motionevent MOVE ${X} ${Math.round(Y + (Y2 - Y) * i / 6)}`); await sleep(30); }
      sh(`adb shell input motionevent UP ${X} ${Y2}`); await sleep(1600);
      after = await cdp.ev(names);
    }
    const opened = await cdp.ev(`return !!document.querySelector('#edTitle')`);
    check('reorder with a finger: hold a task, drag it to the top, let go', g && lifted && after[0] === before[before.length - 1] && after.length === before.length && !opened,
      `lifted=${lifted} ${JSON.stringify(before)} -> ${JSON.stringify(after)} editor=${opened}`);
  }
  shot('app-en-light');

  sh(`adb shell am start -W -n ${PKG}/.WidgetPreview`); await sleep(1500);
  shot('widget-en-light');
  const widgetErr = sh(`adb shell uiautomator dump /sdcard/u.xml >/dev/null 2>&1; adb shell cat /sdcard/u.xml`);
  check('widget inflates (no error text)', !widgetErr.includes('WIDGET ERROR'), (widgetErr.match(/text="([^"]{3,})"/g) || []).slice(0, 6).join(' '));
  sh(`adb shell am start -W -n ${PKG}/.MainActivity`); await sleep(1200);

  // Reminders become system alarms.
  const alarms = sh(`adb shell dumpsys alarm | grep -c "${PKG}" || true`);
  check('reminders scheduled as system alarms', Number(alarms) >= 2, `alarm lines=${alarms}`);

  // Test reminder with the app closed: schedule (10 s), leave with Home, kill the app's process, wait.
  await cdp.ev(`GaamAndroid.testNotif('Gaam test', 'It works')`);
  await sleep(800);
  cdp.close();
  sh('adb shell input keyevent 3'); await sleep(1200);
  // End the process the way Android does for a closed app in the background (not "Force stop", which
  // would also cancel its alarms): as the app's own user (the test build is debuggable), then check it's gone.
  const livePid = pidOf();
  try { sh(`adb shell am kill ${PKG}`); } catch { }
  await sleep(800);
  if (pidOf()) for (const pid of pidOf().split(/\s+/)) { try { sh(`adb shell run-as ${PKG} kill -9 ${pid}`); } catch (e) { console.log('kill:', String(e.message).slice(0, 120)); } }
  await sleep(1200);
  const deadPid = pidOf();
  console.log('DIAG process before/after kill:', livePid, '->', deadPid || '(none)');
  const alarmsAfterKill = sh(`adb shell dumpsys alarm | grep -c "${PKG}" || true`);
  check('app process is gone (app closed)', deadPid === '', `pid="${deadPid}" alarm lines=${alarmsAfterKill}`);
  check('reminders stay scheduled with the app closed', Number(alarmsAfterKill) >= 2, `alarm lines=${alarmsAfterKill}`);
  await sleep(12000);
  const notif = sh(`adb shell dumpsys notification --noredact | grep -A40 "pkg=${PKG}" | grep -m3 -E "android.title|android.text" || true`);
  check('reminder notification arrives while the app is closed', notif.includes('Gaam test'), notif.replace(/\s+/g, ' ').slice(0, 160));
  // ... and it rang: Android's notification service played the channel's sound for it
  const fx = sh(`adb shell dumpsys notification | grep -E "mSoundNotificationKey|mVibrateNotificationKey" || true`);
  const rec = sh(`adb shell dumpsys notification --noredact | grep -m1 -oE "channel=reminders_[a-z]+[^)]*category=[a-z]+" || true`);
  check('the closed-app reminder rang with the Gaam tune', fx.includes(`|${PKG}|`) && /channel=reminders_gaam/.test(rec) && /category=reminder/.test(rec), (fx + ' | ' + rec).replace(/\s+/g, ' ').slice(0, 260));
  shot('notification-closed-app');
  sh(`adb shell am start -W -n ${PKG}/.MainActivity`); await sleep(3500);
  cdp = await connect();
  for (let i = 0; i < 40; i++) { if (await cdp.ev(`return !!document.querySelector('.today')`)) break; await sleep(500); }

  // Persian, dark.
  const a1 = await alive(cdp);
  check('page keeps drawing after returning from another screen', / raf=([6-9]|\d\d)/.test(a1) && a1.startsWith('visible'), a1);
  await cdp.ev(`const S = await import('./js/store.js'); await S.savePrefs({ lang: 'fa', mode: 'dark' });`); await sleep(1500);
  console.log('DIAG scheme after prefs:', await cdp.ev(`return document.documentElement.dataset.scheme + ' ' + document.documentElement.lang`), await alive(cdp));
  shot('app-fa-dark');
  await cdp.ev(`import('./js/timepicker.js').then(m => { m.pickTime({ value: '07:30' }); })`, true); await sleep(900);
  check('Persian picker shows the set time', await cdp.ev(`return [...document.querySelectorAll('.tpick .wheel')].map(w => w.getAttribute('aria-valuetext')).join(':')`) === '۷:۳۰');
  const sheetState = () => cdp.ev(`const s = document.querySelector('.sheet:not(.closing)'), c = document.querySelector('.scrim:not(.closing)'); if (!s) return 'no sheet';
    const t0 = document.timeline.currentTime; await new Promise(r => setTimeout(r, 400)); const t1 = document.timeline.currentTime;
    const r = s.getBoundingClientRect(), cs = getComputedStyle(s);
    return JSON.stringify({ onScreen: r.top < innerHeight - 60 && (!c || +getComputedStyle(c).opacity > 0.5), top: Math.round(r.top), vh: innerHeight, tf: cs.transform, scrimOp: c && getComputedStyle(c).opacity,
      anims: document.getAnimations().map(a => a.animationName + ':' + a.playState + '@' + Math.round(a.currentTime)), timeline: [Math.round(t0), Math.round(t1)],
      nav: performance.getEntriesByType('navigation')[0]?.type, vis: document.visibilityState, focus: document.hasFocus() })`);
  const ps = await sheetState();
  console.log('DIAG picker sheet state:', ps);
  check('Persian picker is on screen (sheet slid in)', ps.includes('"onScreen":true'), ps.slice(0, 200));
  // what's really on the screen: compare with the shot before the picker opened (retry to tell "slow" from "never")
  const screenDiff = () => Number(sh(`python3 -c "from PIL import Image, ImageChops, ImageStat; a=Image.open('/tmp/app-fa-dark.png').convert('L'); b=Image.open('/tmp/picker-fa-dark.png').convert('L'); print(round(ImageStat.Stat(ImageChops.difference(a,b)).mean[0],2))"`));
  const tShot = Date.now();
  shot('picker-fa-dark');
  let dpx = screenDiff();
  for (let i = 0; i < 6 && dpx < 4; i++) { await sleep(1000); shot('picker-fa-dark'); dpx = screenDiff(); }
  check('Persian picker visible on the real screen', dpx >= 4, `mean pixel change ${dpx}, after ${Date.now() - tShot} ms`);
  back(); await sleep(700);
  // Reminder sound: Settings -> Reminder sound -> tap "Chime" with a finger: the channel changes and the preview plays.
  await cdp.ev(`document.querySelector('[data-act=settings]').click()`, true); await sleep(900);
  await cdp.ev(`document.querySelector('[data-x=sound]').scrollIntoView({ block: 'center' })`); await sleep(400);
  await tapEl(cdp, '[data-x=sound]'); await sleep(1000);
  const uid = (sh(`adb shell pm list packages -U ${PKG}`).match(/uid:(\d+)/) || [])[1];
  await tapEl(cdp, '.sndopt input[value=chime]'); await sleep(1500);
  const stS = await status(cdp), chS = channels();
  console.log('DIAG reminder channels after choosing Chime:\n' + chS);
  check('choosing Chime moves reminders to a Chime channel', stS.sound === 'chime' && stS.ch === 'ok' && soundOk(channelOf(chS, 'reminders_chime'), 'chime') && channelOf(chS, 'reminders_gaam').includes('mDeleted=true'),
    JSON.stringify(stS) + ' | ' + channelOf(chS, 'reminders_chime').replace(/\s+/g, ' ').slice(0, 200));
  const played = sh(`adb shell dumpsys audio | grep -E "${uid}" | grep -m3 "USAGE_NOTIFICATION_EVENT" || true`);
  check('tapping a sound plays its preview (a player in the app at notification-event usage)', !!uid && played.length > 0, played.replace(/\s+/g, ' ').slice(0, 240));
  check('picker shows Chime chosen', await cdp.ev(`return document.querySelector('.sndopt.on input')?.value`) === 'chime');
  shot('sound-picker-fa-dark');
  await cdp.ev(`document.querySelector('.sndopt input[value=gaam]').click()`, true); await sleep(1200);
  const chB = channels();
  check('back to Gaam: its channel returns, Chime\'s is removed', (await status(cdp)).sound === 'gaam' && soundOk(channelOf(chB, 'reminders_gaam'), 'gaam') && channelOf(chB, 'reminders_chime').includes('mDeleted=true'), chB.replace(/\s+/g, ' ').slice(0, 200));
  back(); await sleep(700); back(); await sleep(700);

  // ---------- Alarm reminders: ring over the lock screen until turned off or snoozed ----------
  const stA = await status(cdp);
  console.log('DIAG alarm status:', JSON.stringify(stA));
  const chA = sh(`adb shell dumpsys notification | grep -E "mId='alarms'" || true`);
  check('alarm channel: pops up, silent itself (the alarm plays its own looping sound)', /mImportance=4/.test(chA) && /mSound=null/.test(chA) && !/mDeleted=true/.test(chA), chA.replace(/\s+/g, ' ').slice(0, 220));
  check('alarms may open on the lock screen (full-screen permission)', stA.fsi === true, 'fsi=' + stA.fsi + ' avol=' + stA.avol);
  // a task set to ring as an alarm reaches the phone as an alarm clock
  await cdp.ev(`const S = await import('./js/store.js'); const D = await import('./js/dates.js'); const t = (await S.getDay(D.today())).find(x => x.title.startsWith('Gym')); await S.updateTask(t, { alarm: true });`); await sleep(2500);
  const prefsXml = (() => { try { return sh(`adb shell run-as ${PKG} cat shared_prefs/gaam.xml`); } catch { return ''; } })();
  const remJson = (prefsXml.match(/<string name="reminders">([^<]*)<\/string>/) || [])[1] || '';
  const remList = (() => { try { return JSON.parse(remJson.replace(/&quot;/g, '"').replace(/&amp;/g, '&')); } catch { return []; } })();
  const gymR = remList.find(r => r.title && r.title.startsWith('Gym'));
  console.log('DIAG next alarm clock:', sh(`adb shell dumpsys alarm | grep -A3 -i "next alarm clock" | head -6 || true`).replace(/\s+/g, ' '));
  check('a task set as an alarm is handed to the phone as an alarm', gymR && gymR.alarm === true && remList.some(r => r.alarm === false), JSON.stringify(remList.slice(0, 3)).slice(0, 220));
  const tapText = async (re, tries = 10) => { for (let i = 0; i < tries; i++) { const n = findNode(uiDump(), re); if (n) { sh(`adb shell input tap ${n[0]} ${n[1]}`); return true; } await sleep(700); } return false; };
  const alarmPlaying = () => sh(`adb shell dumpsys audio | grep -E "u/pid:${uid}" | grep "USAGE_ALARM" | grep -c "state:started" || true`);
  const svc = () => sh(`adb shell dumpsys activity services ${PKG}/.AlarmService | grep -c "ServiceRecord" || true`);
  const alarmNotif = () => sh(`adb shell dumpsys notification --noredact | grep -E "channel=alarms" | head -3 || true`);

  // 1) phone asleep and locked: the test alarm wakes it and rings over the lock screen; Snooze
  await cdp.ev(`GaamAndroid.setTestRingMs(16000)`);
  await cdp.ev(`GaamAndroid.testAlarm('ورزش صبح', '')`);
  sh('adb shell input keyevent KEYCODE_SLEEP'); await sleep(2500);
  const asleep = sh('adb shell dumpsys power | grep -m1 -oE "mWakefulness=[A-Za-z]+" || true');
  await sleep(10500);
  const wake = sh('adb shell dumpsys power | grep -m1 -oE "mWakefulness=[A-Za-z]+" || true');
  const kg = sh('adb shell dumpsys window | grep -m1 -oE "(mKeyguardShowing|isKeyguardShowing|mShowingLockscreen)=(true|false)" || true');
  const topA = resumed();
  check('alarm wakes the phone and shows its ringing screen over the lock screen', /Asleep|Dozing/.test(asleep) && /Awake/.test(wake) && topA.includes('AlarmActivity'), `${asleep} -> ${wake} | ${kg} | ${topA.replace(/\s+/g, ' ').slice(0, 160)}`);
  const pl = alarmPlaying();
  check('the alarm sound is playing on the alarm volume', Number(pl) >= 1, 'players=' + pl);
  const an = alarmNotif();
  check('alarm notification: alarm category, ongoing, from the ringing service', /channel=alarms/.test(an) && /category=alarm/.test(an) && Number(svc()) >= 1, an.replace(/\s+/g, ' ').slice(0, 240));
  console.log('DIAG vibration:', sh(`adb shell dumpsys vibrator_manager | grep -m3 -iE "usage=ALARM|ALARM" || true`).replace(/\s+/g, ' ').slice(0, 200));
  shot('alarm-lock-fa-dark');
  const snoozed = await tapText(/text="۱۰ دقیقه دیگه"/);
  await sleep(1800);
  const prefs2 = (() => { try { return sh(`adb shell run-as ${PKG} cat shared_prefs/gaam.xml`); } catch { return ''; } })();
  check('snooze: quiet, screen closes, rings again in 10 minutes', snoozed && Number(alarmPlaying()) === 0 && Number(svc()) === 0 && !resumed().includes('AlarmActivity') && /z:testalarm/.test(prefs2) && !alarmNotif(),
    `tapped=${snoozed} players=${alarmPlaying()} svc=${svc()} snoozeSaved=${/z:testalarm/.test(prefs2)}`);

  // 2) app open: the ringing screen opens right away; Turn off
  try { sh('adb shell wm dismiss-keyguard'); } catch { }
  await sleep(800);
  sh(`adb shell am start -W -n ${PKG}/.MainActivity`); await sleep(1500);
  await cdp.ev(`GaamAndroid.testAlarm('ورزش صبح', '')`);
  await sleep(12500);
  check('app open: the alarm screen opens on top', resumed().includes('AlarmActivity') && Number(alarmPlaying()) >= 1, resumed().replace(/\s+/g, ' ').slice(0, 140));
  const off = await tapText(/text="خاموش کن"/);
  await sleep(1500);
  check('turn off: quiet, screen and notification gone, back in the app', off && Number(alarmPlaying()) === 0 && Number(svc()) === 0 && !alarmNotif() && resumed().includes('MainActivity'), `tapped=${off} players=${alarmPlaying()} top=${resumed().replace(/\s+/g, ' ').slice(0, 100)}`);

  // 3) nobody answers: it goes quiet by itself and leaves a "missed" notification (test builds: 16 s instead of 5 min)
  await cdp.ev(`GaamAndroid.testAlarm('ورزش صبح', '')`);
  sh('adb shell input keyevent 3'); await sleep(12000);
  const ringing3 = Number(alarmPlaying()) >= 1;
  await sleep(18000);
  const missed = sh(`adb shell dumpsys notification --noredact | grep -A50 "pkg=${PKG}" | grep -m4 -E "android.title|android.text" || true`);
  check('unanswered alarm goes quiet and is left as "missed"', ringing3 && Number(alarmPlaying()) === 0 && Number(svc()) === 0 && missed.includes('آلارم بی‌جواب موند'), `rang=${ringing3} ${missed.replace(/\s+/g, ' ').slice(0, 200)}`);
  sh(`adb shell am start -W -n ${PKG}/.MainActivity`); await sleep(1500);

  // Leave with Home and come back the way a person does, then check again.
  sh('adb shell input keyevent 3'); await sleep(1500);
  sh(`adb shell monkey -p ${PKG} -c android.intent.category.LAUNCHER 1 >/dev/null 2>&1 || adb shell am start -n ${PKG}/.MainActivity`); await sleep(2000);
  const a2 = await alive(cdp);
  check('page draws after Home and reopen', / raf=([6-9]|\d\d)/.test(a2) && a2.startsWith('visible'), a2);
  await cdp.ev(`document.querySelector('nav.tabs a[data-r=habits]').click()`, true); await sleep(1200);
  shot('after-home-habits');
  await cdp.ev(`document.querySelector('nav.tabs a[data-r=today]').click()`, true); await sleep(800);
  sh(`adb shell am start -W -n ${PKG}/.WidgetPreview`); await sleep(1500);
  shot('widget-fa-dark');
  sh(`adb shell am start -W -n ${PKG}/.MainActivity`); await sleep(1200);

  // Data survives a full restart (IndexedDB on the app origin).
  cdp.close();
  sh(`adb shell am force-stop ${PKG}`); await sleep(800);
  sh(`adb shell am start -W -n ${PKG}/.MainActivity`); await sleep(4000);
  cdp = await connect();
  for (let i = 0; i < 40; i++) { if (await cdp.ev(`return !!document.querySelector('.today')`)) break; await sleep(500); }
  const kept = await cdp.ev(`return document.querySelectorAll('.task').length`);
  check('data kept after restart', kept === tasks, `tasks=${kept}`);

  // Back button: closes a sheet first, then Calendar -> Today -> "press again" toast -> leaves the app.
  await cdp.ev(`document.querySelector('[data-act=notes]').click()`, true); await sleep(700);
  back(); await sleep(900);
  check('back closes an open sheet first', await cdp.ev(`return document.querySelectorAll('.sheet:not(.closing)').length === 0`) && resumed().includes(PKG));
  await cdp.ev(`document.querySelector('nav.tabs a[data-r=calendar]').click()`, true); await sleep(800);
  back(); await sleep(900);
  check('back from Calendar returns to Today', await cdp.ev(`return !!document.querySelector('.today')`), await cdp.ev(`return location.hash`));
  back(); await sleep(500);
  const toastTxt = await cdp.ev(`return [...document.querySelectorAll('.toast')].map(t => t.textContent).join(' | ')`);
  check('first back on Today asks to press again', /برای خروج|again/i.test(toastTxt), toastTxt);
  check('app still in front after first back', resumed().includes(PKG));
  back(); await sleep(1500);
  check('second back leaves the app', !resumed().includes(PKG), resumed().replace(/\s+/g, ' ').slice(0, 140));

  // Widget + button opens quick add.
  console.log('DIAG widget add start:', sh(`adb shell am start -W -n ${PKG}/.MainActivity --es action add`).replace(/\s+/g, ' ')); await sleep(2500);
  try { cdp.close(); } catch { }
  cdp = await connect();
  const focused = await cdp.ev(`return document.activeElement?.id || ''`);
  check('widget + opens quick add', focused === 'qaInput', focused + ' keyboard ' + kb() + ' ' + await alive(cdp));
  shot('quick-add');

  // Notes: the small icon next to search opens them; write one and see it listed.
  await cdp.ev(`document.querySelector('[data-act=notes]').click()`, true); await sleep(800);
  await cdp.ev(`document.querySelector('#nNew').focus()`, true);
  await cdp.send('Input.insertText', { text: 'یادداشت آزمایشی\nخط دوم' });
  await cdp.ev(`document.querySelector('.ncompose button[type=submit]').click()`, true); await sleep(800);
  const nt = await cdp.ev(`return [...document.querySelectorAll('.note b')].map(b => b.textContent).join(' | ')`);
  check('notes: write and list', nt.includes('یادداشت آزمایشی'), nt);
  shot('notes');
  // delete right from the list: a real finger swipe to the left, then Undo brings it back
  const nid = await cdp.ev(`return [...document.querySelectorAll('#nList .nrow')].find(r => r.textContent.includes('یادداشت آزمایشی'))?.dataset.row || ''`);
  const ng = await cdp.ev(`const r = document.querySelector('#nList [data-row="${nid}"] .nin').getBoundingClientRect(); return { x: r.left + r.width * 0.75, y: r.top + r.height / 2, dpr: devicePixelRatio, w: r.width }`);
  const nwv = findNode(uiDump(), /class="android\.webkit\.WebView"/);
  const nx = Math.round(ng.x * ng.dpr), ny = Math.round((nwv ? nwv[2] : 0) + ng.y * ng.dpr);
  sh(`adb shell input swipe ${nx} ${ny} ${Math.round(nx - ng.w * 0.6 * ng.dpr)} ${ny} 350`); await sleep(1400);
  const noteLeft = async () => cdp.ev(`return (await (await import('./js/store.js')).notes()).some(n => n.id === '${nid}')`);
  const goneAfterSwipe = !(await noteLeft()), nToast = await cdp.ev(`return document.querySelector('.toast')?.textContent || ''`);
  await cdp.ev(`document.querySelector('.toast button')?.click()`, true); await sleep(900);
  check('notes: swipe left deletes, Undo restores', nid && goneAfterSwipe && await noteLeft(), `id=${nid} gone=${goneAfterSwipe} toast=${nToast}`);

  const errs = errors;
  check('no JavaScript errors', errs.length === 0, errs.slice(0, 5).join(' || '));
  const fails = results.filter(r => r[0] === 'FAIL');
  console.log(`SUMMARY ${results.length - fails.length}/${results.length} passed`);
  process.exit(fails.length ? 1 : 0);
})().catch(e => { console.log('FAIL crashed', e.stack || e); process.exit(1); });
