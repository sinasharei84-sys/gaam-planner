// Calendar view (Jalali or Gregorian month grid) + routine manager.
import * as S from './store.js';
import { t, num, fmtMonth, fmtTime, fmtDurShort, dirOf, getLang, cal } from './i18n.js';
import { today, addDays, monthStart, monthEnd, shiftMonth, rangeKeys, weekday } from './dates.js';
import { $, $$, esc, icon, sheet, monthGrid, choose, toast, weekdayOrder, haptic } from './ui.js';
import { view as todayView } from './today.js';

let month = null;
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
  month ||= monthStart(todayView.day || today(), cal());
  const c = cal();
  const start = monthStart(month, c), end = monthEnd(start, c);
  const [tasks, stats, series] = await Promise.all([S.getRange(start, end), S.statsRange(start, end), S.allSeries()]);
  const info = {};
  const ids = new Set(tasks.map(x => x.id));
  for (const k of rangeKeys(start, end)) info[k] = { n: 0, c: 0, met: false };
  for (const x of tasks) { info[x.date].n++; if (x.done) info[x.date].c++; }
  // routines not yet materialised still show up in the month
  for (const k of rangeKeys(start, end)) for (const s of series) if (S.seriesMatches(s, k) && !ids.has(s.id + '_' + k.replace(/-/g, ''))) info[k].n++;
  for (const s of stats) if (info[s.id]) info[s.id].met = s.met;
  const fa = getLang() === 'fa';
  const active = series.filter(s => !s.end || s.end >= today());
  el.innerHTML = `<section class="view">
    <header class="top"><div class="hello"><small>${esc(t('navCalendar'))}</small><h1>${esc(fmtMonth(addDays(start, 10)))}</h1></div>${syncDot}
      <button class="iconbtn" data-act="settings" aria-label="${esc(t('settings'))}">${icon('gear')}</button></header>
    <div class="card cal">
      <div class="mhead"><button class="iconbtn" data-m="-1" aria-label="${esc(t('prevMonth'))}">${icon(fa ? 'right' : 'left')}</button>
      <button class="chipbtn" data-m="0">${esc(t('goToday'))}</button>
      <button class="iconbtn" data-m="1" aria-label="${esc(t('nextMonth'))}">${icon(fa ? 'left' : 'right')}</button></div>
      ${monthGrid(start, { sel: todayView.day || today(), info })}
    </div>
    <div class="sec"><h2>${icon('repeat', 's')} ${esc(t('routines'))} <span class="cnt">${num(active.length)}</span></h2>
      <button class="chipbtn on" data-act="newr">${icon('plus', 'xs')} ${esc(t('addRoutine'))}</button></div>
    ${active.length ? `<ul class="list">${active.map(s => `<li class="task${s.prio ? ' p' + s.prio : ''}"><div class="tb" role="button" tabindex="0" data-s="${esc(s.id)}" style="padding-inline-start:14px" aria-label="${esc(t('edit') + ': ' + s.title)}">
      <span class="tt" dir="${dirOf(s.title)}">${esc(s.title)}</span><span class="meta"><span>${icon('repeat', 'xs')}${esc(ruleText(s.rule))}</span>${s.rem ? `<span>${icon('bell', 'xs')}${esc(fmtTime(s.rem))}</span>` : ''}${s.est ? `<span>${icon('hourglass', 'xs')}${esc(fmtDurShort(s.est))}</span>` : ''}</span></div></li>`).join('')}</ul>`
      : `<div class="empty">${icon('repeat')}${esc(t('noRoutines'))}</div>`}
  </section>`;
  el.onclick = async e => {
    const b = e.target.closest('[data-m],[data-k],[data-act],[data-s]');
    if (!b) return;
    if (b.dataset.m != null) { month = b.dataset.m === '0' ? monthStart(today(), c) : shiftMonth(start, c, +b.dataset.m); haptic(5); return window.gaam.render(); }
    if (b.dataset.k) { todayView.day = b.dataset.k; return window.gaam.go('today'); }
    if (b.dataset.act === 'settings') return window.gaam.openSettings();
    if (b.dataset.act === 'newr') return newRoutine();
    if (b.dataset.s) return editRoutine(series.find(s => s.id === b.dataset.s));
  };
  el.onkeydown = e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('.tb')) { e.preventDefault(); e.target.click(); } };
}

async function newRoutine() {
  const { openEditor } = await import('./today.js');
  openEditor(null, { date: today() });
  // preselect "every day" for convenience
  setTimeout(() => document.querySelector('[data-rep="daily"]')?.click(), 80);
}

async function editRoutine(s) {
  if (!s) return;
  const f = { title: s.title, prio: s.prio || 0, est: s.est || 0, rem: s.rem || '', notes: s.notes || '', rule: { ...s.rule } };
  const sh = sheet({ title: t('routines'), body: `
    <input id="rsT" class="inp big" dir="auto" value="${esc(f.title)}" aria-label="${esc(t('title'))}">
    <div class="field"><span class="lbl">${esc(t('repeat'))}</span><div class="tag">${icon('repeat', 'xs')} ${esc(ruleText(f.rule))}</div></div>
    <div class="field"><span class="lbl">${esc(t('prio'))}</span><div class="seg prio">${[1, 2, 3, 0].map(p => `<button type="button" data-p="${p}" data-v="${p}" aria-pressed="${f.prio === p}">${esc(t('p' + p))}</button>`).join('')}</div></div>
    <div class="row"><div class="field grow"><label for="rsE">${esc(t('estimate'))} (${esc(t('minutes'))})</label><input id="rsE" type="number" min="0" max="1440" class="inp" value="${f.est || ''}"></div>
    <div class="field grow"><label for="rsR">${esc(t('reminder'))}</label><input id="rsR" type="time" class="inp" dir="ltr" value="${esc(f.rem)}"></div></div>
    <p class="hint">${esc(t('wholeSeries'))}</p>`,
    foot: `<button class="btn danger" data-del>${icon('trash', 's')}</button><button class="btn pri" data-save>${esc(t('save'))}</button>` });
  $$('[data-p]', sh.el).forEach(b => b.onclick = () => { f.prio = +b.dataset.p; $$('[data-p]', sh.el).forEach(x => x.setAttribute('aria-pressed', String(x === b))); });
  $('[data-del]', sh.el).setAttribute('aria-label', t('delete'));
  $('[data-save]', sh.el).onclick = async () => {
    const title = $('#rsT', sh.el).value.trim(); if (!title) return toast(t('titleRequired'), { type: 'err' });
    const fields = { title, prio: f.prio, est: parseInt($('#rsE', sh.el).value, 10) || 0, rem: $('#rsR', sh.el).value || '', notes: f.notes, steps: s.steps || [], repeat: s.rule, cal: s.cal };
    await S.editSeriesFrom({ seriesId: s.id, date: today() > s.start ? today() : s.start, id: '' }, fields);
    sh.close(); toast(t('saved'));
  };
  $('[data-del]', sh.el).onclick = async () => {
    const ok = await choose({ title: t('seriesQDel'), text: s.title, options: [{ label: t('delete'), value: true, cls: 'danger' }, { label: t('cancel'), value: false }] });
    if (!ok) return;
    await S.deleteSeries(s); sh.close(); toast(t('deleted'));
  };
}
