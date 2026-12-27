// Habits: yes/no and countable (e.g. 8 glasses of water, +1 button), habit stacking cue, forgiving streaks.
import * as S from './store.js';
import { t, num, fmtTime, dirOf, fmtDate } from './i18n.js';
import { today, addDays, weekday } from './dates.js';
import { $, $$, esc, icon, sheet, choose, toast, haptic, chime, xpFly, weekdayOrder } from './ui.js';
import { timeButton, bindTimeButton, isAlarmButton } from './timepicker.js';

const COLORS = ['#0e9488', '#4f46e5', '#e8590c', '#2b8a3e', '#d6336c', '#1c7ed6', '#f59f00', '#7950f2'];

export async function renderHabits(el, { syncDot }) {
  const tk = today();
  const from = addDays(tk, -60);
  const [hs, logs, archived] = await Promise.all([S.habits(), S.logsRange(from, tk), S.habits(true)]);
  const map = new Map(logs.map(l => [l.id, l]));
  const days = Array.from({ length: 7 }, (_, i) => addDays(tk, i - 6));
  const arch = archived.filter(h => h.archived);
  el.innerHTML = `<section class="view">
    <header class="top"><div class="hello"><small>${esc(fmtDate(tk, { weekday: 'long', day: 'numeric', month: 'long' }))}</small><h1>${esc(t('habits'))}</h1></div>${syncDot}
      <button class="iconbtn" data-act="settings" aria-label="${esc(t('settings'))}">${icon('gear')}</button></header>
    ${hs.length ? `<ul class="list">${hs.map(h => card(h, map, days, tk)).join('')}</ul>` : `<div class="empty">${icon('leaf')}${esc(t('noHabits'))}</div>`}
    <button class="btn pri block" style="margin-top:14px" data-act="new">${icon('plus', 's')} ${esc(t('newHabit'))}</button>
    ${arch.length ? `<details style="margin-top:18px"><summary class="hint" style="cursor:pointer">${esc(t('archived'))} (${num(arch.length)})</summary><ul class="list" style="margin-top:8px">${arch.map(h => `<li class="card hcard"><div class="info" data-edit="${esc(h.id)}" role="button" tabindex="0"><b dir="${dirOf(h.name)}">${esc(h.name)}</b></div></li>`).join('')}</ul></details>` : ''}
  </section>`;
  el.onclick = async e => {
    const b = e.target.closest('[data-act],[data-plus],[data-minus],[data-dayh],[data-edit]');
    if (!b) return;
    if (b.dataset.act === 'settings') return window.gaam.openSettings();
    if (b.dataset.act === 'new') return editHabit(null);
    if (b.dataset.edit) return editHabit(archived.find(h => h.id === b.dataset.edit));
    const id = b.dataset.plus || b.dataset.minus || b.dataset.dayh?.split('|')[0];
    const h = hs.find(x => x.id === id); if (!h) return;
    const target = h.type === 'count' ? h.target || 1 : 1;
    if (b.dataset.dayh) {
      const k = b.dataset.dayh.split('|')[1];
      if (k > tk) return;
      const v = map.get(S.logId(h.id, k))?.v || 0;
      haptic(8);
      await S.setHabit(h, k, v >= target ? 0 : target);
      return;
    }
    const v = map.get(S.logId(h.id, tk))?.v || 0;
    const nv = b.dataset.minus ? v - 1 : h.type === 'count' ? v + 1 : (v >= 1 ? 0 : 1);
    haptic(b.dataset.minus ? 6 : 14);
    await S.setHabit(h, tk, nv);
    if (nv >= target && v < target) { chime('done'); xpFly(b, S.HABIT_XP); }
  };
  el.onkeydown = e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[data-edit]')) { e.preventDefault(); e.target.click(); } };
}

function card(h, map, days, tk) {
  const target = h.type === 'count' ? h.target || 1 : 1;
  const v = map.get(S.logId(h.id, tk))?.v || 0;
  const streak = S.habitStreak(h, map, tk);
  const due = S.habitDue(h, tk);
  const done = v >= target;
  return `<li class="card hcard" style="--hc:${esc(h.color || 'var(--acc)')}">
    <div class="info" data-edit="${esc(h.id)}" role="button" tabindex="0" aria-label="${esc(t('editHabit') + ': ' + h.name)}">
      <b dir="${dirOf(h.name)}">${esc(h.name)}</b>
      <small>${[h.cue ? `<span dir="${dirOf(h.cue)}">${esc(h.cue)}</span>` : '', streak ? `🔥 ${esc(t('habitStreak', { n: num(streak) }))}` : '', !due ? esc(t('notScheduled')) : '', h.rem ? esc(fmtTime(h.rem) + (h.alarm ? ' · ' + t('kindAlarm') : '')) : ''].filter(Boolean).join(' · ')}</small>
      <div class="hweek">${days.map(k => {
        const lv = map.get(S.logId(h.id, k))?.v || 0;
        const rest = !S.habitDue(h, k);
        const cls = lv >= target ? 'on' : lv > 0 ? 'part' : rest ? 'rest' : '';
        return `<button class="${cls}" data-dayh="${esc(h.id)}|${k}" aria-label="${esc(t('toggleHabit', { t: h.name, d: fmtDate(k, { weekday: 'long' }) }))}" aria-pressed="${lv >= target}">${esc(t('wd')[weekday(k)])}</button>`;
      }).join('')}</div>
    </div>
    ${h.type === 'count' && v > 0 ? `<button class="hminus" data-minus="${esc(h.id)}" aria-label="${esc(t('minusOne', { t: h.name }))}">${icon('minus', 's')}</button>` : ''}
    <button class="hbtn${done ? ' on' : ''}" data-plus="${esc(h.id)}" aria-pressed="${done}" aria-label="${esc(h.type === 'count' ? t('plusOne', { t: h.name }) + ` (${num(v)}/${num(target)})` : t('toggleHabit', { t: h.name, d: t('today') }))}">
      ${h.type === 'count' ? (done ? icon('check') : `<span class="num" style="line-height:1.1;font-size:.95em"><span dir="ltr">+${num(1)}</span><br><small style="font-size:.72em;font-weight:600;opacity:.75">${num(v)}/${num(target)}</small></span>`) : icon('check')}</button>
  </li>`;
}

export function editHabit(h) {
  const isNew = !h;
  const f = h ? { ...h, days: [...(h.days || [])] } : { name: '', type: 'check', target: 8, unit: '', days: [], rem: '', cue: '', color: COLORS[Math.floor(Math.random() * COLORS.length)] };
  const s = sheet({ title: t(isNew ? 'newHabit' : 'editHabit'), full: true, body: `
    <input id="hN" class="inp big" dir="auto" value="${esc(f.name)}" placeholder="${esc(t('habitName'))}" aria-label="${esc(t('habitName'))}" ${isNew ? 'autofocus' : ''}>
    <div class="field"><span class="lbl">${esc(t('habitType'))}</span><div class="seg"><button type="button" data-ty="check" aria-pressed="${f.type === 'check'}">${esc(t('hCheck'))}</button><button type="button" data-ty="count" aria-pressed="${f.type === 'count'}">${esc(t('hCount'))}</button></div></div>
    <div class="row" id="hCountRow" ${f.type === 'count' ? '' : 'hidden'}><div class="field grow"><label for="hT">${esc(t('target'))}</label><input id="hT" type="number" min="1" max="999" class="inp" value="${f.target || 8}"></div>
      <div class="field grow"><label for="hU">${esc(t('unit'))}</label><input id="hU" class="inp" dir="auto" value="${esc(f.unit || '')}" placeholder="${esc(t('unitPh'))}"></div></div>
    <div class="field"><label for="hC">${esc(t('cue'))}</label><input id="hC" class="inp" dir="auto" value="${esc(f.cue || '')}" placeholder="${esc(t('cuePh'))}"></div>
    <div class="field"><span class="lbl">${esc(t('habitDays'))}</span><div class="dows">${weekdayOrder().map(d => `<button type="button" data-d="${d}" aria-pressed="${!f.days.length || f.days.includes(d)}" aria-label="${esc(t('wdLong')[d])}">${esc(t('wd')[d])}</button>`).join('')}</div></div>
    <div class="field"><label for="hR">${esc(t('reminder'))}</label>${timeButton('hR', f.rem || '', { alarm: !!f.alarm })}</div>
    <div class="field"><span class="lbl">${esc(t('color'))}</span><div class="swatches">${COLORS.map(c => `<button type="button" class="sw" data-c="${c}" style="background:${c}" aria-label="${esc(t('color'))} ${c}" aria-pressed="${f.color === c}"></button>`).join('')}</div></div>
    ${isNew ? '' : `<div class="actions"><button type="button" class="btn" data-arch>${esc(t(f.archived ? 'unarchive' : 'archive'))}</button><button type="button" class="btn danger" data-del>${icon('trash', 's')} ${esc(t('delete'))}</button></div>`}`,
    foot: `<button class="btn" data-cancel>${esc(t('cancel'))}</button><button class="btn pri" data-save>${esc(t('save'))}</button>` });
  const el = s.el;
  let days = f.days.length ? [...f.days] : [0, 1, 2, 3, 4, 5, 6];
  $$('[data-ty]', el).forEach(b => b.onclick = () => { f.type = b.dataset.ty; $$('[data-ty]', el).forEach(x => x.setAttribute('aria-pressed', String(x === b))); $('#hCountRow', el).hidden = f.type !== 'count'; });
  $$('[data-d]', el).forEach(b => b.onclick = () => { const d = +b.dataset.d; days = days.includes(d) ? days.filter(x => x !== d) : [...days, d]; if (!days.length) days = [d]; $$('[data-d]', el).forEach(x => x.setAttribute('aria-pressed', String(days.includes(+x.dataset.d)))); });
  $$('[data-c]', el).forEach(b => b.onclick = () => { f.color = b.dataset.c; $$('[data-c]', el).forEach(x => x.setAttribute('aria-pressed', String(x === b))); });
  bindTimeButton($('#hR', el));
  $('[data-cancel]', el).onclick = () => s.close();
  $('[data-save]', el).onclick = async () => {
    const name = $('#hN', el).value.trim(); if (!name) return toast(t('titleRequired'), { type: 'err' });
    const doc = { ...(h || { id: S.uid(), created: today(), order: Date.now() }), name, type: f.type, target: Math.max(1, parseInt($('#hT', el).value, 10) || 1), unit: $('#hU', el).value.trim(),
      cue: $('#hC', el).value.trim(), days: days.length === 7 ? [] : days.sort(), rem: $('#hR', el).dataset.v || '', alarm: isAlarmButton($('#hR', el)), color: f.color };
    await S.save('habits', doc); s.close(); toast(t('saved'));
  };
  $('[data-arch]', el)?.addEventListener('click', async () => { h.archived = !h.archived; await S.save('habits', h); s.close(); });
  $('[data-del]', el)?.addEventListener('click', async () => {
    const ok = await choose({ title: t('delete') + '?', text: h.name, options: [{ label: t('delete'), value: true, cls: 'danger' }, { label: t('cancel'), value: false }] });
    if (!ok) return; h.deleted = true; await S.save('habits', h); s.close(); toast(t('deleted'));
  });
}
