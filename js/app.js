// App shell: boot, theme, routing, live refresh, save-error banner, reminders, service worker.
import * as S from './store.js';
import { setLang, setDigits, setCalendar, t, getLang, num, fmtTime } from './i18n.js';
import { setDayStart, today } from './dates.js';
import { $, $$, esc, icon, toast, haptic, closeAllSheets, closeTopSheet, setRootBack, sheetCount } from './ui.js';
import { renderToday, unmountQuickAdd, view as todayView, openRitual } from './today.js';
import { renderCalendar } from './calendar.js';
import { renderHabits } from './habits.js';
import { renderFocus, tick, paintClock, loadTimer, isRunning, setPendingTask } from './focus.js';
import { renderStats } from './stats.js';
import { openSettings, openSync, onboarding, syncLabel } from './settings.js';
import * as Sync from './sync.js';
import { startReminders, snoozeAlarm } from './reminders.js';
import { alertSound, ringAlarm } from './sound.js';
import { isApp, startNative, setBars, showKeyboard, flushNative } from './native.js';

const app = $('#app');
const ROUTES = { today: renderToday, calendar: renderCalendar, habits: renderHabits, focus: renderFocus, stats: renderStats };
let route = 'today';
let installEvt = null;
let rendering = false, again = false;

function applyTheme() {
  const p = S.prefs, r = document.documentElement;
  setLang(p.lang); setDigits(p.digits); setCalendar(p.cal); setDayStart(p.dayStart);
  r.lang = p.lang; r.dir = p.lang === 'fa' ? 'rtl' : 'ltr';
  const dark = p.mode === 'dark' || p.mode === 'black' || (p.mode === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
  r.dataset.scheme = dark ? 'dark' : 'light';
  if (p.mode === 'black') r.setAttribute('data-black', ''); else r.removeAttribute('data-black');
  r.dataset.palette = p.palette; r.dataset.fs = p.fontSize;
  requestAnimationFrame(() => { const bg = getComputedStyle(document.body).backgroundColor; $('meta[name=theme-color]')?.setAttribute('content', bg); setBars(bg, dark); });
  document.title = t('appName');
  try { localStorage.setItem('gaamTheme', JSON.stringify({ lang: p.lang, scheme: r.dataset.scheme, palette: p.palette, fs: p.fontSize, black: p.mode === 'black' })); } catch {}
  drawNav();
}
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { applyTheme(); });

function drawNav() {
  const nav = $('nav.tabs');
  nav.setAttribute('aria-label', t('mainNav'));
  const items = [['today', 'home', 'navToday'], ['calendar', 'calendar', 'navCalendar'], ['habits', 'leaf', 'navHabits'], ['focus', 'hourglass', 'navFocus'], ['stats', 'chart', 'navStats']];
  nav.innerHTML = `<div class="in">${items.map(([r, ic, l]) => `<a href="#${r}" data-r="${r}" ${route === r ? 'aria-current="page"' : ''}><span class="pill">${icon(ic)}</span>${esc(t(l))}${r === 'focus' && isRunning() ? '<span class="badge" aria-hidden="true"></span>' : ''}</a>`).join('')}</div>`;
}

function syncDot() {
  const st = Sync.state;
  const cls = { synced: 'ok', syncing: 'busy', connecting: 'busy', error: 'err', offline: 'off', signedout: 'off', local: 'local' }[st.status] || 'local';
  return `<button class="iconbtn" data-sync aria-label="${esc(t('syncStatus', { s: syncLabel(st) + (st.pending ? ' · ' + t('syncPending', { n: num(st.pending) }) : '') }))}">${icon('cloud')}<span class="dot ${cls}"></span></button>`;
}

async function render() {
  if (rendering) { again = true; return; }
  rendering = true;
  try {
    const y = scrollY;
    const keepFocus = document.activeElement?.id;
    if (route !== 'today') unmountQuickAdd();
    const before = snapRects();
    await ROUTES[route](app, { syncDot: syncDot() });
    drawNav();
    const sec = app.querySelector('.view');
    if (lastRoute !== route) { sec?.classList.add('enter'); lastRoute = route; }
    else flip(before);
    if (keepFocus) document.getElementById(keepFocus)?.focus?.({ preventScroll: true });
    if (Math.abs(scrollY - y) > 2) scrollTo(0, y);
  } catch (e) { console.error(e); }
  finally {
    rendering = false;
    if (again) { again = false; render(); }
  }
}

// FLIP: items that moved (completed, reordered, synced) glide to their new place instead of jumping
let lastRoute = null;
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
function snapRects() {
  const m = new Map();
  if (reduced.matches) return m;
  for (const e of app.querySelectorAll('[data-id]')) m.set(e.dataset.id, e.getBoundingClientRect().top);
  return m;
}
function flip(before) {
  if (!before.size) return;
  for (const e of app.querySelectorAll('[data-id]')) {
    const top = before.get(e.dataset.id);
    if (top == null) { e.animate([{ opacity: 0, transform: 'scale(.97)' }, { opacity: 1, transform: 'none' }], { duration: 260, easing: 'cubic-bezier(.2,.8,.2,1)' }); continue; }
    const dy = top - e.getBoundingClientRect().top;
    if (Math.abs(dy) > 2) e.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: 320, easing: 'cubic-bezier(.2,.8,.2,1)' });
  }
}

function go(r, opts = {}) {
  if (!ROUTES[r]) r = 'today';
  if (opts.taskId) setPendingTask(opts.taskId);
  if (r === route && !opts.taskId) { if (opts.force) { render(); return; } if (r === 'today' && todayView.day !== today()) { todayView.day = today(); render(); } return; }
  route = r;
  if (location.hash !== '#' + r) try { history.replaceState(history.state, '', '#' + r); } catch {}
  scrollTo(0, 0);
  haptic(5);
  render();
}

// debounce renders caused by data changes (local or live from another device/tab)
let rt = null;
let holdUntil = 0, waiting = false;
const soon = () => { waiting = true; clearTimeout(rt); rt = setTimeout(() => { waiting = false; render(); }, Math.max(60, holdUntil - Date.now())); };
// hold(ms): let an animation finish before the screen is redrawn (hold(0) lets a waiting redraw through now)
const hold = ms => { holdUntil = Date.now() + ms; if (waiting) soon(); };

// save failures must never be silent
let bannerOn = false;
function saveErrorBanner(msg) {
  if (bannerOn) return; bannerOn = true;
  const b = document.createElement('div');
  b.className = 'banner'; b.setAttribute('role', 'alert');
  b.innerHTML = `${icon('alert', 's')}<span style="flex:1">${esc(msg)}</span><button>${esc(t('close'))}</button>`;
  app.parentElement.insertBefore(b, app);
  b.querySelector('button').onclick = () => { b.remove(); bannerOn = false; };
  toast(msg, { type: 'err', ms: 8000 });
}

let ringing = null; // the browser's ringing alarm
function inAppAlert(d) {
  if (d.alarm && isApp) return; // the phone rings alarms itself, with its own screen (also over the lock screen)
  $$('.alertpop').forEach(x => x.remove());
  ringing?.stop(); ringing = null;
  if (d.alarm) return alarmAlert(d);
  const el = document.createElement('div');
  el.className = 'alertpop'; el.setAttribute('role', 'alert');
  el.innerHTML = `<div class="ic">${icon('bell')}</div><span><small>${esc(t('reminderNow'))}</small><b dir="auto">${esc(d.title)}</b></span><button class="iconbtn" aria-label="${esc(t('close'))}">${icon('x', 's')}</button>`;
  document.body.appendChild(el);
  alertSound(); // the chosen reminder sound (in the Android app the system notification already rings)
  el.querySelector('button').onclick = () => el.remove();
  setTimeout(() => el.remove(), 30000);
}

// An alarm while the app is open in the browser: rings until it is turned off or snoozed (quiet after 5 minutes).
function alarmAlert(d) {
  const el = document.createElement('div');
  el.className = 'alertpop alarm'; el.setAttribute('role', 'alertdialog'); el.setAttribute('aria-label', t('kindAlarm') + ': ' + d.title);
  const now = new Date(), hm = String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0');
  el.innerHTML = `<div class="ic">${icon('alarm')}</div><span><small>${esc(t('reminderNow'))} · <bdi dir="ltr">${esc(fmtTime(hm))}</bdi></small><b dir="auto">${esc(d.title)}</b></span>
    <div class="acts"><button class="btn" data-a="snooze">${esc(t('alarmSnooze', { n: num(10) }))}</button><button class="btn pri" data-a="stop">${esc(t('alarmStop'))}</button></div>`;
  document.body.appendChild(el);
  const r = ringing = ringAlarm();
  const done = () => { clearTimeout(quiet); r.stop(); if (ringing === r) ringing = null; el.remove(); };
  const quiet = setTimeout(done, 5 * 60e3);
  el.querySelector('[data-a="stop"]').onclick = done;
  el.querySelector('[data-a="snooze"]').onclick = async () => {
    done();
    const at = new Date(await snoozeAlarm(d, 10));
    toast(t('alarmSnoozed', { t: fmtTime(String(at.getHours()).padStart(2, '0') + ':' + String(at.getMinutes()).padStart(2, '0')) }));
  };
  el.querySelector('[data-a="stop"]').focus({ preventScroll: true });
}

async function boot() {
  try { await S.init(); }
  catch (e) { applyTheme(); app.innerHTML = `<div class="banner">${icon('alert', 's')}<span>${esc(t('dbFailed'))}</span></div>`; return; }
  applyTheme();
  await loadTimer();
  window.gaam = {
    render, go, openSettings, inAppAlert, hold, nativeBack, flushNative,
    // opened from the widget's + button: jump to today and open the keyboard on the quick-add field
    quickAdd: async () => {
      closeAllSheets(); todayView.day = today();
      if (route !== 'today') go('today'); else await render();
      setTimeout(() => { const i = $('#qaInput'); if (i) { i.focus(); showKeyboard(); } }, 250);
    },
    applyPrefs: async p => { Object.assign(S.prefs, p); applyTheme(); },
    canInstall: () => !!installEvt,
    install: async () => { if (!installEvt) return; installEvt.prompt(); await installEvt.userChoice; installEvt = null; },
  };
  route = (location.hash || '#today').slice(1);
  if (!ROUTES[route]) route = 'today';
  S.on('change', soon);
  S.on('prefs', () => { applyTheme(); soon(); });
  S.on('sync', () => { const b = $('[data-sync]'); if (b) b.outerHTML = syncDot(); });
  S.on('saveError', e => saveErrorBanner(t('saveFailed') + (e?.name === 'QuotaExceededError' ? ' (' + t('storageFull') + ')' : '')));
  document.addEventListener('click', e => {
    const a = e.target.closest('nav.tabs a'); if (a) { e.preventDefault(); go(a.dataset.r); return; }
    if (e.target.closest('[data-sync]')) openSync();
  });
  addEventListener('hashchange', () => { const r = location.hash.slice(1); if (ROUTES[r] && r !== route) go(r); });
  // logical-day rollover & focus timer
  let lastDay = today();
  setInterval(() => {
    tick(); paintClock();
    const d = today();
    if (d !== lastDay) { if (todayView.day === lastDay) todayView.day = d; lastDay = d; render(); }
  }, 1000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { tick(); render(); } });
  await render();
  initBack();
  if (!S.prefs.onboarded) onboarding(evening => { applyTheme(); render(); if (evening) openRitual(nextDay()); });
  Sync.startSync();
  startReminders(inAppAlert);
  startNative();
  registerSW();
}
// ---------- Android back button ----------
// History holds invisible "guard" entries above the app's first entry, so the back button never
// leaves the app by accident: back closes an open sheet, then returns to Today, then asks
// "press back again to exit". Browsers ignore history entries added without a user gesture,
// so guards are (re)added right after a tap or key press.
let draining = false;
const depth = () => history.state?.g || 0;
function armGuard() {
  if (sheetCount() || history.state?.sheet) return; // a sheet owns the top history entry
  const want = route !== 'today' || (todayView.day && todayView.day !== today()) ? 2 : 1;
  try { for (let d = depth(); d < want; d++) history.pushState({ g: d + 1 }, ''); } catch {}
}
function onRootBack() {
  if (draining) { draining = false; return; }
  if (route !== 'today') { go('today'); return; }
  if (todayView.day && todayView.day !== today()) { todayView.day = today(); render(); return; }
  toast(t('exitAgain'), { ms: 2500 });
  haptic(10);
  const d = depth(); // drop leftover guards so the next back really leaves
  if (d > 0) { draining = true; try { history.go(-d); } catch { draining = false; } }
}
// Android app: the system back button asks the page first (MainActivity.onBackPressed), so the
// double-back works without relying on browser history entries (which WebView may skip).
let lastBack = 0;
function nativeBack() {
  if (sheetCount()) { closeTopSheet(); return 'handled'; }
  if (route !== 'today') { go('today'); return 'handled'; }
  if (todayView.day && todayView.day !== today()) { todayView.day = today(); render(); return 'handled'; }
  if (Date.now() - lastBack < 2500) { lastBack = 0; return 'exit'; }
  lastBack = Date.now();
  toast(t('exitAgain'), { ms: 2500 });
  haptic(10);
  return 'handled';
}
function initBack() {
  setRootBack(onRootBack);
  if (isApp) return; // the app handles back natively (nativeBack)
  for (const ev of ['click', 'keydown']) addEventListener(ev, () => setTimeout(armGuard, 0), true);
}

const nextDay = () => { const k = today(); const [y, m, d] = k.split('-').map(Number); const x = new Date(y, m - 1, d + 1, 12); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };

addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; });

let wantReload = false;
function registerSW() {
  if (isApp || !('serviceWorker' in navigator) || location.protocol === 'file:') return; // the APK serves files itself
  navigator.serviceWorker.register('sw.js').then(reg => {
    reg.addEventListener('updatefound', () => {
      const nw = reg.installing;
      nw?.addEventListener('statechange', () => {
        if (nw.state === 'installed' && navigator.serviceWorker.controller) {
          toast(t('updateReady'), { action: t('reload'), ms: 15000, onAction: () => { wantReload = true; nw.postMessage('skipWaiting'); } });
        }
      });
    });
  }).catch(() => {});
  // reload only when the user accepted an update (never on the very first install)
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (wantReload) { wantReload = false; location.reload(); } });
  navigator.serviceWorker.addEventListener('message', e => { if (e.data?.open) go(e.data.open); });
}

boot();
