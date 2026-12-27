// Reminders: in-app alerts + system notifications while the app is alive,
// and an .ics export so the phone's own calendar rings even when the app is closed.
import { getDay, habits, habitDue, allSeries, getRange, prefs, logsRange, logId } from './store.js';
import { today, addDays, dateAt, pad, calParts, parseKey, keyOf } from './dates.js';
import { getMeta, setMeta } from './db.js';
import { t } from './i18n.js';
import { currentSound } from './sound.js';
import { isApp } from './native.js';

let timer = null;
let onFire = () => {};
export function startReminders(cb) {
  onFire = cb;
  clearInterval(timer);
  timer = setInterval(check, 20000);
  setTimeout(check, 1500);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) check(); });
}

export async function check() {
  const k = today();
  const now = Date.now();
  const fired = (await getMeta('fired')) || {};
  const due = [];
  const tasks = await getDay(k);
  for (const x of tasks) if (x.rem && !x.done) due.push({ key: 't' + x.id + k, title: x.title, at: dateAt(k, x.rem).getTime(), kind: 'task', id: x.id, alarm: !!x.alarm });
  const logs = new Map((await logsRange(k, k)).map(l => [l.id, l]));
  for (const h of await habits()) {
    if (!h.rem || !habitDue(h, k)) continue;
    const v = logs.get(logId(h.id, k))?.v || 0;
    if (v >= (h.type === 'count' ? h.target || 1 : 1)) continue;
    due.push({ key: 'h' + h.id + k, title: h.name, at: dateAt(k, h.rem).getTime(), kind: 'habit', id: h.id, alarm: !!h.alarm });
  }
  // snoozed alarms (in the browser; the Android app keeps its own)
  const snoozes = (await getMeta('snoozes')) || [];
  due.push(...snoozes);
  let changed = false;
  for (const d of due) {
    if (fired[d.key]) continue;
    // fire if due now or missed within the last 20 minutes
    if (now >= d.at && now - d.at < 20 * 60e3) {
      fired[d.key] = now; changed = true;
      // an alarm in the Android app rings on the phone itself, with its own screen
      if (!(d.alarm && isApp)) onFire(d);
      // while the app is on screen its own alert plays the chosen sound: keep the system notification quiet
      notify(t('reminderNow'), t('reminderBody', { t: d.title }), d.key, { silent: !document.hidden || currentSound() === 'silent', sticky: d.alarm });
    }
  }
  const left = snoozes.filter(z => !fired[z.key]);
  if (left.length !== snoozes.length) await setMeta('snoozes', left);
  if (changed) {
    // keep the map small
    for (const key of Object.keys(fired)) if (now - fired[key] > 3 * 864e5) delete fired[key];
    await setMeta('fired', fired);
  }
}

export function notifPermission() {
  if (!('Notification' in self)) return 'unsupported';
  return Notification.permission;
}
export async function askNotif() {
  if (!('Notification' in self)) return 'unsupported';
  try { return await Notification.requestPermission(); } catch { return Notification.permission; }
}
// Browser only: an alarm rings again in `min` minutes (while the app is open).
export async function snoozeAlarm(d, min = 10) {
  const at = Date.now() + min * 60e3;
  const base = String(d.key || 'alarm').replace(/^z:[^:]*:/, '');
  const list = ((await getMeta('snoozes')) || []).filter(z => z.at > Date.now() - 20 * 60e3);
  list.push({ key: 'z:' + at + ':' + base, title: d.title, at, kind: d.kind || 'task', id: d.id, alarm: true });
  await setMeta('snoozes', list);
  setTimeout(check, min * 60e3 + 500);
  return at;
}

export async function notify(title, body, tag, { silent = false, sticky = false } = {}) {
  if (notifPermission() !== 'granted') return false;
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    // a silent notification may not carry a vibration pattern (the browser rejects it)
    const o = { body, tag, icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', dir: 'auto', requireInteraction: sticky, ...(silent ? { silent: true } : { vibrate: [120, 60, 120] }) };
    if (reg) { await reg.showNotification(title, o); return true; }
    new Notification(title, { body, tag, icon: 'icons/icon-192.png', silent });
    return true;
  } catch { return false; }
}

// ---------- .ics export ----------
const esc = s => String(s || '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
const stamp = d => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}T${pad(d.getHours())}${pad(d.getMinutes())}00`;
const utcStamp = d => d.toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
const BYDAY = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
function fold(line) {
  // RFC 5545: lines longer than 75 octets are folded
  const out = []; let cur = '';
  for (const ch of line) {
    if (new TextEncoder().encode(cur + ch).length > 73) { out.push(cur); cur = ' ' + ch; } else cur += ch;
  }
  out.push(cur);
  return out.join('\r\n');
}
function event({ uid, title, desc, start, min, rrule }) {
  const end = new Date(start.getTime() + Math.max(5, min || 15) * 60e3);
  const L = ['BEGIN:VEVENT', `UID:${uid}@gaam.app`, `DTSTAMP:${utcStamp(new Date())}`, `DTSTART:${stamp(start)}`, `DTEND:${stamp(end)}`,
    `SUMMARY:${esc(title)}`];
  if (desc) L.push(`DESCRIPTION:${esc(desc)}`);
  if (rrule) L.push('RRULE:' + rrule);
  L.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${esc(title)}`, 'TRIGGER:-PT0M', 'END:VALARM', 'END:VEVENT');
  return L;
}

export async function buildIcs(days = 60) {
  const k0 = today(), k1 = addDays(k0, days);
  const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Gaam//Planner//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:Gaam'];
  for (const x of await getRange(k0, k1)) {
    if (!x.rem || x.done || (x.seriesId && !x.custom)) continue;
    L.push(...event({ uid: x.id, title: x.title, desc: x.notes, start: dateAt(x.date, x.rem), min: x.est }));
  }
  for (const s of await allSeries()) {
    if (!s.rem || (s.end && s.end < k0)) continue;
    const r = s.rule || {};
    const n = Math.max(1, r.interval || 1);
    const until = s.end ? ';UNTIL=' + s.end.replace(/-/g, '') + 'T235959' : '';
    const start = dateAt(s.start, s.rem);
    let rrule = null;
    if (r.freq === 'daily') rrule = `FREQ=DAILY;INTERVAL=${n}`;
    else if (r.freq === 'weekly') rrule = `FREQ=WEEKLY;INTERVAL=${n}`;
    else if (r.freq === 'weekdays') rrule = `FREQ=WEEKLY;BYDAY=${(r.days || []).map(d => BYDAY[d]).join(',')}`;
    else if (r.freq === 'monthly' && (s.cal || 'gregory') === 'gregory') rrule = `FREQ=MONTHLY;BYMONTHDAY=${parseKey(s.start).getDate()}`;
    if (rrule) { L.push(...event({ uid: 's' + s.id, title: s.title, desc: s.notes, start, min: s.est, rrule: rrule + until })); continue; }
    // Jalali monthly can't be expressed in RRULE: expand the next 13 months
    const { seriesMatches } = await import('./store.js');
    let k = k0 > s.start ? k0 : s.start; const stop = addDays(k0, 400);
    while (k <= stop) { if (seriesMatches(s, k)) L.push(...event({ uid: 's' + s.id + k, title: s.title, start: dateAt(k, s.rem), min: s.est })); k = addDays(k, 1); }
  }
  for (const h of await habits()) {
    if (!h.rem) continue;
    const byday = h.days?.length && h.days.length < 7 ? `FREQ=WEEKLY;BYDAY=${h.days.map(d => BYDAY[d]).join(',')}` : 'FREQ=DAILY';
    L.push(...event({ uid: 'h' + h.id, title: h.name, desc: h.cue, start: dateAt(h.created && h.created > k0 ? h.created : k0, h.rem), min: 5, rrule: byday }));
  }
  L.push('END:VCALENDAR');
  return L.map(fold).join('\r\n') + '\r\n';
}
