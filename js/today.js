// Today view: progress ring, Top 3, tasks with drag reorder, habits strip, quick add, editor, evening ritual.
import * as S from './store.js';
import { t, num, fmtDate, fmtTime, fmtDur, fmtDurShort, dayNum, dirOf, getLang, cal } from './i18n.js';
import { today, addDays, weekday, diffDays, calParts } from './dates.js';
import { $, $$, esc, icon, sheet, choose, pickDate, toast, haptic, chime, confetti, xpFly, weekdayOrder, fitLine } from './ui.js';
import { parseQuick } from './quickadd.js';
import { timeButton, setTimeButton, bindTimeButton, isAlarmButton } from './timepicker.js';

export const view = { day: null };
let root = null;
let renderToken = 0;
let nudgeFit = null; // one-line fit for the message under the score card (replaced on every render)

const tierName = n => t('t' + n);
const pctTxt = v => num(Math.round(v * 100)) + (getLang() === 'fa' ? '٪' : '%');

function greeting() {
  const h = new Date().getHours();
  return t(h < 4 ? 'gNight' : h < 12 ? 'gMorning' : h < 17 ? 'gAfternoon' : h < 22 ? 'gEvening' : 'gNight');
}
function dayTitle(k) {
  const d = diffDays(today(), k);
  if (d === 0) return t('today');
  if (d === 1) return t('tomorrow');
  return fmtDate(k, { weekday: 'long' });
}

export async function renderToday(el, { syncDot }) {
  root = el;
  const my = ++renderToken;
  const k = view.day || today();
  const tk = today();
  const [tasks, note, stats, habits, logs, overdue] = await Promise.all([
    S.getDay(k), S.getDayNote(k), S.allStats(), S.habits(), S.logsRange(k, k), k === tk ? S.overdue(tk) : [],
  ]);
  if (my !== renderToken) return;
  const st = stats.find(s => s.id === k) || await S.recomputeDay(k);
  const sm = new Map(stats.map(s => [s.id, s]));
  const streak = S.streakInfo(stats);
  const sorted = S.sortTasks(tasks.filter(x => !x.done), S.prefs.sort);
  const top3 = sorted.filter(x => x.mit);
  const rest = sorted.filter(x => !x.mit);
  const done = tasks.filter(x => x.done).sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0));
  const future = k > tk;
  const tracked = new Map();
  await Promise.all(tasks.map(async x => tracked.set(x.id, await S.trackedFor(x.id))));
  if (my !== renderToken) return;

  const order = weekdayOrder();
  const wStart = addDays(k, -order.indexOf(weekday(k)));
  const week = Array.from({ length: 7 }, (_, i) => addDays(wStart, i));
  const fa = getLang() === 'fa';

  // one short, honest, positive line (goal-gradient, fresh start, "eat the frog", self-compassion)
  const need = Math.max(0, Math.ceil(st.possible * S.SUCCESS - 1e-9) - st.xp);
  let msg = t('msgStart'), win = false;
  if (!st.possible) msg = k >= tk ? t('msgEmptyPlan') : t('msgRest');
  else if (st.xp === 0) {
    msg = top3.length ? t('msgFrog') : t('msgStart');
    if (k === tk && calParts(k, cal()).d === 1) msg = t('msgFreshMonth');
    else if (k === tk && weekday(k) === (S.prefs.weekStart ?? 6)) msg = t('msgFreshWeek');
  }
  else if (st.pct >= 1) { msg = t('msgCap'); win = true; }
  else if (st.met) { msg = t('msgGoal'); win = true; }
  else if (st.pct >= 0.6 || need <= 20) msg = t('msgClose', { n: num(need) });
  else if (st.mitTotal && st.mitDone === st.mitTotal && top3.length === 0) { msg = t('msgTop3Done'); win = true; }
  else msg = top3.length && !st.mitDone ? t('msgFrog') : t('msgGoing');
  if (future) msg = t('futureLocked');

  // planning fallacy check
  const openMin = sorted.reduce((s, x) => s + (x.est || 15), 0);
  const recent = stats.filter(s => s.id < tk && s.id >= addDays(tk, -14) && s.total);
  const rate = recent.length >= 3 ? Math.round(100 * recent.reduce((a, s) => a + s.done, 0) / recent.reduce((a, s) => a + s.total, 0)) : null;
  const over = k >= tk && openMin > 8 * 60;

  const P = 2 * Math.PI * 40;
  const frac = Math.min(1, st.pct || 0);
  const showPlan = (k === tk && new Date().getHours() >= 17) || k === addDays(tk, 1);
  const hDue = habits.filter(h => S.habitDue(h, k) && !(h.created && k < h.created));
  let swipeTip = false; try { swipeTip = !localStorage.getItem('gaamSwiped') && tasks.length > 0; } catch {}
  const hTot = hDue.length, hDone = hDue.filter(h => (logs.find(l => l.habitId === h.id)?.v || 0) >= (h.type === 'count' ? h.target || 1 : 1)).length;

  el.innerHTML = `
  <section class="view today" aria-labelledby="dayTitle">
    <header class="top">
      <div class="hello"><small>${esc(greeting())}${S.prefs.name ? (fa ? '، ' : ', ') + esc(S.prefs.name) : ''} · ${esc(fmtDate(k, { day: 'numeric', month: 'long' }))}</small>
      <h1 id="dayTitle">${esc(dayTitle(k))}${k !== tk ? ` <button class="pill-today" data-act="today" aria-label="${esc(t('backToToday'))}">${icon('undo', 'xs')}${esc(t('today'))}</button>` : ''}</h1></div>
      <button class="iconbtn" data-act="search" aria-label="${esc(t('search'))}">${icon('search')}</button>
      <button class="iconbtn" data-act="notes" aria-label="${esc(t('notes'))}">${icon('note')}</button>
      ${syncDot}
      <button class="iconbtn" data-act="settings" aria-label="${esc(t('settings'))}">${icon('gear')}</button>
    </header>
    <div class="week" role="group" aria-label="${esc(t('weekStrip'))}">
      <button class="iconbtn" data-act="wprev" aria-label="${esc(t('prevDay'))}">${icon(fa ? 'right' : 'left', 's')}</button>
      <div class="days">${week.map(d => {
        const s = sm.get(d);
        return `<button class="wd${d === k ? ' sel' : ''}${d === tk ? ' today' : ''}" data-day="${d}" aria-label="${esc(fmtDate(d))}"${d === k ? ' aria-current="date"' : ''}>
        <span>${esc(t('wd')[weekday(d)])}</span><b>${dayNum(d)}</b><i class="${s?.met ? 'met' : s?.total ? 'has' : ''}"></i></button>`;
      }).join('')}</div>
      <button class="iconbtn" data-act="wnext" aria-label="${esc(t('nextDay'))}">${icon(fa ? 'left' : 'right', 's')}</button>
    </div>

    <div class="card hero" data-act="stats" role="link" tabindex="0">
      <div class="ring${st.met ? ' met' : ''}" role="img" aria-label="${esc(t('dailyXp') + ': ' + pctTxt(st.pct || 0) + ' — ' + t('ofPts', { a: num(st.xp), b: num(st.possible) }))}">
        <svg viewBox="0 0 96 96"><circle class="bgc" cx="48" cy="48" r="40"/><circle class="fg" cx="48" cy="48" r="40" stroke-dasharray="${P}" stroke-dashoffset="${P * (1 - frac)}"/></svg>
        <div class="lbl"><div><b class="num">${st.possible ? pctTxt(st.pct) : '—'}</b><small>${esc(t('ringDone'))}</small></div></div>
      </div>
      <div class="kpis">
        <div class="kpi"><div class="ic acc">${icon('sparkle', 's')}</div><div><span>${esc(t('xp'))}</span><b class="num"><bdi dir="ltr">${num(st.xp)}<small> / ${num(st.possible)}</small></bdi></b></div></div>
        <div class="kpi"><div class="ic">${icon('check', 's')}</div><div><span>${esc(t('tasksDone'))}</span><b class="num">${num(st.done)}/${num(st.total)}</b></div></div>
        <div class="kpi"><div class="ic fire">${icon('flame', 's')}</div><div><span>${esc(t('streak'))}</span><b class="num">${num(streak.cur)} ${esc(t('days'))}</b></div></div>
      </div>
      <p class="nudge${win ? ' win' : ''}">${icon(win ? 'sparkle' : future ? 'info' : 'target', 's')}<span>${esc(msg)}</span></p>
      <span class="go" aria-hidden="true">${icon(fa ? 'left' : 'right', 'xs')}</span><span class="sr">${esc(t('openStats'))}</span>
    </div>

    ${hTot ? `<div class="sec tight"><h2>${icon('leaf', 's')} ${esc(t('habitsToday'))} <span class="cnt num">${num(hDone)}/${num(hTot)}</span></h2><button class="chipbtn" data-act="habits">${esc(t('allHabits'))}</button></div>
      <div class="hstrip">${hDue.map(h => habitChip(h, logs, k, future)).join('')}</div>` : ''}

    ${over ? `<div class="notice">${icon('alert', 's')}<span>${esc(rate != null ? t('overcommit', { p: fmtDur(openMin), r: num(rate) }) : t('overcommitNew', { p: fmtDur(openMin) }))}</span></div>` : ''}
    ${note.intention || note.startAt ? `<div class="card intent"><small>${esc(t('intention'))}</small><span dir="auto">${esc(note.intention || '')}</span>${note.startAt ? ` <span class="tag acc">${icon('clock', 'xs')} ${esc(fmtTime(note.startAt))}</span>` : ''}</div>` : ''}

    ${overdue.length ? `<details class="card overdue"><summary>${icon('clock', 's')}<span>${esc(t('overdueTitle', { n: num(overdue.length) }))}</span><button class="chipbtn on" data-act="rescue">${esc(t('rescueAll'))}</button>${icon('down', 's chev2')}</summary>
      <ul class="list" data-list="over">${overdue.map(x => taskRow(x, 0, false, true)).join('')}</ul></details>` : ''}

    <div class="sec"><h2>${icon('star', 's')} ${esc(t('top3'))} <span class="cnt num">${num(st.mitDone)}/${num(Math.max(st.mitTotal, 3))}</span></h2></div>
    ${top3.length ? `<ul class="list" data-list="mit">${top3.map(x => taskRow(x, tracked.get(x.id), future)).join('')}</ul>` : `<p class="hint">${esc(st.mitDone ? t('msgTop3Done') : t('emptyTop3'))}</p>`}

    <div class="sec"><h2>${icon('list', 's')} ${esc(t('tasks'))} <span class="cnt num">${num(rest.length)}</span></h2>
      <button class="chipbtn${S.prefs.sort === 'manual' ? ' on' : ''}" data-act="sort" aria-label="${esc(t('sortToggle'))}: ${esc(t(S.prefs.sort === 'manual' ? 'sortManual' : 'sortAuto'))}">${icon('sort', 'xs')} ${esc(t(S.prefs.sort === 'manual' ? 'sortManual' : 'sortAuto'))}</button></div>
    ${rest.length ? `<ul class="list" data-list="rest">${rest.map(x => taskRow(x, tracked.get(x.id), future)).join('')}</ul>`
      : (!tasks.length ? `<div class="empty">${icon('leaf')}${esc(t('emptyDay'))}</div>` : '')}
    ${swipeTip ? `<p class="hint swipetip">${icon('info', 'xs')} ${esc(t('swipeTip'))}</p>` : ''}

    ${done.length ? `<details class="donebox"${done.length <= 3 ? ' open' : ''}><summary class="sec"><h2>${icon('right', 's chev')} ${esc(t('completed'))} <span class="cnt num">${num(done.length)}</span></h2></summary>
      <ul class="list">${done.map(x => taskRow(x, tracked.get(x.id), future)).join('')}</ul></details>` : ''}

    ${showPlan ? `<button class="cta" data-act="plan">${icon('moonstar')}<span><b>${esc(t(k === tk ? 'planTomorrow' : 'planToday'))}</b><small>${esc(t('ctaSub'))}</small></span>${icon(fa ? 'left' : 'right')}</button>` : ''}
  </section>`;
  nudgeFit?.destroy(); nudgeFit = fitLine($('.hero .nudge span', el));

  bind(el, k, { tasks: [...tasks, ...overdue], top3, rest, overdue, future, habits: hDue, logs });
  mountQuickAdd(k);
}

function taskRow(x, tracked, future, showDate = false) {
  const meta = [];
  if (showDate) meta.push(`<span class="late">${icon('calendar', 'xs')}${esc(fmtDate(x.date, { weekday: 'short', day: 'numeric', month: 'short' }))}</span>`);
  if (x.rem) meta.push(`<span${x.alarm ? ` aria-label="${esc(t('kindAlarm') + ' ' + fmtTime(x.rem))}"` : ''}>${icon(x.alarm ? 'alarm' : 'bell', 'xs')}${esc(fmtTime(x.rem))}</span>`);
  if (x.est || tracked) meta.push(`<span>${icon('hourglass', 'xs')}${tracked ? esc(fmtDurShort(tracked)) + (x.est ? ' / ' : '') : ''}${x.est ? esc(fmtDurShort(x.est)) : ''}</span>`);
  if (x.seriesId) meta.push(`<span>${icon('repeat', 'xs')}</span>`);
  if (x.steps?.length) meta.push(`<span>${icon('check', 'xs')}${num(x.steps.filter(s => s.d).length)}/${num(x.steps.length)}</span>`);
  if (x.notes) meta.push(`<span>${icon('edit', 'xs')}</span>`);
  const tier = S.tierOf(x);
  meta.unshift(`<span class="pts t${tier}" aria-label="${esc(tierName(tier) + ' · ' + t('ptsN', { n: num(S.TIER_PTS[tier]) }))}"><bdi dir="ltr">${esc(t('ptsN', { n: num(S.TIER_PTS[tier]) }))}</bdi></span>`);
  const cls = ['task', tier === 3 ? 'p1 mit' : tier === 2 ? 'p2' : '', x.done ? 'done' : ''].join(' ');
  const lockFuture = future && !x.done;
  return `<li class="${cls}" data-id="${esc(x.id)}">
    <div class="swbg" aria-hidden="true"><span class="a-next">${icon('move', 's')}<b>${esc(t('swipeNext'))}</b></span><span class="a-del"><b>${esc(t('delete'))}</b>${icon('trash', 's')}</span></div>
    <div class="tin">
    <button class="chk" data-act="toggle" ${lockFuture ? 'disabled' : ''} aria-label="${esc(lockFuture ? t('cannotFuture') : t(x.done ? 'uncompleteTask' : 'completeTask', { t: x.title }))}" aria-pressed="${x.done}"><span><svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></span></button>
    <div class="tb" data-act="open" role="button" tabindex="0" aria-label="${esc(t('openTask', { t: x.title }))}"><span class="tt" dir="${dirOf(x.title)}">${esc(x.title)}</span>${meta.length ? `<span class="meta">${meta.join('')}</span>` : ''}</div>
    ${x.done || showDate ? '' : `<button class="star" data-act="mit" aria-pressed="${!!x.mit}" aria-label="${esc(t('isTop3Long'))}">${icon('star', 's')}</button>
    <span class="grip" role="button" tabindex="0" aria-label="${esc(t('dragHandle', { t: x.title }))}" aria-keyshortcuts="ArrowUp ArrowDown">${icon('grip', 's')}</span>`}
    </div>
  </li>`;
}

function habitChip(h, logs, k, future) {
  const v = logs.find(l => l.habitId === h.id)?.v || 0;
  const target = h.type === 'count' ? (h.target || 1) : 1;
  const f = Math.min(1, v / target);
  const C = 2 * Math.PI * 15;
  const label = h.type === 'count' ? t('plusOne', { t: h.name }) : t('toggleHabit', { t: h.name, d: t('today') });
  return `<button class="hchip${f >= 1 ? ' full' : ''}" data-habit="${esc(h.id)}" ${future ? 'disabled' : ''} aria-pressed="${f >= 1}" aria-label="${esc(label)} (${num(v)}/${num(target)})" style="--hc:${esc(h.color || 'var(--acc)')}">
    <span class="hring"><svg viewBox="0 0 36 36" aria-hidden="true"><circle class="b" cx="18" cy="18" r="15"/><circle class="f" cx="18" cy="18" r="15" stroke-dasharray="${C}" stroke-dashoffset="${C * (1 - f)}"/></svg><span class="c">${f >= 1 ? icon('check', 'xs') : h.type === 'count' ? num(v) : ''}</span></span>
    <span class="n" dir="${dirOf(h.name)}">${esc(h.name)}${h.type === 'count' ? `<small>${num(v)}/${num(target)} ${esc(h.unit || '')}</small>` : ''}</span></button>`;
}

let suppressClick = false;
function bind(el, k, ctx) {
  el.onclick = async e => {
    if (suppressClick) { e.preventDefault(); return; }
    const b = e.target.closest('[data-act],[data-day],[data-habit]');
    if (!b) return;
    if (b.dataset.day) { view.day = b.dataset.day; haptic(5); return window.gaam.render(); }
    if (b.dataset.habit) return tapHabit(b, ctx, k);
    const act = b.dataset.act;
    const li = b.closest('.task');
    const task = li && ctx.tasks.find(x => x.id === li.dataset.id);
    switch (act) {
      case 'settings': return window.gaam.openSettings();
      case 'habits': return window.gaam.go('habits');
      case 'stats': return window.gaam.go('stats');
      case 'search': return (await import('./search.js')).openSearch();
      case 'notes': return (await import('./notes.js')).openNotes();
      case 'wprev': view.day = addDays(k, -1); return window.gaam.render();
      case 'wnext': view.day = addDays(k, 1); return window.gaam.render();
      case 'today': view.day = today(); haptic(8); return window.gaam.render();
      case 'sort': await S.savePrefs({ sort: S.prefs.sort === 'manual' ? 'auto' : 'manual' }); return;
      case 'plan': return openRitual(k === today() ? addDays(k, 1) : k);
      case 'rescue': {
        e.preventDefault();
        const back = ctx.overdue.map(x => [x, x.date]);
        await S.moveMany(back.map(([x]) => [x, today()]));
        haptic(15); toast(t('moved', { d: t('today') }), { action: t('undo'), onAction: () => S.moveMany(back) });
        return;
      }
      case 'toggle': return toggle(task, li);
      case 'open': return openEditor(task);
      case 'mit': return toggleMit(task, ctx);
    }
  };
  for (const x of ctx.overdue) x._from = x.date;
  el.onkeydown = e => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('.tb, .hero')) { e.preventDefault(); e.target.click(); }
    if ((e.key === 'Delete' || e.key === 'Backspace') && e.target.matches('.tb')) {
      const task = ctx.tasks.find(x => x.id === e.target.closest('.task').dataset.id);
      if (task) { e.preventDefault(); removeTask(task); }
    }
    if (e.target.matches('.grip') && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      e.preventDefault();
      const li = e.target.closest('.task'); const listEl = li.parentElement;
      const list = (listEl.dataset.list === 'mit' ? ctx.top3 : ctx.rest);
      const i = list.findIndex(x => x.id === li.dataset.id);
      const to = i + (e.key === 'ArrowUp' ? -1 : 1);
      if (to < 0 || to >= list.length) return;
      manualReorder(list, li.dataset.id, to, true);
    }
  };
  $$('.grip', el).forEach(g => g.addEventListener('pointerdown', e => { if (e.button > 0) return; startDrag(e, g.closest('.task'), ctx); }));
  attachSwipe($('section.today', el), ctx);
  attachHold($('section.today', el), ctx);
  // horizontal swipe on the week strip changes week
  const wk = $('.week', el);
  let sx = null;
  wk.addEventListener('touchstart', e => { sx = e.touches[0].clientX; }, { passive: true });
  wk.addEventListener('touchend', e => {
    if (sx == null) return; const dx = e.changedTouches[0].clientX - sx; sx = null;
    if (Math.abs(dx) < 60) return;
    const dir = (dx < 0 ? 1 : -1) * (getLang() === 'fa' ? -1 : 1);
    view.day = addDays(k, 7 * dir); window.gaam.render();
  });
}

// ---------- swipe actions: left = delete, right = move to the next day (both with Undo) ----------
const sleep = ms => new Promise(r => setTimeout(r, ms));
function attachSwipe(el, ctx) {
  let s = null;
  el.addEventListener('pointerdown', e => {
    if (e.button > 0 || e.target.closest('.grip')) { s = null; return; }
    const tin = e.target.closest('.task .tin'); if (!tin) { s = null; return; }
    s = { tin, li: tin.parentElement, x: e.clientX, y: e.clientY, id: e.pointerId, on: false, dx: 0, armed: false };
  });
  el.addEventListener('pointermove', e => {
    if (!s || e.pointerId !== s.id) return;
    if (dragging) { s = null; return; }
    const dx = e.clientX - s.x, dy = e.clientY - s.y;
    if (!s.on) {
      if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) { s = null; return; }
      if (Math.abs(dx) < 14) return;
      s.on = true; s.li.classList.add('swiping');
      try { s.tin.setPointerCapture(e.pointerId); } catch {}
    }
    let d = dx;
    if (s.li.classList.contains('done') && d > 0) d *= 0.2; // done tasks: delete only
    s.dx = d;
    s.tin.style.transform = `translateX(${d}px)`;
    const armed = Math.abs(d) > Math.min(110, s.li.offsetWidth * 0.3);
    if (armed !== s.armed) { s.armed = armed; s.li.classList.toggle('armed', armed); if (armed) haptic(12); }
    s.li.classList.toggle('to-del', d < 0); s.li.classList.toggle('to-next', d > 0);
  });
  const end = async e => {
    if (!s || e.pointerId !== s.id) return;
    const st = s; s = null;
    if (!st.on) return;
    suppressClick = true; setTimeout(() => { suppressClick = false; }, 80);
    const task = ctx.tasks.find(x => x.id === st.li.dataset.id);
    if (st.armed && task) {
      try { localStorage.setItem('gaamSwiped', '1'); } catch {}
      const w = st.li.offsetWidth;
      st.tin.style.transition = 'transform .2s ease-in';
      st.tin.style.transform = `translateX(${st.dx < 0 ? -w : w}px)`;
      st.li.style.height = st.li.offsetHeight + 'px';
      await sleep(170);
      st.li.classList.add('collapse');
      await sleep(180);
      if (st.dx < 0) removeTask(task);
      else {
        const from = task.date;
        const to = from < today() ? today() : addDays(from, 1);
        await S.moveTask(task, to);
        toast(t('moved', { d: dayTitle(to) }), { action: t('undo'), onAction: () => S.moveTask(task, from) });
      }
    } else {
      st.tin.style.transition = 'transform .28s cubic-bezier(.2,.8,.2,1)';
      st.tin.style.transform = '';
      setTimeout(() => { st.tin.style.transition = ''; st.li.classList.remove('swiping', 'armed', 'to-del', 'to-next'); }, 290);
    }
  };
  el.addEventListener('pointerup', end);
  el.addEventListener('pointercancel', end);
}

export async function removeTask(task) {
  haptic(20);
  await S.deleteTask(task);
  toast(t('deleted'), { action: t('undo'), onAction: () => S.restoreTask(task) });
}

async function manualReorder(list, id, to, refocus) {
  if (S.prefs.sort !== 'manual') { await S.savePrefs({ sort: 'manual' }); toast(t('sortManual')); }
  await S.reorder(list, id, to);
  if (refocus) setTimeout(() => $(`.task[data-id="${CSS.escape(id)}"] .grip`)?.focus(), 80);
}

// ---------- drag to reorder (pointer events: works for touch, pen, mouse) ----------
// Grab the handle, or press and hold a task. It lifts and follows the finger; the other tasks glide out of its
// way; on release it glides into the gap, and only then is the new order saved. The redraw that follows puts
// every task exactly where it already is on screen, so nothing jumps.
const EASE = 'cubic-bezier(.2,.8,.2,1)';
let dragging = false;
function startDrag(e, li, ctx) {
  const ul = li.parentElement;
  const items = [...ul.children].filter(x => x.classList.contains('task'));
  const from = items.indexOf(li);
  if (from < 0) return;
  e.preventDefault?.();
  const list = ul.dataset.list === 'mit' ? ctx.top3 : ctx.rest;
  const sy0 = scrollY;
  const rects = items.map(x => { const r = x.getBoundingClientRect(); return { top: r.top + sy0, h: r.height }; });
  const gap = items.length > 1 ? Math.max(0, rects[1].top - rects[0].top - rects[0].h) : 8;
  const step = rects[from].h + gap;
  const minTop = rects[0].top, maxTop = rects[rects.length - 1].top + rects[rects.length - 1].h - rects[from].h;
  const pid = e.pointerId, y0 = e.clientY, t0 = performance.now();
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let py = e.clientY, to = from, raf = 0, auto = 0, live = true;
  dragging = true;
  window.gaam.hold?.(600000); // no redraw under the finger
  try { li.setPointerCapture(pid); } catch {}
  ul.classList.add('sorting');
  li.classList.add('dragging');
  haptic(15);

  // where the task is, relative to its own place in the list (follows the finger and the page scroll)
  const offset = () => {
    let d = py - y0 + (scrollY - sy0);
    const top = rects[from].top + d;
    if (top < minTop) d += (minTop - top) * 0.75; // a little give past either end of the list
    if (top > maxTop) d -= (top - maxTop) * 0.75;
    return d;
  };
  const shift = () => items.forEach((x, i) => {
    if (x === li) return;
    let s = 0;
    if (from < to && i > from && i <= to) s = -step;
    if (from > to && i < from && i >= to) s = step;
    x.style.transform = s ? `translate3d(0,${s}px,0)` : '';
  });
  const paint = () => {
    raf = 0;
    if (!live) return;
    const d = offset();
    const lift = still ? 1.02 : 1 + 0.03 * Math.min(1, (performance.now() - t0) / 140); // lifts over 140 ms
    li.style.transform = `translate3d(0,${d}px,0) scale(${lift.toFixed(4)})`;
    if (lift < 1.03 && !still) raf = requestAnimationFrame(paint);
    // the gap opens where the task's middle is
    const cy = rects[from].top + d + rects[from].h / 2;
    let k = from;
    for (let i = 0; i < rects.length; i++) {
      const mid = rects[i].top + rects[i].h / 2;
      if (i < from && cy < mid) { k = i; break; }
      if (i > from && cy > mid) k = i;
    }
    if (k !== to) { to = k; shift(); haptic(4); }
  };
  // near the top or bottom of the screen the page scrolls by itself, faster the closer the finger is
  const scroller = () => {
    if (!live) return;
    const top = 96, bottom = innerHeight - 170;
    let v = 0;
    if (py < top) v = -Math.min(16, (top - py) / 5 + 2);
    else if (py > bottom) v = Math.min(16, (py - bottom) / 5 + 2);
    if (v) { const b = scrollY; scrollBy(0, v); if (scrollY !== b && !raf) paint(); }
    auto = requestAnimationFrame(scroller);
  };
  const move = ev => { if (ev.pointerId !== pid) return; py = ev.clientY; if (!raf) raf = requestAnimationFrame(paint); };
  const noScroll = ev => { if (ev.cancelable) ev.preventDefault(); };
  const up = async ev => {
    if (ev.pointerId !== pid || !live) return;
    live = false;
    removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up);
    document.removeEventListener('touchmove', noScroll);
    cancelAnimationFrame(raf); cancelAnimationFrame(auto);
    suppressClick = true; setTimeout(() => { suppressClick = false; }, 120);
    const dest = ev.type === 'pointercancel' ? from : to;
    if (dest !== to) { to = dest; shift(); }
    // glide into the gap between the two tasks it was dropped between
    const goal = dest > from ? rects[dest].top + rects[dest].h - rects[from].h - rects[from].top : dest < from ? rects[dest].top - rects[from].top : 0;
    const now = offset(), dist = Math.abs(goal - now);
    const ms = still ? 0 : Math.round(Math.min(340, 190 + dist * 0.6));
    li.classList.add('dropping');
    li.style.transition = ms ? `transform ${ms}ms ${EASE}, box-shadow ${ms}ms ${EASE}` : 'none';
    li.style.transform = goal ? `translate3d(0,${goal}px,0)` : 'translate3d(0,0,0)';
    if (ms) await new Promise(r => { const t = setTimeout(r, ms + 80); li.addEventListener('transitionend', ev2 => { if (ev2.propertyName === 'transform') { clearTimeout(t); r(); } }); });
    dragging = false;
    if (dest !== from) {
      haptic(10);
      window.gaam.hold?.(0);
      await manualReorder(list, li.dataset.id, dest); // the redraw lands every task where it already is
    } else {
      items.forEach(x => { x.style.transform = ''; });
      li.style.transition = '';
      li.classList.remove('dragging', 'dropping');
      setTimeout(() => ul.classList.remove('sorting'), 260);
      window.gaam.hold?.(0);
    }
  };
  addEventListener('pointermove', move, { passive: true });
  addEventListener('pointerup', up);
  addEventListener('pointercancel', up);
  document.addEventListener('touchmove', noScroll, { passive: false });
  auto = requestAnimationFrame(scroller);
  paint();
}

// Press and hold a task (anywhere but its buttons) to pick it up, like the handle.
function attachHold(el, ctx) {
  let h = null;
  const clear = () => { if (h) { clearTimeout(h.t); h.li.classList.remove('pressing'); h = null; } };
  el.addEventListener('pointerdown', e => {
    clear();
    if (e.button > 0 || dragging) return;
    const tin = e.target.closest('.task .tin');
    if (!tin || e.target.closest('button, .grip, input, a')) return;
    const li = tin.parentElement;
    if (!li.querySelector('.grip')) return; // done tasks and the overdue list stay put
    h = { li, x: e.clientX, y: e.clientY, id: e.pointerId, ev: e };
    h.t = setTimeout(() => {
      if (!h || h.li.classList.contains('swiping')) return clear();
      const { li: l, ev } = h; h = null; l.classList.remove('pressing');
      startDrag(ev, l, ctx);
    }, 380);
    li.classList.add('pressing');
  });
  el.addEventListener('pointermove', e => {
    if (!h || e.pointerId !== h.id) return;
    if (Math.abs(e.clientX - h.x) > 8 || Math.abs(e.clientY - h.y) > 8) clear();
    else h.ev = e;
  }, { passive: true });
  el.addEventListener('pointerup', clear);
  el.addEventListener('pointercancel', clear);
  // a long press must not open the browser's menu or select text
  el.addEventListener('contextmenu', e => { if (e.target.closest('.task')) e.preventDefault(); });
  // scrolling can only be held back by a touch listener that was there before the finger came down
  el.addEventListener('touchmove', e => { if (dragging && e.cancelable) e.preventDefault(); }, { passive: false });
}

async function toggle(task, li) {
  if (!task) return;
  if (!task.done && !S.canComplete(task.date)) { toast(t('cannotFuture'), { type: 'err' }); return; }
  const before = (await S.statsRange(task.date, task.date))[0];
  li.classList.toggle('done'); li.classList.add('pop');
  window.gaam.hold?.(task.done ? 250 : 650);
  haptic(task.done ? 8 : 18);
  try { await S.toggleDone(task); } catch { return; }
  const after = (await S.statsRange(task.date, task.date))[0];
  if (task.done) {
    const gained = (after?.xp || 0) - (before?.xp || 0);
    xpFly(li.querySelector('.chk'), gained);
    chime(task.mit ? 'big' : 'done');
    if (after?.pct >= 1 && !(before?.pct >= 1)) { confetti(); chime('big'); toast(t('msgCap')); }
    else if (after?.met && !before?.met) { confetti(); chime('big'); toast(t('msgGoal')); }
    else if (task.mit && after?.mitDone === after?.mitTotal && after.mitTotal >= 1) { confetti(); toast(t('msgTop3Done')); }
    else toast(t('completeTask', { t: task.title }).replace(/:.*/, '') + ' ✓', { action: t('undo'), onAction: () => S.toggleDone(task) });
    checkLevelUp(before, after);
  }
}
async function checkLevelUp(before, after) {
  if (!before || !after || after.xp <= before.xp) return;
  const all = await S.allStats();
  const total = all.reduce((s, x) => s + x.xp, 0);
  const prevTotal = total - (after.xp - before.xp);
  const a = S.levelOf(prevTotal).lvl, b = S.levelOf(total).lvl;
  if (b > a) setTimeout(() => { confetti(); toast(t('levelUp', { n: num(b) }), { ms: 4500 }); }, 700);
}

async function toggleMit(task, ctx) {
  if (!task.mit) {
    const count = ctx.tasks.filter(x => x.mit && x.date === task.date).length;
    if (count >= 3) { toast(t('top3Full'), { type: 'err' }); haptic(30); return; }
  }
  haptic(8);
  await S.updateTask(task, task.mit ? { mit: false, prio: 2 } : { mit: true, prio: 1 });
}

async function tapHabit(b, ctx, k) {
  const h = ctx.habits.find(x => x.id === b.dataset.habit);
  if (!h) return;
  if (k > today()) { toast(t('cannotFuture'), { type: 'err' }); return; }
  const v = ctx.logs.find(l => l.habitId === h.id)?.v || 0;
  const target = h.type === 'count' ? (h.target || 1) : 1;
  const nv = h.type === 'count' ? v + 1 : (v >= 1 ? 0 : 1);
  haptic(12);
  await S.setHabit(h, k, nv);
  if (nv >= target && v < target) { chime('done'); xpFly(b, S.HABIT_XP); }
}

// ---------- quick add ----------
let qaEl = null, qaDay = null, qaLang = null, qaUpd = null;
// The quick-add bar is created once and kept across re-renders, so the phone keyboard stays open
// while adding several tasks in a row and live sync never wipes what you are typing.
function mountQuickAdd(k) {
  qaDay = k;
  if (qaEl && document.body.contains(qaEl) && qaLang === getLang()) { qaUpd?.(); return; }
  qaEl?.remove();
  qaLang = getLang();
  qaEl = document.createElement('div');
  qaEl.className = 'qa';
  qaEl.innerHTML = `<div class="preview" hidden aria-live="polite"></div>
  <form autocomplete="off"><button type="button" class="iconbtn" data-help aria-label="${esc(t('quickAddHelp'))}">${icon('help', 's')}</button>
  <label class="sr" for="qaInput">${esc(t('quickAdd'))}</label>
  <input id="qaInput" enterkeyhint="send" placeholder="${esc(t('quickAddPh'))}" dir="auto" maxlength="300" autocomplete="off" autocorrect="on">
  <button class="add" type="submit" aria-label="${esc(t('addTask'))}">${icon('plus')}</button></form>`;
  document.body.appendChild(qaEl);
  const input = $('input', qaEl), pv = $('.preview', qaEl), form = $('form', qaEl);
  let draft = null; try { draft = sessionStorage.getItem('qaDraft'); } catch {} if (draft) input.value = draft;
  const upd = () => {
    try { sessionStorage.setItem('qaDraft', input.value); } catch {}
    const v = input.value.trim();
    if (!v) { pv.hidden = true; return; }
    const p = parseQuick(v);
    const date = p.day != null ? addDays(today(), p.day) : qaDay;
    const tags = [];
    if (p.tier) tags.push(`<span class="tag t${p.tier}">${esc(tierName(p.tier))} · <bdi dir="ltr">${esc(t('ptsN', { n: num(S.TIER_PTS[p.tier]) }))}</bdi></span>`);
    if (p.rem) tags.push(`<span class="tag">${icon(S.prefs.remAlarm ? 'alarm' : 'bell', 'xs')} ${esc(fmtTime(p.rem))}${S.prefs.remAlarm ? ' · ' + esc(t('kindAlarm')) : ''}</span>`);
    if (p.est) tags.push(`<span class="tag">${icon('hourglass', 'xs')} ${esc(fmtDur(p.est))}</span>`);
    if (p.repeat) tags.push(`<span class="tag">${icon('repeat', 'xs')} ${esc(t({ daily: 'rDaily', weekly: 'rWeekly', monthly: 'rMonthly' }[p.repeat.freq]))}</span>`);
    tags.push(`<span class="tag">${icon('calendar', 'xs')} ${esc(dayTitle(date))}${date !== today() && date !== addDays(today(), 1) ? '' : ''}</span>`);
    pv.innerHTML = `<small>${esc(t('willSaveAs'))}</small><span class="pt" dir="${dirOf(p.title)}">${esc(p.title || '…')}</span><div class="tags">${tags.join('')}</div>`;
    pv.hidden = false;
  };
  input.addEventListener('input', upd);
  qaUpd = upd;
  upd();
  form.onsubmit = async e => {
    e.preventDefault();
    const v = input.value.trim(); if (!v) return;
    const p = parseQuick(v);
    if (!p.title) { toast(t('titleRequired'), { type: 'err' }); return; }
    const date = p.day != null ? addDays(today(), p.day) : qaDay;
    if (p.mit) {
      const day = await S.getDay(date);
      if (day.filter(x => x.mit && !x.done).length >= 3) { p.mit = false; p.prio = 2; toast(t('top3Full')); }
    }
    input.value = ''; try { sessionStorage.removeItem('qaDraft'); } catch {} pv.hidden = true;
    haptic(10);
    try {
      await S.createTask({ title: p.title, prio: p.prio, rem: p.rem, alarm: !!S.prefs.remAlarm, est: p.est, mit: p.mit, date, repeat: p.repeat, cal: cal() });
      if (date !== qaDay) toast(t('moved', { d: fmtDate(date, { weekday: 'long', day: 'numeric', month: 'long' }) }));
    } catch { input.value = v; }
    input.focus();
  };
  $('[data-help]', qaEl).onclick = () => {
    sheet({ title: t('qaHelpTitle'), body: `<div style="display:grid;gap:10px">${t('qaHelp').map(([a, b]) => `<div class="row"><code class="tag" dir="ltr" style="min-width:110px;justify-content:center">${esc(a)}</code><span class="grow" style="font-size:.9em">${esc(b)}</span></div>`).join('')}</div>
      <p class="hint" style="margin-top:14px">"Email!" → ${esc(tierName(1))} (${esc(getLang() === 'fa' ? 'چسبیده به متن' : 'attached to a word')}) · "Email !" → ${esc(tierName(2))} · "Email !!" → ${esc(tierName(3))}</p>` });
  };
}
export function unmountQuickAdd() { qaEl?.remove(); qaEl = null; }

// ---------- task editor ----------
const ESTS = [5, 15, 25, 45, 60, 90, 120];
export async function openEditor(task, { date } = {}) {
  const isNew = !task;
  const series = task?.seriesId ? (await S.allSeries()).find(s => s.id === task.seriesId) : null;
  const f = task ? JSON.parse(JSON.stringify(task)) : { title: '', notes: '', date: date || view.day || today(), prio: 0, est: 0, rem: '', alarm: false, mit: false, steps: [] };
  f.tier = S.tierOf(f);
  f.repeat = series ? { ...series.rule } : { freq: 'none', interval: 1, days: [] };
  const tracked = task ? await S.trackedFor(task.id) : 0;
  const fa = getLang() === 'fa';
  const s = sheet({
    title: t(isNew ? 'newTask' : 'editTask'), full: true,
    actions: isNew ? '' : `<button class="iconbtn danger" data-x="del" aria-label="${esc(t('deleteTask'))}">${icon('trash')}</button>`,
    body: `<form id="ed" novalidate>
      <label class="sr" for="edTitle">${esc(t('title'))}</label>
      <input id="edTitle" class="inp big" dir="auto" value="${esc(f.title)}" placeholder="${esc(t('title'))}" ${isNew ? 'autofocus' : ''} maxlength="300">
      <div class="field"><span class="lbl" id="lp">${esc(t('tier'))}</span><div class="seg tiers" role="group" aria-labelledby="lp">${[1, 2, 3].map(n => `<button type="button" class="t${n}" data-tier="${n}" aria-pressed="${f.tier === n}"><b>${esc(tierName(n))}</b><small><bdi dir="ltr">${esc(t('ptsN', { n: num(S.TIER_PTS[n]) }))}</bdi></small></button>`).join('')}</div>
        <p class="hint" style="margin:6px 2px 0">${esc(t('tierHint'))}</p></div>
      <div class="field"><span class="lbl">${esc(t('date'))}</span><button type="button" class="btn block" id="edDate" style="justify-content:flex-start">${icon('calendar', 's')} <span></span></button></div>
      <div class="field"><span class="lbl" id="le">${esc(t('estimate'))}</span><div class="chips" role="group" aria-labelledby="le">${ESTS.map(m => `<button type="button" data-est="${m}" aria-pressed="${f.est === m}">${esc(fmtDurShort(m))}</button>`).join('')}
        <input type="number" inputmode="numeric" min="0" max="1440" class="inp" id="edEst" style="width:96px;padding:6px 10px" aria-label="${esc(t('estimate') + ' (' + t('minutes') + ')')}" placeholder="${esc(t('custom'))}" value="${f.est && !ESTS.includes(f.est) ? f.est : ''}"></div>
        ${tracked ? `<p class="hint" style="margin:8px 2px 0">${esc(f.est ? t('tracked', { a: fmtDur(tracked), e: fmtDur(f.est) }) : t('trackedOnly', { a: fmtDur(tracked) }))}</p>` : ''}</div>
      <div class="field"><label for="edRem">${esc(t('reminder'))}</label><div class="row">${timeButton('edRem', f.rem || '', { alarm: !!f.alarm })}<button type="button" class="btn sm" id="edRemClr" aria-label="${esc(t('noReminder'))}"${f.rem ? '' : ' hidden'}>${icon('x', 's')}</button></div></div>
      <div class="field"><span class="lbl" id="lr">${esc(t('repeat'))}</span><div class="seg" role="group" aria-labelledby="lr">${['none', 'daily', 'weekdays', 'weekly', 'monthly'].map(r => `<button type="button" data-rep="${r}" aria-pressed="${f.repeat.freq === r}">${esc(t({ none: 'rNone', daily: 'rDaily', weekdays: 'rWeekdays', weekly: 'rWeekly', monthly: 'rMonthly' }[r]))}</button>`).join('')}</div>
        <div id="repExtra" style="margin-top:8px"></div></div>
      <div class="field"><span class="lbl">${esc(t('checklist'))}</span><ul class="steps" id="edSteps"></ul>
        <div class="row" style="margin-top:6px"><input class="inp grow" id="edStepNew" dir="auto" placeholder="${esc(t('addStep'))}" aria-label="${esc(t('addStep'))}"><button type="button" class="btn sm" id="edStepAdd" aria-label="${esc(t('addStep'))}">${icon('plus', 's')}</button></div></div>
      <div class="field"><label for="edNotes">${esc(t('notes'))}</label><textarea id="edNotes" class="inp" dir="auto">${esc(f.notes || '')}</textarea></div>
      ${isNew ? '' : `<div class="actions">
        <button type="button" class="btn" data-x="focus">${icon('hourglass', 's')} ${esc(t('startFocus'))}</button>
        <button type="button" class="btn" data-x="move">${icon('move', 's')} ${esc(t('moveTo'))}</button>
        <button type="button" class="btn" data-x="copy">${icon('copy', 's')} ${esc(t('copyTo'))}</button>
        <button type="button" class="btn danger" data-x="del">${icon('trash', 's')} ${esc(t('delete'))}</button></div>`}
    </form>`,
    foot: `<button class="btn" data-close2>${esc(t('cancel'))}</button><button class="btn pri" data-save>${esc(t('save'))}</button>`,
  });
  const el = s.el;
  const dateBtn = $('#edDate span', el);
  const showDate = () => { dateBtn.textContent = fmtDate(f.date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }); };
  showDate();
  const press = (sel, attr, val) => $$(sel, el).forEach(b => b.setAttribute('aria-pressed', String(b.dataset[attr] === String(val))));
  $$('[data-tier]', el).forEach(b => b.onclick = () => { f.tier = +b.dataset.tier; press('[data-tier]', 'tier', f.tier); haptic(5); });
  $$('[data-est]', el).forEach(b => b.onclick = () => { f.est = f.est === +b.dataset.est ? 0 : +b.dataset.est; press('[data-est]', 'est', f.est); $('#edEst', el).value = ''; });
  $('#edEst', el).oninput = e => { f.est = Math.max(0, Math.min(1440, parseInt(e.target.value, 10) || 0)); press('[data-est]', 'est', -1); };
  bindTimeButton($('#edRem', el), { date: () => f.date, onChange: v => { $('#edRemClr', el).hidden = !v; } });
  $('#edRemClr', el).onclick = () => { setTimeButton($('#edRem', el), '', { alarm: false }); $('#edRemClr', el).hidden = true; };
  $('#edDate', el).onclick = async () => { const d = await pickDate(f.date); if (d) { f.date = d; showDate(); } };
  const repExtra = $('#repExtra', el);
  const drawRep = () => {
    const r = f.repeat;
    if (r.freq === 'weekdays') {
      if (!r.days?.length) r.days = [weekday(f.date)];
      repExtra.innerHTML = `<div class="dows" role="group" aria-label="${esc(t('habitDays'))}">${weekdayOrder().map(d => `<button type="button" data-dow="${d}" aria-pressed="${r.days.includes(d)}" aria-label="${esc(t('wdLong')[d])}">${esc(t('wd')[d])}</button>`).join('')}</div>`;
      $$('[data-dow]', repExtra).forEach(b => b.onclick = () => { const d = +b.dataset.dow; r.days = r.days.includes(d) ? r.days.filter(x => x !== d) : [...r.days, d]; if (!r.days.length) r.days = [d]; drawRep(); });
    } else if (r.freq === 'daily' || r.freq === 'weekly') {
      repExtra.innerHTML = `<div class="row"><span>${esc(t('everyN'))}</span><input type="number" min="1" max="30" class="inp" style="width:80px" id="repN" value="${r.interval || 1}" aria-label="${esc(t('everyN'))}"><span>${esc(r.freq === 'daily' ? t('days') : (fa ? 'هفته' : 'week(s)'))}</span></div>`;
      $('#repN', repExtra).oninput = e => { r.interval = Math.max(1, Math.min(30, parseInt(e.target.value, 10) || 1)); };
    } else repExtra.innerHTML = '';
  };
  $$('[data-rep]', el).forEach(b => b.onclick = () => { f.repeat.freq = b.dataset.rep; press('[data-rep]', 'rep', f.repeat.freq); drawRep(); });
  drawRep();
  const stepsEl = $('#edSteps', el);
  const drawSteps = () => {
    stepsEl.innerHTML = f.steps.map((st, i) => `<li class="${st.d ? 'd' : ''}"><input type="checkbox" data-sd="${i}" ${st.d ? 'checked' : ''} aria-label="${esc(t('stepDone', { t: st.t }))}"><input class="inp" data-st="${i}" dir="auto" value="${esc(st.t)}" aria-label="${esc(t('checklist'))} ${i + 1}"><button type="button" class="iconbtn" data-sx="${i}" aria-label="${esc(t('removeStep'))}">${icon('x', 's')}</button></li>`).join('');
    $$('[data-sd]', stepsEl).forEach(c => c.onchange = () => { f.steps[+c.dataset.sd].d = c.checked; drawSteps(); });
    $$('[data-st]', stepsEl).forEach(c => c.oninput = () => { f.steps[+c.dataset.st].t = c.value; });
    $$('[data-sx]', stepsEl).forEach(c => c.onclick = () => { f.steps.splice(+c.dataset.sx, 1); drawSteps(); });
  };
  drawSteps();
  const addStep = () => { const i = $('#edStepNew', el); const v = i.value.trim(); if (!v) return; f.steps.push({ id: S.uid(), t: v, d: false }); i.value = ''; drawSteps(); i.focus(); };
  $('#edStepAdd', el).onclick = addStep;
  $('#edStepNew', el).onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); addStep(); } };
  $('[data-close2]', el).onclick = () => s.close();
  $('#ed', el).onsubmit = e => { e.preventDefault(); doSave(); };

  const collect = () => {
    f.title = $('#edTitle', el).value.trim();
    f.notes = $('#edNotes', el).value;
    f.rem = $('#edRem', el).dataset.v || '';
    f.alarm = isAlarmButton($('#edRem', el));
    Object.assign(f, S.tierFields(f.tier));
    f.steps = f.steps.filter(x => x.t.trim());
    return f;
  };
  const doSave = async () => {
    collect();
    if (!f.title) { toast(t('titleRequired'), { type: 'err' }); $('#edTitle', el).focus(); return; }
    if (f.mit && (!task || !task.mit)) {
      const day = await S.getDay(f.date);
      if (day.filter(x => x.mit && x.id !== task?.id).length >= 3) { toast(t('top3Full'), { type: 'err' }); haptic(30); return; }
    }
    try {
      if (isNew) {
        await S.createTask({ ...f, repeat: f.repeat.freq === 'none' ? null : f.repeat, cal: cal() });
      } else if (task.seriesId) {
        const fields = { title: f.title, notes: f.notes, prio: f.prio, mit: f.mit, est: f.est, rem: f.rem, alarm: f.alarm, steps: f.steps, repeat: f.repeat, cal: series?.cal || cal(), date: f.date };
        const templateChanged = ['title', 'notes', 'prio', 'mit', 'est', 'rem', 'alarm'].some(k => (task[k] || '') !== (f[k] || '')) || JSON.stringify(f.repeat) !== JSON.stringify(series?.rule || {});
        let scope = 'one';
        if (templateChanged) {
          scope = await choose({ title: t('seriesQ'), options: [{ label: t('onlyThis'), value: 'one' }, { label: t('thisAndFuture'), value: 'all', cls: 'pri' }] });
          if (!scope) return;
        }
        if (scope === 'all') {
          await S.editSeriesFrom(task, fields);
          const fresh = await S.getTask(task.id);
          if (fresh && !fresh.deleted) await S.updateTask(fresh, { mit: f.mit, steps: f.steps, date: f.date, custom: f.date !== task.date ? true : fresh.custom });
        } else {
          await S.updateTask(task, { title: f.title, notes: f.notes, prio: f.prio, est: f.est, rem: f.rem, alarm: f.alarm, mit: f.mit, steps: f.steps, date: f.date, custom: true });
        }
      } else {
        if (f.repeat.freq !== 'none') {
          // turning a one-off task into a routine
          await S.deleteTask(task);
          await S.createTask({ ...f, repeat: f.repeat, cal: cal() });
        } else {
          await S.updateTask(task, { title: f.title, notes: f.notes, prio: f.prio, est: f.est, rem: f.rem, alarm: f.alarm, mit: f.mit, steps: f.steps, date: f.date });
        }
      }
      haptic(10);
      s.close();
    } catch (err) { console.error(err); }
  };
  $('[data-save]', el).onclick = doSave;
  $$('[data-x]', el).forEach(b => b.onclick = async () => {
    const x = b.dataset.x;
    if (x === 'focus') { s.close(); window.gaam.go('focus', { taskId: task.id }); }
    if (x === 'move' || x === 'copy') {
      const d = await pickDate(task.date, { title: t(x === 'move' ? 'moveTo' : 'copyTo') });
      if (!d) return;
      if (x === 'move') { const from = task.date; await S.moveTask(task, d); toast(t('moved', { d: fmtDate(d, { day: 'numeric', month: 'long' }) }), { action: t('undo'), onAction: () => S.moveTask(task, from) }); }
      else { await S.copyTask(task, d); toast(t('copied', { d: fmtDate(d, { day: 'numeric', month: 'long' }) })); }
      s.close();
    }
    if (x === 'del') {
      if (task.seriesId) {
        const scope = await choose({ title: t('seriesQDel'), options: [{ label: t('onlyThis'), value: 'one' }, { label: t('thisAndFuture'), value: 'all', cls: 'danger' }] });
        if (!scope) return;
        if (scope === 'all') { await S.deleteSeriesFrom(task); s.close(); toast(t('deleted')); return; }
      }
      await S.deleteTask(task);
      s.close();
      toast(t('deleted'), { action: t('undo'), onAction: () => S.restoreTask(task) });
    }
  });
}

// ---------- evening planning ritual ----------
export async function openRitual(target) {
  const from = addDays(target, -1);
  const tk = today();
  const prev = (await S.getDay(from));
  const open = prev.filter(x => !x.done);
  const doneN = prev.filter(x => x.done).length;
  const moveSet = new Set(open.filter(x => !x.seriesId).map(x => x.id));
  const fromNote = await S.getDayNote(from);
  const note = await S.getDayNote(target);
  let step = from <= tk ? 0 : 1;
  const steps = 4;
  const s = sheet({ title: t('ritualTitle'), full: true, body: '<div class="ritual"></div>', foot: `<button class="btn" data-back>${esc(t('back'))}</button><button class="btn pri" data-next>${esc(t('next'))}</button>` });
  const box = $('.ritual', s.el);
  const draw = async () => {
    const head = `<div class="stepno">${esc(t('ritualStep', { a: num(step + 1), b: num(steps) }))}</div><div class="dotsbar">${Array.from({ length: steps }, (_, i) => `<i class="${i <= step ? 'on' : ''}"></i>`).join('')}</div>`;
    $('[data-back]', s.el).style.visibility = step === 0 ? 'hidden' : '';
    $('[data-next]', s.el).textContent = step === steps - 1 ? t('finish') : t('next');
    if (step === 0) {
      box.innerHTML = head + `<h2>${esc(t('r1Title'))}</h2><p class="sub">${esc(t('r1Sub', { d: num(doneN) }))}</p>
        ${open.length ? open.map(x => `<button class="pick" data-mv="${esc(x.id)}" aria-pressed="${moveSet.has(x.id)}"><span class="box">${icon('check', 'xs')}</span><span dir="${dirOf(x.title)}">${esc(x.title)}</span>${x.seriesId ? icon('repeat', 'xs') : ''}</button>`).join('') : `<div class="empty">${icon('sparkle')}${esc(t('nothingLeft'))}</div>`}
        <div class="field"><label for="rWin">${esc(t('r1Win'))}</label><input id="rWin" class="inp" dir="auto" placeholder="${esc(t('r1WinPh'))}" value="${esc(fromNote.win || '')}"></div>`;
      $$('[data-mv]', box).forEach(b => b.onclick = () => { const id = b.dataset.mv; moveSet.has(id) ? moveSet.delete(id) : moveSet.add(id); b.setAttribute('aria-pressed', String(moveSet.has(id))); haptic(5); });
    } else if (step === 1) {
      const list = await S.getDay(target);
      box.innerHTML = head + `<h2>${esc(t('r2Title'))}</h2><p class="sub">${esc(t('r2Sub'))} — ${esc(fmtDate(target))}</p>
        <form class="row" id="rAdd"><input class="inp grow" id="rIn" dir="auto" placeholder="${esc(t('quickAddPh'))}" aria-label="${esc(t('quickAdd'))}" autofocus><button class="btn pri sm" aria-label="${esc(t('addTask'))}">${icon('plus', 's')}</button></form>
        <div id="rPrev" class="preview" hidden style="margin-top:6px"></div>
        <ul class="list" style="margin-top:12px">${S.sortTasks(list, S.prefs.sort).map(x => `<li class="pick" style="cursor:default"><span dir="${dirOf(x.title)}">${esc(x.title)}</span>${x.est ? `<small class="tag">${esc(fmtDurShort(x.est))}</small>` : ''}${S.tierOf(x) > 1 ? `<small class="tag t${S.tierOf(x)}">${esc(tierName(S.tierOf(x)))}</small>` : ''}</li>`).join('')}</ul>`;
      const inp = $('#rIn', box), pv = $('#rPrev', box);
      inp.oninput = () => { const p = parseQuick(inp.value); if (!inp.value.trim()) { pv.hidden = true; return; } pv.hidden = false; pv.innerHTML = `<small>${esc(t('willSaveAs'))}</small><span class="pt" dir="${dirOf(p.title)}">${esc(p.title)}</span><div class="tags">${p.tier ? `<span class="tag t${p.tier}">${esc(tierName(p.tier))}</span>` : ''}${p.rem ? `<span class="tag">${esc(fmtTime(p.rem))}</span>` : ''}${p.est ? `<span class="tag">${esc(fmtDur(p.est))}</span>` : ''}</div>`; };
      $('#rAdd', box).onsubmit = async e => {
        e.preventDefault(); const p = parseQuick(inp.value.trim()); if (!p.title) return;
        await S.createTask({ title: p.title, prio: p.prio, rem: p.rem, alarm: !!S.prefs.remAlarm, est: p.est, mit: false, date: target, repeat: p.repeat, cal: cal() });
        haptic(8); await draw(); $('#rIn', box)?.focus();
      };
      setTimeout(() => $('#rIn', box)?.focus(), 50);
    } else if (step === 2) {
      const list = S.sortTasks((await S.getDay(target)).filter(x => !x.done), 'auto');
      box.innerHTML = head + `<h2>${esc(t('r3Title'))}</h2><p class="sub">${esc(t('r3Sub'))}</p>
        ${list.length ? list.map(x => `<button class="pick" data-m="${esc(x.id)}" aria-pressed="${!!x.mit}"><span class="box">${icon('star', 'xs')}</span><span dir="${dirOf(x.title)}">${esc(x.title)}</span></button>`).join('') : `<div class="empty">${esc(t('emptyDay'))}</div>`}`;
      $$('[data-m]', box).forEach(b => b.onclick = async () => {
        const tsk = list.find(x => x.id === b.dataset.m);
        if (!tsk.mit && list.filter(x => x.mit).length >= 3) { toast(t('top3Full'), { type: 'err' }); haptic(30); return; }
        tsk.mit = !tsk.mit; b.setAttribute('aria-pressed', String(tsk.mit)); haptic(6);
        await S.updateTask(tsk, { mit: tsk.mit });
      });
    } else {
      box.innerHTML = head + `<h2>${esc(t('r4Title'))}</h2><p class="sub">${esc(t('r4Sub'))}</p>
        <div class="field"><label for="rInt">${esc(t('intention'))}</label><textarea id="rInt" class="inp" dir="auto" placeholder="${esc(t('intentionPh'))}">${esc(note.intention || '')}</textarea></div>
        <div class="field"><label for="rStart">${esc(t('startAt'))}</label>${timeButton('rStart', note.startAt || '', { label: t('startAt'), none: t('pickTimeOpt'), ic: 'clock' })}</div>`;
      bindTimeButton($('#rStart', box), { label: t('startAt'), none: t('pickTimeOpt'), clear: t('noTime'), ic: 'clock', inLine: false });
    }
  };
  const persistStep = async () => {
    if (step === 0) {
      const win = $('#rWin', box)?.value.trim();
      if (win !== (fromNote.win || '')) { fromNote.win = win; await S.saveDayNote(fromNote); }
      for (const x of open) if (moveSet.has(x.id)) await S.moveTask(x, target);
      open.splice(0, open.length, ...open.filter(x => !moveSet.has(x.id)));
      moveSet.clear();
    }
    if (step === 3) {
      note.intention = $('#rInt', box).value.trim(); note.startAt = $('#rStart', box).dataset.v || '';
      await S.saveDayNote(note);
    }
  };
  $('[data-next]', s.el).onclick = async () => {
    await persistStep();
    if (step === steps - 1) { s.close(); confetti(); chime('big'); toast(t('ritualDone'), { ms: 4500 }); view.day = target; window.gaam.render(); return; }
    step++; await draw(); box.parentElement.scrollTop = 0;
  };
  $('[data-back]', s.el).onclick = async () => { await persistStep(); step = Math.max(0, step - 1); await draw(); };
  draw();
}
