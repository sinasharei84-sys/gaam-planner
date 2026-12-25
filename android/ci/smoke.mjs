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

(async () => {
  sh(`adb shell am start -W -n ${PKG}/.MainActivity`);
  await sleep(4000);
  let cdp = await connect();
  for (let i = 0; i < 40; i++) { if (await cdp.ev(`return !!(document.querySelector('#obGo') || document.querySelector('.today'))`)) break; await sleep(500); }
  check('app loads from bundled assets', await cdp.ev(`return location.href`).then(u => u.startsWith('https://appassets.androidplatform.net/www/')));
  check('bridge present', await cdp.ev(`return !!window.GaamAndroid && GaamAndroid.isApp()`));
  check('no service worker in app', await cdp.ev(`return !(await navigator.serviceWorker?.getRegistration?.())`));
  check('Vazirmatn font loads', await cdp.ev(`await document.fonts.ready; return [...document.fonts].some(f => f.status === 'loaded')`));

  // First run: English, light.
  await cdp.ev(`document.querySelector('#obGo')?.click()`, true); await sleep(600);
  await cdp.ev(`document.querySelector('.sheet [data-close]')?.click()`, true); await sleep(400);
  await cdp.ev(`const S = await import('./js/store.js'); await S.savePrefs({ lang: 'en', mode: 'light' });`); await sleep(800);
  for (const s of ['Monthly report !! @23:50', 'Gym ! @23:55', 'Buy bread', 'Read 20 pages']) await type(cdp, s);
  await cdp.ev(`const S = await import('./js/store.js'); await S.save('habits', [{ id: 'h1', name: 'Water', type: 'count', target: 8, order: 1, rem: '07:00', days: [], created: '2020-01-01', color: '#1c7ed6' }, { id: 'h2', name: 'Stretch', type: 'check', order: 2, days: [], created: '2020-01-01', color: '#ae3ec9' }]); const D = await import('./js/dates.js'); const hs = await S.habits(); await S.setHabit(hs.find(h => h.id === 'h2'), D.today(), 1);`).catch(e => console.log('habit seed:', e.message));
  await cdp.ev(`document.querySelectorAll('.task .chk')[2]?.click()`, true); await sleep(1800);
  const tasks = await cdp.ev(`return document.querySelectorAll('.task').length`);
  check('quick add creates tasks through the keyboard path', tasks >= 4, `tasks=${tasks}`);
  shot('app-en-light');

  sh(`adb shell am start -W -n ${PKG}/.WidgetPreview`); await sleep(1500);
  shot('widget-en-light');
  const widgetErr = sh(`adb shell uiautomator dump /sdcard/u.xml >/dev/null 2>&1; adb shell cat /sdcard/u.xml`);
  check('widget inflates (no error text)', !widgetErr.includes('WIDGET ERROR'), (widgetErr.match(/text="([^"]{3,})"/g) || []).slice(0, 6).join(' '));
  sh(`adb shell am start -W -n ${PKG}/.MainActivity`); await sleep(1200);

  // Reminders become system alarms.
  const alarms = sh(`adb shell dumpsys alarm | grep -c "${PKG}" || true`);
  check('reminders scheduled as system alarms', Number(alarms) >= 2, `alarm lines=${alarms}`);

  // Test notification through the alarm clock.
  await cdp.ev(`GaamAndroid.testNotif('Gaam test', 'It works')`);
  await sleep(9000);
  const notif = sh(`adb shell dumpsys notification --noredact | grep -A40 "pkg=${PKG}" | grep -m3 -E "android.title|android.text" || true`);
  check('notification shown', notif.includes('Gaam test'), notif.replace(/\s+/g, ' ').slice(0, 160));

  // Persian, dark.
  const a1 = await alive(cdp);
  check('page keeps drawing after returning from another screen', / raf=([6-9]|\d\d)/.test(a1) && a1.startsWith('visible'), a1);
  await cdp.ev(`const S = await import('./js/store.js'); await S.savePrefs({ lang: 'fa', mode: 'dark' });`); await sleep(1500);
  console.log('DIAG scheme after prefs:', await cdp.ev(`return document.documentElement.dataset.scheme + ' ' + document.documentElement.lang`), await alive(cdp));
  shot('app-fa-dark');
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

  const errs = errors;
  check('no JavaScript errors', errs.length === 0, errs.slice(0, 5).join(' || '));
  const fails = results.filter(r => r[0] === 'FAIL');
  console.log(`SUMMARY ${results.length - fails.length}/${results.length} passed`);
  process.exit(fails.length ? 1 : 0);
})().catch(e => { console.log('FAIL crashed', e.stack || e); process.exit(1); });
