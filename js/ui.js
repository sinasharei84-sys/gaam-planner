// Small UI toolkit: icons, escaping, sheets (with Android back-button support), toasts, dialogs, date picker, confetti.
import { t, num, fmtMonth, fmtDate, dayNum, cal, getLang } from './i18n.js';
import { today, addDays, monthStart, monthEnd, shiftMonth, weekday, rangeKeys } from './dates.js';
import { prefs } from './store.js';

export const $ = (s, el = document) => el.querySelector(s);
export const $$ = (s, el = document) => [...el.querySelectorAll(s)];
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const P = {
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  cloud: '<path d="M17.5 19H8a5 5 0 1 1 .9-9.9A6 6 0 0 1 20 11.5a3.75 3.75 0 0 1-2.5 7.5z"/>',
  alert: '<path d="M12 9v4M12 17h.01"/><path d="M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/>',
  info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/>',
  left: '<path d="M15 18l-6-6 6-6"/>', right: '<path d="M9 18l6-6-6-6"/>', down: '<path d="M6 9l6 6 6-6"/>',
  grip: '<circle cx="9" cy="6" r="1.2"/><circle cx="15" cy="6" r="1.2"/><circle cx="9" cy="12" r="1.2"/><circle cx="15" cy="12" r="1.2"/><circle cx="9" cy="18" r="1.2"/><circle cx="15" cy="18" r="1.2"/>',
  star: '<path d="M12 2.8l2.85 5.8 6.4.93-4.63 4.5 1.1 6.37L12 17.4l-5.72 3 1.1-6.37-4.63-4.5 6.4-.93z"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  bell: '<path d="M18 8a6 6 0 1 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0"/>',
  alarm: '<circle cx="12" cy="13.5" r="7.5"/><path d="M12 10v3.6l2.4 1.5M5.3 3.4 2.6 6.1M18.7 3.4l2.7 2.7M7 19.6l-1.3 1.4M17 19.6l1.3 1.4"/>',
  volume: '<path d="M11 5 6 9H3v6h3l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/>',
  vibrate: '<rect x="8" y="3" width="8" height="18" rx="2"/><path d="M4 8v8M20 8v8"/>',
  hourglass: '<path d="M6 2h12M6 22h12M7 2c0 5 10 5 10 10S7 17 7 22M17 2c0 5-10 5-10 10s10 5 10 10"/>',
  repeat: '<path d="M17 2l4 4-4 4"/><path d="M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4"/><path d="M21 13v2a3 3 0 0 1-3 3H3"/>',
  calendar: '<rect x="3" y="4.5" width="18" height="17" rx="3"/><path d="M16 2.5v4M8 2.5v4M3 10h18"/>',
  flame: '<path d="M12 22c4 0 7-2.7 7-7 0-4-3-6.5-4-10-2 1.5-3 3.5-3 6-1-1-2-2-2.5-3.5C7 10 5 12.3 5 15c0 4.3 3 7 7 7z"/>',
  trash: '<path d="M3 6h18M8 6V4h8v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/>',
  copy: '<rect x="9" y="9" width="12" height="12" rx="2.5"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
  move: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  play: '<path d="M7 4.5v15l12-7.5z"/>', pause: '<path d="M8 5v14M16 5v14"/>', stop: '<rect x="6" y="6" width="12" height="12" rx="2"/>',
  home: '<path d="M3 11l9-7 9 7v9a2 2 0 0 1-2 2h-4v-6h-6v6H5a2 2 0 0 1-2-2z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  leaf: '<path d="M11 20A7 7 0 0 1 4 13c0-6 6-10 16-10 0 10-4 16-10 16"/><path d="M4 21c3-6 7-9 11-11"/>',
  target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
  chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  download: '<path d="M12 3v12M7 10l5 5 5-5M5 21h14"/>', upload: '<path d="M12 21V9M7 14l5-5 5 5M5 3h14"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/>', moon: '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>',
  sparkle: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z"/>',
  sort: '<path d="M3 6h18M6 12h12M10 18h4"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01"/>',
  help: '<circle cx="12" cy="12" r="10"/><path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3M12 17h.01"/>',
  coffee: '<path d="M17 8h1a4 4 0 0 1 0 8h-1M3 8h14v9a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4zM6 1v3M10 1v3M14 1v3"/>',
  moonstar: '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9z"/>',
  undo: '<path d="M9 14L4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>',
  note: '<path d="M14.5 3H7a3 3 0 0 0-3 3v12a3 3 0 0 0 3 3h10a3 3 0 0 0 3-3V8.5z"/><path d="M14.5 3v3.5a2 2 0 0 0 2 2H20M8 13h8M8 17h5"/>',
  pin: '<path d="M12 16.5V22M8.5 3h7l-1 5.5 3 3V14h-11v-2.5l3-3z"/>',
};
export const icon = (n, cls = '') => `<svg class="i ${cls}" viewBox="0 0 24 24" aria-hidden="true">${P[n] || ''}</svg>`;

export function haptic(ms = 10) { if (prefs.haptics) try { navigator.vibrate?.(ms); } catch {} }

// ---------- audio cue (tiny synth, no files) ----------
let actx = null;
export function chime(kind = 'done') {
  if (!prefs.sounds) return;
  try {
    actx ||= new (window.AudioContext || window.webkitAudioContext)();
    const notes = kind === 'big' ? [523, 659, 784, 1047] : [660, 990];
    notes.forEach((f, i) => {
      const o = actx.createOscillator(), g = actx.createGain();
      o.type = 'sine'; o.frequency.value = f;
      const t0 = actx.currentTime + i * 0.09;
      g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(0.12, t0 + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.35);
      o.connect(g).connect(actx.destination); o.start(t0); o.stop(t0 + 0.4);
    });
  } catch {}
}

// ---------- toasts ----------
export function toast(msg, { action, onAction, type = '', ms = action ? 5000 : 3200 } = {}) {
  let box = $('.toasts');
  if (!box) { box = document.createElement('div'); box.className = 'toasts'; box.setAttribute('aria-live', 'polite'); document.body.appendChild(box); }
  // a newer message replaces an identical older one instead of stacking
  for (const o of box.children) if (o.firstChild?.textContent === msg) o.remove();
  const el = document.createElement('div');
  el.className = 'toast ' + type; el.setAttribute('role', type === 'err' ? 'alert' : 'status');
  el.innerHTML = `<span>${esc(msg)}</span>${action ? `<button type="button">${esc(action)}</button>` : ''}`;
  box.appendChild(el);
  const kill = () => { el.classList.add('out'); setTimeout(() => el.remove(), 260); };
  if (action) el.querySelector('button').onclick = () => { kill(); onAction?.(); };
  setTimeout(kill, ms);
  while (box.children.length > 2) box.firstChild.remove();
}

// ---------- sheets ----------
const stack = [];
let popping = false, ignorePops = 0;
let rootBack = null;
export const setRootBack = fn => { rootBack = fn; };
export const sheetCount = () => stack.length;
addEventListener('popstate', e => {
  if (ignorePops > 0) { ignorePops--; return; }
  const top = stack[stack.length - 1];
  if (top) { popping = true; top.close(); popping = false; return; }
  rootBack?.(e); // back pressed with no sheet open: the app decides (tab -> Today -> "press again to exit")
});
export function sheet({ title = '', body = '', foot = '', full = false, onClose, label, actions = '' } = {}) {
  const scrim = document.createElement('div'); scrim.className = 'scrim';
  const el = document.createElement('div');
  el.className = 'sheet' + (full ? ' full' : '');
  el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', label || title);
  el.innerHTML = `<div class="grab" aria-hidden="true"></div><header><h3>${esc(title)}</h3>${actions}<button class="iconbtn" data-close aria-label="${esc(t('close'))}">${icon('x')}</button></header><div class="body">${body}</div>${foot ? `<footer>${foot}</footer>` : ''}`;
  document.body.append(scrim, el);
  const prevFocus = document.activeElement;
  let closed = false, pushed = false;
  const api = {
    el, body: $('.body', el),
    close(result) {
      if (closed) return; closed = true;
      const i = stack.indexOf(api); if (i >= 0) stack.splice(i, 1);
      if (!popping && pushed) { ignorePops++; try { history.back(); } catch { ignorePops--; } }
      el.classList.add('closing'); scrim.classList.add('closing');
      setTimeout(() => { el.remove(); scrim.remove(); }, 220);
      onClose?.(result);
      try { prevFocus?.focus?.({ preventScroll: true }); } catch {}
    },
    setTitle(s) { $('header h3', el).textContent = s; },
  };
  stack.push(api);
  try { history.pushState({ sheet: stack.length, g: history.state?.g || 0 }, ''); pushed = true; } catch {}
  scrim.onclick = () => api.close();
  el.querySelector('[data-close]').onclick = () => api.close();
  el.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); api.close(); } });
  // swipe down on the grab bar/header to close
  let y0 = null;
  const hdr = el.querySelector('header'), grab = el.querySelector('.grab');
  for (const h of [hdr, grab]) {
    h.addEventListener('touchstart', e => { y0 = e.touches[0].clientY; }, { passive: true });
    h.addEventListener('touchmove', e => { if (y0 == null) return; const dy = e.touches[0].clientY - y0; if (dy > 0) el.style.transform = `translateY(${dy}px)`; }, { passive: true });
    h.addEventListener('touchend', e => { const dy = (e.changedTouches[0].clientY - (y0 ?? 0)); el.style.transform = ''; if (y0 != null && dy > 90) api.close(); y0 = null; });
  }
  setTimeout(() => { const f = el.querySelector('[autofocus]') || el.querySelector('[data-close]'); f?.focus({ preventScroll: true }); }, 60);
  return api;
}
export const closeAllSheets = () => [...stack].reverse().forEach(s => s.close());
export const closeTopSheet = () => stack[stack.length - 1]?.close();

// Keep a short line on one line: shrink the font a little (down to `min` px) until it fits.
// If it still doesn't fit, wrap it into two balanced lines, so the second line is never one stray word.
export function fitLine(el, { min = 12 } = {}) {
  if (!el) return { destroy() {} };
  let lastW = -1;
  const fit = (force) => {
    if (!el.isConnected) { ro.disconnect(); return; }
    const w = el.clientWidth;
    if (!force && w === lastW) return;
    lastW = w;
    el.classList.remove('two'); el.style.fontSize = '';
    let fs = parseFloat(getComputedStyle(el).fontSize);
    while (el.scrollWidth > el.clientWidth + 1 && fs > min) { fs = Math.max(min, fs - 0.5); el.style.fontSize = fs + 'px'; }
    if (el.scrollWidth > el.clientWidth + 1) { el.style.fontSize = ''; el.classList.add('two'); }
  };
  const ro = new ResizeObserver(() => fit());
  ro.observe(el.parentElement || el);
  fit(true);
  document.fonts?.ready.then(() => el.isConnected && fit(true));
  return { destroy: () => ro.disconnect() };
}

// Choice dialog -> Promise<value|null>
export function choose({ title, text = '', options }) {
  return new Promise(res => {
    let val = null;
    const s = sheet({
      title,
      body: `${text ? `<p style="color:var(--ink2);margin:0 0 12px">${esc(text)}</p>` : ''}<div style="display:grid;gap:8px">${options.map((o, i) =>
        `<button class="btn block ${o.cls || ''}" data-i="${i}">${esc(o.label)}</button>`).join('')}</div>`,
      onClose: () => res(val),
    });
    $$('[data-i]', s.el).forEach(b => b.onclick = () => { val = options[+b.dataset.i].value; s.close(); });
  });
}

// ---------- date picker ----------
export function pickDate(initial, { title = t('pickDate') } = {}) {
  return new Promise(res => {
    let val = null;
    let view = monthStart(initial || today(), cal());
    const quick = [['today', 0], ['tomorrow', 1], ['in2', 2], ['nextWeek', 7]];
    const s = sheet({ title, body: `<div class="chips" style="margin-bottom:10px">${quick.map(([k, n]) => `<button data-q="${n}">${esc(t(k))}</button>`).join('')}</div><div class="pk"></div>`, onClose: () => res(val) });
    const pk = $('.pk', s.el);
    const draw = () => {
      pk.innerHTML = `<div class="mhead"><button class="iconbtn" data-m="-1" aria-label="${esc(t('prevMonth'))}">${icon(getLang() === 'fa' ? 'right' : 'left')}</button><h3>${esc(fmtMonth(addDays(view, 10)))}</h3><button class="iconbtn" data-m="1" aria-label="${esc(t('nextMonth'))}">${icon(getLang() === 'fa' ? 'left' : 'right')}</button></div>${monthGrid(view, { sel: initial })}`;
      $$('[data-m]', pk).forEach(b => b.onclick = () => { view = shiftMonth(view, cal(), +b.dataset.m); draw(); });
      $$('[data-k]', pk).forEach(b => b.onclick = () => { val = b.dataset.k; s.close(); });
    };
    $$('[data-q]', s.el).forEach(b => b.onclick = () => { val = addDays(today(), +b.dataset.q); s.close(); });
    draw();
  });
}
export function weekdayOrder() { const ws = prefs.weekStart ?? 6; return [0, 1, 2, 3, 4, 5, 6].map(i => (ws + i) % 7); }
export function monthGrid(start, { sel, info = {} } = {}) {
  const end = monthEnd(start, cal());
  const order = weekdayOrder();
  const lead = order.indexOf(weekday(start));
  const tk = today();
  let h = order.map(d => `<div class="h" aria-hidden="true">${esc(t('wd')[d])}</div>`).join('');
  for (let i = 0; i < lead; i++) h += '<button class="out" tabindex="-1" aria-hidden="true"></button>';
  for (const k of rangeKeys(start, end)) {
    const inf = info[k];
    const cls = [k === tk && 'today', k === sel && 'sel', k < tk && 'past', inf?.met && 'met'].filter(Boolean).join(' ');
    const dl = fmtDate(k, { weekday: 'long', day: 'numeric', month: 'long' });
    const lab = inf ? t('dayCell', { d: dl, n: num(inf.n), c: num(inf.c) }) : dl;
    h += `<button class="${cls}" data-k="${k}" aria-label="${esc(lab)}"${k === sel ? ' aria-current="date"' : ''}><span>${dayNum(k)}</span>${inf && inf.n ? `<span class="bar"><i style="width:${Math.round(100 * inf.c / inf.n)}%"></i></span>` : ''}</button>`;
  }
  return `<div class="mgrid" role="group">${h}</div>`;
}

// ---------- confetti (tiny, respects reduced motion) ----------
export function confetti() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const c = document.createElement('canvas'); c.className = 'confetti';
  document.body.appendChild(c);
  const dpr = devicePixelRatio || 1; c.width = innerWidth * dpr; c.height = innerHeight * dpr;
  const x = c.getContext('2d'); x.scale(dpr, dpr);
  const css = getComputedStyle(document.documentElement);
  const cols = [css.getPropertyValue('--acc'), css.getPropertyValue('--acc2'), '#f59f00', '#e64980', '#40c057'];
  const ps = Array.from({ length: 90 }, () => ({ x: innerWidth / 2, y: innerHeight * 0.45, vx: (Math.random() - .5) * 12, vy: -Math.random() * 13 - 4, r: Math.random() * 6 + 3, c: cols[Math.floor(Math.random() * cols.length)], a: Math.random() * 6, va: (Math.random() - .5) * .3 }));
  let f = 0;
  const step = () => {
    x.clearRect(0, 0, innerWidth, innerHeight);
    for (const p of ps) { p.vy += .35; p.vx *= .99; p.x += p.vx; p.y += p.vy; p.a += p.va; x.save(); x.translate(p.x, p.y); x.rotate(p.a); x.fillStyle = p.c; x.fillRect(-p.r / 2, -p.r / 4, p.r, p.r / 2); x.restore(); }
    if (++f < 110) requestAnimationFrame(step); else c.remove();
  };
  step();
}
export function xpFly(el, n) {
  if (!el || !n) return;
  const r = el.getBoundingClientRect();
  const s = document.createElement('div'); s.className = 'xpfly'; s.textContent = '+' + num(n); s.dir = 'ltr';
  s.style.left = (r.left + r.width / 2 - 14) + 'px'; s.style.top = (r.top - 8) + 'px';
  document.body.appendChild(s); setTimeout(() => s.remove(), 1000);
}

// download helper (works in installed PWAs)
export function download(name, text, type) {
  if (window.GaamAndroid?.saveFile) { try { window.GaamAndroid.saveFile(name, type || 'application/octet-stream', text); return; } catch {} }
  const blob = new Blob([text], { type });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
}
export async function shareOrDownload(name, text, type) {
  if (window.GaamAndroid?.saveFile) return download(name, text, type);
  try {
    const file = new File([text], name, { type });
    if (navigator.canShare?.({ files: [file] }) && /Android|iPhone|iPad/i.test(navigator.userAgent)) { await navigator.share({ files: [file], title: name }); return; }
  } catch (e) { if (e.name === 'AbortError') return; }
  download(name, text, type);
}
