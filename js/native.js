// Bridge to the Android app (window.GaamAndroid exists only inside the APK).
// Sends the home-screen widget a small summary of each day, hands upcoming reminders to the
// system alarm clock (so they ring even when the app is closed), and saves files natively.
import * as S from './store.js';
import { t, num, fmtDate, getLang } from './i18n.js';
import { today, addDays, dateAt } from './dates.js';

export const A = window.GaamAndroid || null;
export const isApp = !!A;

const css = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
const cv = document.createElement('canvas').getContext('2d');
function hex(c, fb = '#888888') {
  if (!c) return fb;
  try { cv.fillStyle = fb; cv.fillStyle = c; const v = cv.fillStyle; return /^#[0-9a-f]{6}$/i.test(v) ? v : fb; } catch { return fb; }
}
export const pct = v => num(Math.round(v * 100)) + (getLang() === 'fa' ? '٪' : '%');

// ---------- widget ----------
async function dayInfo(k, hs) {
  const tasks = await S.getDay(k);
  const st = await S.recomputeDay(k);
  const open = S.sortTasks(tasks.filter(x => !x.done), 'auto');
  const nx = open[0];
  const logs = await S.logsRange(k, k);
  const due = hs.filter(h => S.habitDue(h, k) && !(h.created && k < h.created));
  const habits = due.map(h => ({ c: hex(h.color, css('--acc')), d: (logs.find(l => l.habitId === h.id)?.v || 0) >= (h.type === 'count' ? h.target || 1 : 1) }));
  const need = Math.max(0, Math.ceil(st.possible * S.SUCCESS - 1e-9) - st.xp);
  let msg;
  if (!st.possible) msg = t('wEmpty');
  else if (st.pct >= 1) msg = t('wAll');
  else if (st.met) msg = t('wSuccess');
  else if (st.xp === 0) msg = nx && S.tierOf(nx) === 3 ? t('wFrog') : t('wStart');
  else msg = t('wNeed', { n: num(need) });
  return {
    title: t('today') + ' · ' + fmtDate(k, { weekday: 'long', day: 'numeric', month: 'long' }),
    pct: st.pct || 0, pctTxt: st.possible ? pct(st.pct || 0) : '—', met: !!st.met,
    line1: t('wTasks', { d: num(st.done), t: num(st.total) }) + (st.possible ? ' · ' + t('ofPts', { a: num(st.xp), b: num(st.possible) }) : ''),
    next: nx ? nx.title : '', nextTier: nx ? S.tierOf(nx) : 0, nextRem: nx?.rem || '',
    habits, msg,
  };
}

let wTimer = null;
export function pushWidget(delay = 600) {
  if (!A?.updateWidget) return;
  clearTimeout(wTimer);
  wTimer = setTimeout(async () => {
    try {
      const k0 = today();
      const hs = await S.habits();
      const days = {};
      for (let i = 0; i < 7; i++) { const k = addDays(k0, i); days[k] = await dayInfo(k, hs); }
      const dark = document.documentElement.dataset.scheme === 'dark';
      const data = {
        v: 1, dayStart: S.prefs.dayStart ?? 4, rtl: getLang() === 'fa', dark,
        black: document.documentElement.hasAttribute('data-black'),
        colors: { acc: hex(css('--acc')), ink: hex(css('--ink'), dark ? '#e8eeec' : '#18201e'), ink2: hex(css('--ink2'), '#6b7a76'), surface: hex(css('--surface'), dark ? '#1b2220' : '#ffffff'), line: hex(css('--line'), dark ? '#2c3532' : '#e3e9e7'), p1: hex(css('--p1'), '#e03131'), p2: hex(css('--p2'), '#f08c00') },
        labels: { next: t('wNext'), done: t('ringDone'), empty: t('wEmpty'), open: t('wOpen') },
        days,
      };
      A.updateWidget(JSON.stringify(data));
    } catch (e) { console.error('widget', e); }
  }, delay);
}

// ---------- reminders (system alarms) ----------
let rTimer = null;
// Two weeks ahead (up to 120): if the app isn't opened for a while, reminders still ring for 14 days.
let rPending = false;
export function pushReminders(delay = 600) {
  if (!A?.setReminders) return;
  clearTimeout(rTimer);
  rPending = true;
  rTimer = setTimeout(async () => {
    rPending = false;
    try {
      const now = Date.now(), k0 = today(), out = [];
      const hs = (await S.habits()).filter(h => h.rem);
      for (let i = 0; i < 14; i++) {
        const k = addDays(k0, i);
        for (const x of await S.getDay(k)) {
          if (!x.rem || x.done) continue;
          const at = dateAt(k, x.rem).getTime();
          if (at > now) out.push({ id: 't' + x.id + k, at, title: x.title, body: t('reminderBody', { t: x.title }), alarm: !!x.alarm });
        }
        const logs = await S.logsRange(k, k);
        for (const h of hs) {
          if (!S.habitDue(h, k) || (h.created && k < h.created)) continue;
          if ((logs.find(l => l.habitId === h.id)?.v || 0) >= (h.type === 'count' ? h.target || 1 : 1)) continue;
          const at = dateAt(k, h.rem).getTime();
          if (at > now) out.push({ id: 'h' + h.id + k, at, title: h.name, body: h.cue || t('reminderBody', { t: h.name }), alarm: !!h.alarm });
        }
      }
      out.sort((a, b) => a.at - b.at);
      A.setReminders(JSON.stringify(out.slice(0, 120)));
    } catch (e) { console.error('reminders', e); }
  }, delay);
}

export function setBars(bg, dark) { try { A?.setBars?.(hex(bg, dark ? '#101413' : '#f4f6f5'), !!dark); } catch {} }
export function saveFile(name, mime, text) { try { A.saveFile(name, mime || 'application/octet-stream', text); return true; } catch { return false; } }
export function showKeyboard() { try { A?.showKeyboard?.(); } catch {} }
// {notif, canAsk, battery, exact}: can reminders reach the phone while the app is closed?
export function notifStatus() { try { return JSON.parse(A?.notifStatus?.() || 'null'); } catch { return null; } }
// Leaving the app: hand over anything still waiting right away (the app may be closed before the timer runs).
export function flushNative() {
  if (!A) return;
  if (rPending) pushReminders(0);
  pushWidget(0);
}

// The reminder sound chosen in Settings: Android gives each sound its own notification channel.
let sentSound = '';
function pushSound() {
  const s = S.prefs.remSound || 'gaam';
  if (s === sentSound) return;
  try { A.setSound?.(s); sentSound = s; } catch {}
}

// Words for the alarm's ringing screen and notifications, in the app's language and clock style.
let sentText = '';
function pushAlarmText() {
  const fa = getLang() === 'fa';
  const w = JSON.stringify({ lang: getLang(), h12: !fa, reminder: t('reminderNow'), stop: t('alarmStop'), snooze: t('alarmSnooze', { n: num(10) }), snoozed: t('alarmSnoozed', { t: '{t}' }), missed: t('alarmMissed') });
  if (w === sentText) return;
  try { A.setAlarmText?.(w); sentText = w; } catch {}
}

export function startNative() {
  if (!A) return;
  const both = () => { pushWidget(); pushReminders(); };
  pushSound(); pushAlarmText();
  S.on('change', both);
  S.on('prefs', () => { pushSound(); pushAlarmText(); setTimeout(both, 300); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) flushNative(); else both(); });
  addEventListener('pagehide', flushNative);
  let last = today();
  setInterval(() => { const d = today(); if (d !== last) { last = d; both(); } }, 30000);
  both();
}
