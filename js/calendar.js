// Calendar view (Jalali or Gregorian month grid) + routine manager.
import * as S from './store.js';
import { t, num, fmtMonth, fmtDate, fmtTime, fmtDurShort, dirOf, getLang, cal } from './i18n.js';
import { today, addDays, monthStart, monthEnd, shiftMonth, rangeKeys, weekday } from './dates.js';
import { $, $$, esc, icon, sheet, monthGrid, choose, toast, weekdayOrder, haptic } from './ui.js';
import { view as todayView } from './today.js';
import { timeButton, bindTimeButton, isAlarmButton } from './timepicker.js';

let month = null, monthCal = null;
let sel = null, seenDay = null;
const ruleText = r => {
  if (!r) return '';
  const n = r.interval > 1 ? num(r.interval) + ' ' : '';
  if (r.freq === 'daily') return r.interval > 1 ? `${t('everyN')} ${n}${t('days')}` : t('rDaily');
  if (r.freq === 'weekly') return r.interval > 1 ? `${t('everyN')} ${n}${getLang() === 'fa' ? 'هفته' : 'weeks'}` : t('rWeekly');
  if (r.freq === 'monthly') return t('rMonthly');
  if (r.freq === 'weekdays') return weekdayOrder().filter(d => (r.days || []).includes(d)).map(d => t('wd')[d]).join(getLang() === 'fa' ? '، ' : ', ');
  return '';
};

export async function renderCalendar(el, { syncDot }) {
  const c = cal();
  const tk = today();
  // follow the day chosen on the Today tab; re-anchor the month when the calendar system changes
  if (todayView.day && todayView.day !== seenDay) { sel = seenDay = todayView.day; month = null; }
  sel ||= tk;
  if (!month || monthCal !== c) { month = monthStart(sel, c); monthCal = c; }
  const start = monthStart(month, c), end = monthEnd(start, c);
  const [tasks, stats, series, selTasks] = await Promise.all([S.getRange(start, end), S.statsRange(start, end), S.allSeries(), S.getRange(sel, sel)]);
  const info = {};
  const ids = new Set(tasks.map(x => x.id));
  for (const k of rangeKeys(start, end)) info[k] = { n: 0, c: 0, met: false };
  for (const x of tasks) { info[x.date].n++; if (x.done) info[x.date].c++; }
  // routines not yet materialised still show up in the month
  const virt = (k, known) => series.filter(s => S.seriesMatches(s, k) && !known.has(s.id + '_' + k.replace(/-/g, '')));
  for (const k of rangeKeys(start, end)) info[k].n += virt(k, ids).length;
  for (const s of stats) if (info[s.id]) info[s.id].met = s.met;
  const fa = getLang() === 'fa';
  const active = series.filter(s => !s.end || s.end >= tk);
  const showPill = sel !== tk || monthStart(tk, c) !== start;
  const agenda = S.sortTasks(selTasks, 'auto').sort((a, b) => a.done - b.done);
  const ghosts = virt(sel, new Set(selTasks.map(x => x.id)));
  const total = agenda.length + ghosts.length;
  el.innerHTML = `<section class="view">
    <header class="top"><div class="hello"><small>${esc(t('navCalendar'))}</small><h1>${esc(fmtMonth(addDays(start, 10)))}</h1></div>
      <button class="iconbtn" data-act="search" aria-label="${esc(t('search'))}">${icon('search')}</button>${syncDot}
      <button class="iconbtn" data-act="settings" aria-label="${esc(t('settings'))}">${icon('gear')}</button></header>
    <div class="card cal">
      <div class="mhead"><button class="iconbtn" data-m="-1" aria-label="${esc(t('prevMonth'))}">${icon(fa ? 'right' : 'left')}</button>
      ${showPill ? `<button class="pill-today" data-m="0" aria-label="${esc(t('backToToday'))}">${icon('undo', 'xs')}${esc(t('today'))}</button>` : '<span></span>'}
      <button class="iconbtn" data-m="1" aria-label="${esc(t('nextMonth'))}">${icon(fa ? 'left' : 'right')}</button></div>
      ${monthGrid(start, { sel, info })}
    </div>
    <section class="agenda" aria-live="polite">
      <div class="ahead"><h2>${esc(fmtDate(sel, { weekday: 'long', day: 'numeric', month: 'long' }))} <small>${esc(t('nTasks', { n: num(total) }))}</small></h2>
        <button class="chipbtn on" data-act="add" aria-label="${esc(t('addToDay'))}">${icon('plus', 'xs')} ${esc(t('addToDay'))}</button>
        <button class="chipbtn" data-act="open" aria-label="${esc(t('openDay'))}">${icon(fa ? 'left' : 'right', 'xs')}</button></div>
      ${total ? `<ul class="list">${agenda.map(x => `<li data-id="${esc(x.id)}"><button class="arow${x.done ? ' done' : ''}${x.prio ? ' p' + x.prio : ''}" data-t="${esc(x.id)}" aria-label="${esc(t('openTask', { t: x.title }))}">
          <i class="dotp" aria-hidden="true"></i><span class="tt" dir="${dirOf(x.title)}">${esc(x.title)}</span>${x.mit ? icon('star', 'xs') : ''}${x.seriesId ? icon('repeat', 'xs') : ''}${x.rem ? `<small>${esc(fmtTime(x.rem))}</small>` : ''}${x.est ? `<small>${esc(fmtDurShort(x.est))}</small>` : ''}</button></li>`).join('')}
        ${ghosts.map(s => `<li><button class="arow ghost${s.prio ? ' p' + s.prio : ''}" data-act="open"><i class="dotp" aria-hidden="true"></i><span class="tt" dir="${dirOf(s.title)}">${esc(s.title)}</span>${icon('repeat', 'xs')}${s.rem ? `<small>${esc(fmtTime(s.rem))}</small>` : ''}</button></li>`).join('')}</ul>`
        : `<p class="hint" style="margin:0 4px">${esc(t('calEmpty'))}</p>`}
    </section>
    <details class="routines" ${active.length && active.length <= 4 ? 'open' : ''}><summary class="sec"><h2>${icon('repeat', 's')} ${esc(t('routines'))} <span class="cnt">${num(active.length)}</span></h2>
      <button class="chipbtn" data-act="newr">${icon('plus', 'xs')} ${esc(t('addRoutine'))}</button></summary>
    ${active.length ? `<ul class="list">${active.map(s => `<li class="task${s.prio ? ' p' + s.prio : ''}"><div class="tin"><div class="tb" role="button" tabindex="0" data-s="${esc(s.id)}" style="padding-inline-start:14px" aria-label="${esc(t('edit') + ': ' + s.title)}">
      <span class="tt" dir="${dirOf(s.title)}">${esc(s.title)}</span><span class="meta"><span>${icon('repeat', 'xs')}${esc(ruleText(s.rule))}</span>${s.rem ? `<span>${icon(s.alarm ? 'alarm' : 'bell', 'xs')}${esc(fmtTime(s.rem))}</span>` : ''}${s.est ? `<span>${icon('hourglass', 'xs')}${esc(fmtDurShort(s.est))}</span>` : ''}</span></div></div></li>`).join('')}</ul>`
      : `<div class="empty">${icon('repeat')}${esc(t('noRoutines'))}</div>`}</details>
  </section>`;
  const selected = agenda;
  el.onclick = async e => {
    const b = e.target.closest('[data-m],[data-k],[data-act],[data-s],[data-t]');
    if (!b) return;
    if (b.dataset.m != null) {
      if (b.dataset.m === '0') { sel = tk; month = monthStart(tk, c); } else month = shiftMonth(start, c, +b.dataset.m);
      haptic(5); return window.gaam.render();
    }
    if (b.dataset.k) {
      if (b.dataset.k === sel) { todayView.day = sel; return window.gaam.go('today'); } // second tap opens the day
      sel = b.dataset.k; haptic(5); return window.gaam.render();
    }
    if (b.dataset.t) { const { openEditor } = await import('./today.js'); return openEditor(selected.find(x => x.id === b.dataset.t)); }
    const a = b.dataset.act;
    if (a === 'settings') return window.gaam.openSettings();
    if (a === 'search') return (await import('./search.js')).openSearch();
    if (a === 'open') { todayView.day = sel; return window.gaam.go('today'); }
    if (a === 'add') { const { openEditor } = await import('./today.js'); return openEditor(null, { date: sel }); }
    if (a === 'newr') { e.preventDefault(); return newRoutine(); }
    if (b.dataset.s) return editRoutine(series.find(s => s.id === b.dataset.s));
  };
  el.onkeydown = e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('.tb')) { e.preventDefault(); e.target.click(); } };
  // swipe the month grid to change month
  const g = $('.cal', el); let sx = null, sy = 0;
  g.addEventListener('touchstart', e => { sx = e.touches[0].clientX; sy = e.touches[0].clientY; }, { passive: true });
  g.addEventListener('touchend', e => {
    if (sx == null) return; const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy; sx = null;
    if (Math.abs(dx) < 60 || Math.abs(dy) > Math.abs(dx)) return;
    const dir = (dx < 0 ? 1 : -1) * (fa ? -1 : 1);
    month = shiftMonth(start, c, dir); window.gaam.render();
  });
}
export function selectDay(k) { sel = k; month = null; }

async function newRoutine() {
  const { openEditor } = await import('./today.js');
  openEditor(null, { date: today() });
  // preselect "every day" for convenience
  setTimeout(() => document.querySelector('[data-rep="daily"]')?.click(), 80);
}

async function editRoutine(s) {
  if (!s) return;
  const f = { title: s.title, prio: s.prio || 0, est: s.est || 0, rem: s.rem || '', alarm: !!s.alarm, notes: s.notes || '', rule: { ...s.rule } };
  const sh = sheet({ title: t('routines'), body: `
    <input id="rsT" class="inp big" dir="auto" value="${esc(f.title)}" aria-label="${esc(t('title'))}">
    <div class="field"><span class="lbl">${esc(t('repeat'))}</span><div class="tag">${icon('repeat', 'xs')} ${esc(ruleText(f.rule))}</div></div>
    <div class="field"><span class="lbl">${esc(t('prio'))}</span><div class="seg prio">${[1, 2, 3, 0].map(p => `<button type="button" data-p="${p}" data-v="${p}" aria-pressed="${f.prio === p}">${esc(t('p' + p))}</button>`).join('')}</div></div>
    <div class="row"><div class="field grow"><label for="rsE">${esc(t('estimate'))} (${esc(t('minutes'))})</label><input id="rsE" type="number" min="0" max="1440" class="inp" value="${f.est || ''}"></div>
    <div class="field grow"><label for="rsR">${esc(t('reminder'))}</label>${timeButton('rsR', f.rem, { alarm: f.alarm })}</div></div>
    <p class="hint">${esc(t('wholeSeries'))}</p>`,
    foot: `<button class="btn danger" data-del>${icon('trash', 's')}</button><button class="btn pri" data-save>${esc(t('save'))}</button>` });
  $$('[data-p]', sh.el).forEach(b => b.onclick = () => { f.prio = +b.dataset.p; $$('[data-p]', sh.el).forEach(x => x.setAttribute('aria-pressed', String(x === b))); });
  $('[data-del]', sh.el).setAttribute('aria-label', t('delete'));
  bindTimeButton($('#rsR', sh.el));
  $('[data-save]', sh.el).onclick = async () => {
    const title = $('#rsT', sh.el).value.trim(); if (!title) return toast(t('titleRequired'), { type: 'err' });
    const fields = { title, prio: f.prio, est: parseInt($('#rsE', sh.el).value, 10) || 0, rem: $('#rsR', sh.el).dataset.v || '', alarm: isAlarmButton($('#rsR', sh.el)), notes: f.notes, steps: s.steps || [], repeat: s.rule, cal: s.cal };
    await S.editSeriesFrom({ seriesId: s.id, date: today() > s.start ? today() : s.start, id: '' }, fields);
    sh.close(); toast(t('saved'));
  };
  $('[data-del]', sh.el).onclick = async () => {
    const ok = await choose({ title: t('seriesQDel'), text: s.title, options: [{ label: t('delete'), value: true, cls: 'danger' }, { label: t('cancel'), value: false }] });
    if (!ok) return;
    await S.deleteSeries(s); sh.close(); toast(t('deleted'));
  };
}
