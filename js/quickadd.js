// Quick-add parser. Symbols are recognised ONLY as whole tokens: at the very start
// of the text or after whitespace, and followed by whitespace or end of text.
// "Email!" stays a plain title; "! Email" or "Email !" marks it important, "!!" or "*" critical.
import { toAscii } from './i18n.js';

const B = '(^|\\s)';         // token must start the text or follow a space
const E = '(?=\\s|$)';       // and end at a space or end of text
const RULES = [
  { key: 'tier', re: new RegExp(B + '(!!|!1|!۱|\\*|★)' + E), val: () => 3 },
  { key: 'tier', re: new RegExp(B + '(!|!2|!۲)' + E), val: () => 2 },
  { key: 'tier', re: new RegExp(B + '(!3|!۳)' + E), val: () => 1 },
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
  { key: 'day', re: new RegExp(B + '(پس[‌ ]?فردا|day after tomorrow)' + E, 'i'), val: () => 2 },
  { key: 'day', re: new RegExp(B + '(فردا|tomorrow|tmr)' + E, 'i'), val: () => 1 },
  { key: 'day', re: new RegExp(B + '(امروز|today)' + E, 'i'), val: () => 0 },
  { key: 'repeat', re: new RegExp(B + '(هر[‌ ]?روز|every ?day)' + E, 'i'), val: () => ({ freq: 'daily', interval: 1 }) },
  { key: 'repeat', re: new RegExp(B + '(هر[‌ ]?هفته|every ?week)' + E, 'i'), val: () => ({ freq: 'weekly', interval: 1 }) },
  { key: 'repeat', re: new RegExp(B + '(هر[‌ ]?ماه|every ?month)' + E, 'i'), val: () => ({ freq: 'monthly', interval: 1 }) },
  // A bare "daily / weekly / monthly" repeats only as the last word ("Pay rent monthly");
  // at the start it is part of the title ("Weekly review").
  { key: 'repeat', re: /(\S\s+)daily\s*$/i, val: () => ({ freq: 'daily', interval: 1 }) },
  { key: 'repeat', re: /(\S\s+)weekly\s*$/i, val: () => ({ freq: 'weekly', interval: 1 }) },
  { key: 'repeat', re: /(\S\s+)monthly\s*$/i, val: () => ({ freq: 'monthly', interval: 1 }) },
];

export function parseQuick(text) {
  let s = ' ' + text + ' ';
  const out = { title: '', tier: 0, prio: 0, rem: '', est: 0, mit: false, day: null, repeat: null, found: [] };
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
  if (out.tier === 3) { out.mit = true; out.prio = 1; } else if (out.tier === 2) out.prio = 2;
  return out;
}
