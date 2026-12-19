// Date helpers. A "day key" is a local YYYY-MM-DD string. The logical day
// starts at a configurable hour (e.g. 04:00) so late-night work belongs to
// the day you were actually living.
export const pad = n => String(n).padStart(2, '0');
export const keyOf = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export function parseKey(k) { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d, 12); }
export function addDays(k, n) { const d = parseKey(k); d.setDate(d.getDate() + n); return keyOf(d); }
export function diffDays(a, b) { return Math.round((parseKey(b) - parseKey(a)) / 864e5); }
export function weekday(k) { return parseKey(k).getDay(); } // 0=Sun..6=Sat

let dayStartHour = 4;
export function setDayStart(h) { dayStartHour = Math.max(0, Math.min(12, Number(h) || 0)); }
export function getDayStart() { return dayStartHour; }
export function logicalKey(date = new Date()) {
  const d = new Date(date.getTime() - dayStartHour * 3600e3);
  return keyOf(d);
}
export const today = () => logicalKey();

// Absolute Date for an HH:MM on a logical day (times before day start fall on the next calendar day)
export function dateAt(k, hhmm) {
  const [h, m] = hhmm.split(':').map(Number);
  const d = parseKey(k); d.setHours(h, m, 0, 0);
  if (h < dayStartHour) d.setDate(d.getDate() + 1);
  return d;
}

export function rangeKeys(from, to) {
  const out = []; let k = from;
  while (k <= to) { out.push(k); k = addDays(k, 1); }
  return out;
}

// Calendar helpers built on Intl so Jalali (Persian) works without a library.
const partsCache = new Map();
export function calParts(k, cal) {
  const ck = cal + k;
  let p = partsCache.get(ck);
  if (p) return p;
  const f = new Intl.DateTimeFormat('en-u-ca-' + cal + '-nu-latn', { year: 'numeric', month: 'numeric', day: 'numeric' });
  const o = {};
  for (const x of f.formatToParts(parseKey(k))) if (x.type !== 'literal') o[x.type] = parseInt(x.value, 10);
  p = { y: o.year || o.relatedYear, m: o.month, d: o.day };
  if (partsCache.size > 5000) partsCache.clear();
  partsCache.set(ck, p);
  return p;
}
// First day key of the calendar month containing k
export function monthStart(k, cal) {
  let p = calParts(k, cal);
  return addDays(k, -(p.d - 1));
}
export function monthEnd(k, cal) {
  const s = monthStart(k, cal);
  let e = addDays(s, 27);
  while (calParts(addDays(e, 1), cal).d !== 1) e = addDays(e, 1);
  return e;
}
export function shiftMonth(k, cal, n) {
  let s = monthStart(k, cal);
  if (n > 0) for (let i = 0; i < n; i++) s = addDays(monthEnd(s, cal), 1);
  else for (let i = 0; i < -n; i++) s = monthStart(addDays(s, -1), cal);
  return s;
}
