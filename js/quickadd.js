// Quick-add parser. Symbols are recognised ONLY as whole tokens: at the very start
// of the text or after whitespace, and followed by whitespace or end of text.
// "Email!1" stays a plain title; "!1 Email" or "Email !1" sets priority.
import { toAscii } from './i18n.js';

const B = '(^|\\s)';         // token must start the text or follow a space
const E = '(?=\\s|$)';       // and end at a space or end of text
const RULES = [
  { key: 'prio', re: new RegExp(B + '!([1-3۱-۳])' + E), val: m => +toAscii(m[2]) },
  { key: 'rem', re: new RegExp(B + '@([0-9۰-۹]{1,2})(?:[:٫.]([0-9۰-۹]{2}))?' + E), val: m => {
      const h = +toAscii(m[2]), mi = m[3] ? +toAscii(m[3]) : 0;
      if (h > 23 || mi > 59) return undefined;
      return String(h).padStart(2, '0') + ':' + String(mi).padStart(2, '0');
    } },
  { key: 'est', re: new RegExp(B + '~([0-9۰-۹]+(?:[.٫][0-9۰-۹]+)?)(h|m|س|د|min)?(?:([0-9۰-۹]+)(m|د))?' + E), val: m => {
      const n = parseFloat(toAscii(m[2]).replace('٫', '.'));
      const u = m[3];
      let min = (u === 'h' || u === 'س') ? n * 60 : n;
      if (m[4]) min += +toAscii(m[4]);
      min = Math.round(min);
      return min > 0 && min <= 24 * 60 ? min : undefined;
    } },
  { key: 'mit', re: new RegExp(B + '(\\*|★)' + E), val: () => true },
  { key: 'day', re: new RegExp(B + '(پس[‌ ]?فردا|day after tomorrow)' + E, 'i'), val: () => 2 },
  { key: 'day', re: new RegExp(B + '(فردا|tomorrow|tmr)' + E, 'i'), val: () => 1 },
  { key: 'day', re: new RegExp(B + '(امروز|today)' + E, 'i'), val: () => 0 },
  { key: 'repeat', re: new RegExp(B + '(هر[‌ ]?روز|every ?day|daily)' + E, 'i'), val: () => ({ freq: 'daily', interval: 1 }) },
  { key: 'repeat', re: new RegExp(B + '(هر[‌ ]?هفته|every ?week|weekly)' + E, 'i'), val: () => ({ freq: 'weekly', interval: 1 }) },
  { key: 'repeat', re: new RegExp(B + '(هر[‌ ]?ماه|every ?month|monthly)' + E, 'i'), val: () => ({ freq: 'monthly', interval: 1 }) },
];

export function parseQuick(text) {
  let s = ' ' + text + ' ';
  const out = { title: '', prio: 0, rem: '', est: 0, mit: false, day: null, repeat: null, found: [] };
  for (const r of RULES) {
    if (out.found.includes(r.key)) continue;
    const m = s.match(r.re);
    if (!m) continue;
    const v = r.val(m);
    if (v === undefined) continue;
    out[r.key] = v;
    out.found.push(r.key);
    s = s.slice(0, m.index) + m[1] + ' ' + s.slice(m.index + m[0].length);
  }
  out.title = s.replace(/\s+/g, ' ').trim();
  return out;
}
