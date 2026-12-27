// One way to set a time, like a phone's alarm clock: endless hour and minute wheels you flick up and down.
// Opens on the time already set, or on the current time. pickTime() resolves to 'HH:MM', '' (no reminder)
// or null (closed without a change). English uses 12-hour wheels with AM/PM; Persian uses 24 hours.
// For reminders it also asks how to remind: a notification, or an alarm that rings until it is turned off;
// it then resolves to { v, alarm } (or null).
import { esc, icon, sheet, haptic } from './ui.js';
import { t, num, getLang, fmtTime } from './i18n.js';
import { today, addDays, dateAt } from './dates.js';
import { isApp, A, notifStatus } from './native.js';
import * as S from './store.js';

const ROW = 52;      // px per number (CSS .wheel .wi uses the same height)
const REACH = 20000; // px of list on each side of the middle: more than several strong flings in a row travel
const pad2 = n => String(n).padStart(2, '0');

// A single wheel. count values, endless when loop; index = starting value.
function wheel(col, { count, loop = true, index = 0, text, label, valueText, onChange }) {
  // the list is repeated just enough times; after a fling it is silently moved back to the middle copy
  const side = loop ? Math.ceil(REACH / (count * ROW)) : 0, copies = 2 * side + 1, mid = side;
  let html = '';
  for (let c = 0; c < copies; c++) for (let i = 0; i < count; i++) html += `<div class="wi" data-k="${c * count + i}">${esc(text(i))}</div>`;
  col.innerHTML = `<div class="wheel" tabindex="0" role="spinbutton" aria-label="${esc(label)}"${col.dataset.c === 'h' ? ' autofocus' : ''}>${html}</div>`;
  const w = col.firstChild, nodes = w.children;
  const val = k => ((k % count) + count) % count;
  const kNow = () => Math.round(w.scrollTop / ROW);
  let cur = -1, styled = [], raf = 0, endT = 0, lastTick = 0;

  // numbers shrink and fade with distance from the middle row
  const paint = () => {
    raf = 0;
    const k0 = w.scrollTop / ROW, kc = Math.round(k0), next = [];
    for (let k = Math.max(0, kc - 3); k <= Math.min(nodes.length - 1, kc + 3); k++) {
      const d = Math.min(3, Math.abs(k - k0)), n = nodes[k];
      n.style.transform = `scale(${(1 - d * 0.16).toFixed(3)})`;
      n.style.opacity = Math.max(0.1, 1 - d * 0.38).toFixed(3);
      n.classList.toggle('on', k === kc);
      next.push(n);
    }
    for (const n of styled) if (!next.includes(n)) { n.style.transform = ''; n.style.opacity = ''; n.classList.remove('on'); }
    styled = next;
    if (kc !== cur) {
      const first = cur < 0; cur = kc;
      const v = val(kc);
      w.setAttribute('aria-valuenow', String(v));
      w.setAttribute('aria-valuetext', valueText(v));
      if (!first) { const now = performance.now(); if (now - lastTick > 30) { haptic(3); lastTick = now; } }
      onChange?.(v);
    }
  };
  // after a fling, jump to the same number in the middle copy (looks identical, keeps the wheel endless)
  const recentre = () => {
    if (!loop) return;
    const k = kNow();
    if (Math.abs(Math.floor(k / count) - mid) > Math.max(1, side >> 1)) w.scrollTop = (mid * count + val(k)) * ROW;
  };
  w.addEventListener('scroll', () => {
    if (!raf) raf = requestAnimationFrame(paint);
    clearTimeout(endT); endT = setTimeout(recentre, 180);
  }, { passive: true });
  if ('onscrollend' in w) w.addEventListener('scrollend', () => { clearTimeout(endT); recentre(); });
  const go = (k, smooth = true) => w.scrollTo({ top: k * ROW, behavior: smooth ? 'smooth' : 'auto' });
  w.addEventListener('click', e => { const n = e.target.closest('.wi'); if (n) go(+n.dataset.k); });
  w.addEventListener('keydown', e => {
    const step = { ArrowUp: 1, ArrowDown: -1, PageUp: 5, PageDown: -5 }[e.key];
    if (step) { e.preventDefault(); go(kNow() + step); }
  });
  w.addEventListener('wheel', e => { // mouse wheel: one number per notch
    if (Math.abs(e.deltaY) < 1) return;
    e.preventDefault(); go(kNow() + Math.sign(e.deltaY));
  }, { passive: false });
  w.scrollTop = (mid * count + index) * ROW;
  paint();
  return { get value() { return val(kNow()); }, el: w };
}

// "in 2 h 15 min" for the line under the wheels
function inText(ms) {
  const mins = Math.ceil(ms / 60000), d = Math.floor(mins / 1440), h = Math.floor((mins % 1440) / 60), m = mins % 60;
  const fa = getLang() === 'fa';
  const parts = [];
  if (d) parts.push(fa ? `${num(d)} روز` : `${d} ${d === 1 ? 'day' : 'days'}`);
  if (h) parts.push(fa ? `${num(h)} ساعت` : `${h} h`);
  if (m && !d) parts.push(fa ? `${num(m)} دقیقه` : `${m} min`);
  return parts.slice(0, 2).join(fa ? ' و ' : ' ');
}

// opts: none = text for the 'no time' button, inLine = show 'reminds you in …' under the wheels,
// alarm = true/false: also choose notification or alarm (starting on this one)
export function pickTime({ value = '', date = null, title = t('reminder'), none = t('noReminder'), inLine = true, alarm = null } = {}) {
  return new Promise(res => {
    const h12 = getLang() !== 'fa';
    const now = new Date();
    let [H, M] = /^\d\d?:\d\d$/.test(value || '') ? value.split(':').map(Number) : [now.getHours(), now.getMinutes()];
    const had = !!value;
    const kinds = alarm !== null;
    let result = null, isAlarm = !!alarm;
    const s = sheet({
      title, label: title,
      body: `<div class="tpick" dir="ltr">
          <div class="tband" aria-hidden="true"></div>
          <div class="tcol" data-c="h"></div><div class="tsep" aria-hidden="true">:</div><div class="tcol" data-c="m"></div>${h12 ? '<div class="tcol ap" data-c="ap"></div>' : ''}
        </div>
        ${inLine ? '<p class="tnext" aria-live="polite"></p>' : ''}
        ${kinds ? `<fieldset class="tkind"><legend class="sr">${esc(t('remKind'))}</legend>
          <label class="tk"><input type="radio" name="tkind" value="0"${isAlarm ? '' : ' checked'}>${icon('bell', 's')}<span>${esc(t('kindNotif'))}</span></label>
          <label class="tk"><input type="radio" name="tkind" value="1"${isAlarm ? ' checked' : ''}>${icon('alarm', 's')}<span>${esc(t('kindAlarm'))}</span></label>
        </fieldset><p class="tkd"></p>` : ''}
        ${inLine ? '<div class="thealth" hidden></div>' : ''}`,
      foot: `${had ? `<button class="btn" data-x="none">${esc(none)}</button>` : ''}<button class="btn pri" data-x="set">${esc(t('timeSet'))}</button>`,
      onClose: () => { removeEventListener('gaamnative', health); document.removeEventListener('visibilitychange', health); res(result === null || !kinds ? result : { v: result, alarm: !!result && isAlarm }); },
    });
    const el = s.el, col = c => el.querySelector(`[data-c="${c}"]`);
    const hhmm = () => pad2(H) + ':' + pad2(M);
    const upd = () => {
      if (!inLine) return;
      const at = date ? dateAt(date, hhmm()).getTime() : (() => { let a = dateAt(today(), hhmm()).getTime(); if (a < Date.now() - 60e3) a = dateAt(addDays(today(), 1), hhmm()).getTime(); return a; })();
      const diff = at - Date.now();
      el.querySelector('.tnext').textContent = diff < -60e3 ? t('remPast') : diff < 60e3 ? t('remNow') : t('remIn', { d: inText(diff) });
    };
    // wheels
    let ap = H >= 12 ? 1 : 0;
    const hw = h12
      ? wheel(col('h'), { count: 12, index: H % 12, text: i => String(i === 0 ? 12 : i), label: t('hour'), valueText: i => String(i === 0 ? 12 : i), onChange: i => { H = i + (ap ? 12 : 0); upd(); } })
      : wheel(col('h'), { count: 24, index: H, text: i => num(pad2(i)), label: t('hour'), valueText: i => num(i), onChange: i => { H = i; upd(); } });
    wheel(col('m'), { count: 60, index: M, text: i => num(pad2(i)), label: t('minute'), valueText: i => num(i), onChange: i => { M = i; upd(); } });
    if (h12) wheel(col('ap'), { count: 2, loop: false, index: ap, text: i => (i ? 'PM' : 'AM'), label: 'AM / PM', valueText: i => (i ? 'PM' : 'AM'), onChange: i => { ap = i; H = hw.value + (ap ? 12 : 0); upd(); } });
    upd();

    // notification or alarm, with a line that says what each one does
    const kd = el.querySelector('.tkd');
    const showKind = () => {
      if (!kd) return;
      kd.textContent = t(isAlarm ? (isApp ? 'kindAlarmD' : 'kindAlarmWebD') : 'kindNotifD');
      el.querySelectorAll('.tk').forEach(l => l.classList.toggle('on', l.querySelector('input').checked));
    };
    el.querySelector('.tkind')?.addEventListener('change', e => { isAlarm = e.target.value === '1'; haptic(6); showKind(); health(); });
    showKind();

    // Android: say plainly if reminders can't reach the phone while the app is closed, with a one-tap fix
    const box = el.querySelector('.thealth');
    const FIX = { notif: ['bell', 'remNotifFix'], battery: ['info', 'remBatteryFix'], fsi: ['alarm', 'fsiFix'], avol: ['volume', 'avolFix'] };
    function health() {
      if (!isApp || !box?.isConnected) return;
      const st = notifStatus();
      if (!st) return;
      let msg = '', fix = '';
      if (!st.notif) { msg = t(isAlarm ? 'alarmNotifOff' : 'remNotifOff'); fix = 'notif'; }
      else if (isAlarm && st.fsi === false) { msg = t('fsiOff'); fix = 'fsi'; }
      else if (isAlarm && st.avol === 0) { msg = t('avolOff'); fix = 'avol'; }
      else if (!st.battery && !localStorage.getItem('gaam.batteryAsked')) { msg = t('remBattery'); fix = 'battery'; }
      box.hidden = !msg;
      if (msg) box.innerHTML = `${icon(FIX[fix][0], 's')}<span>${esc(msg)}</span><button type="button" class="btn sm" data-fix="${fix}">${esc(t(FIX[fix][1]))}</button>`;
    }
    box?.addEventListener('click', e => {
      const b = e.target.closest('[data-fix]'); if (!b) return;
      const f = b.dataset.fix;
      if (f === 'notif') A.fixNotif?.();
      else if (f === 'fsi') A.openFsiSettings?.();
      else if (f === 'avol') { A.raiseAlarmVolume?.(); setTimeout(health, 400); }
      else { localStorage.setItem('gaam.batteryAsked', '1'); A.fixBattery?.(); }
    });
    addEventListener('gaamnative', health);
    document.addEventListener('visibilitychange', health);
    health();

    el.querySelector('[data-x="set"]').onclick = () => {
      result = hhmm();
      if (isApp && inLine) { const st = notifStatus(); if (st && !st.notif && st.canAsk) A.fixNotif?.(); } // ask right when it matters
      s.close(result);
    };
    el.querySelector('[data-x="none"]')?.addEventListener('click', () => { result = ''; s.close(result); });
  });
}

// The button that stands in for a time field in the editors (reminder by default).
// opts: label (field name), none (text when empty), clear (the picker's 'no time' button), ic (icon), inLine (see pickTime),
// alarm (true/false): a reminder that can be a notification or an alarm; the button keeps it in data-alarm and shows it.
// A new reminder starts as the kind chosen last time.
const O = o => ({ label: t('reminder'), none: t('noReminder'), ic: 'bell', inLine: true, ...o });
const shown = (v, o) => (v ? fmtTime(v) : o.none);
const said = (v, o, alarm) => o.label + ': ' + shown(v, o) + (v && alarm ? ' · ' + t('kindAlarm') : '');
const inner = (v, o, alarm) => `${icon(v && alarm ? 'alarm' : o.ic, 's')}<bdi dir="${v ? 'ltr' : 'auto'}">${esc(shown(v, o))}</bdi>${v && alarm ? `<small class="kindtag">${esc(t('kindAlarm'))}</small>` : ''}`;
export function timeButton(id, v, opts = {}) {
  const o = O(opts), kinds = 'alarm' in opts, alarm = kinds && !!opts.alarm;
  return `<button type="button" class="inp timebtn${v ? '' : ' empty'}" id="${id}" data-v="${esc(v || '')}"${kinds ? ` data-alarm="${alarm ? 1 : 0}"` : ''} aria-haspopup="dialog" aria-label="${esc(said(v, o, alarm))}">${inner(v, o, alarm)}</button>`;
}
export function setTimeButton(b, v, opts = {}) {
  const o = O(opts);
  if ('alarm' in opts) b.dataset.alarm = opts.alarm ? '1' : '0';
  const alarm = b.dataset.alarm === '1';
  b.dataset.v = v || '';
  b.classList.toggle('empty', !v);
  b.setAttribute('aria-label', said(v, o, alarm));
  b.innerHTML = inner(v, o, alarm);
}
export const isAlarmButton = b => !!b && b.dataset.alarm === '1' && !!b.dataset.v;
export function bindTimeButton(b, opts = {}) {
  const o = O(opts), kinds = b.dataset.alarm != null;
  b.onclick = async () => {
    const start = kinds ? (b.dataset.v ? b.dataset.alarm === '1' : !!S.prefs.remAlarm) : null;
    const r = await pickTime({ value: b.dataset.v, date: o.date?.() || null, title: o.label, none: o.clear || o.none, inLine: o.inLine, alarm: start });
    if (r === null) return;
    if (kinds) {
      setTimeButton(b, r.v, { ...o, alarm: r.alarm });
      if (r.v && r.alarm !== !!S.prefs.remAlarm) S.savePrefs({ remAlarm: r.alarm }); // the next new reminder starts the same way
      o.onChange?.(r.v, r.alarm);
    } else {
      setTimeButton(b, r, o);
      o.onChange?.(r);
    }
  };
}
