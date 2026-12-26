// Focus timer (Pomodoro-style) linked to a task. Timestamps, not counters: survives reloads and sleep.
import * as S from './store.js';
import { t, num, fmtClock, fmtDur, fmtDurShort, dirOf, fmtTime } from './i18n.js';
import { today } from './dates.js';
import { getMeta, setMeta } from './db.js';
import { $, $$, esc, icon, sheet, toast, haptic, chime, confetti } from './ui.js';
import { notify } from './reminders.js';
import { playSound } from './sound.js';

const PRESETS = [15, 25, 50, 90];
let timer = null; // {mode, taskId, start, durSec, pausedAt, pausedTotal, plannedMin}
let pendingTask = null;

export async function loadTimer() { timer = await getMeta('timer'); return timer; }
const saveTimer = () => setMeta('timer', timer).catch(() => S.emit('saveError', new Error('timer')));
function elapsedSec() {
  if (!timer) return 0;
  const now = timer.pausedAt || Date.now();
  return Math.max(0, (now - timer.start - (timer.pausedTotal || 0)) / 1000);
}
export const remainingSec = () => timer ? Math.max(0, timer.durSec - elapsedSec()) : 0;
export const isRunning = () => !!timer && !timer.pausedAt;
export function setPendingTask(id) { pendingTask = id; }

// called every second by the app shell (wherever the user is)
export async function tick() {
  if (!timer || timer.pausedAt) return;
  if (remainingSec() <= 0) await complete(true);
}

async function complete(natural) {
  const tm = timer; if (!tm) return;
  timer = null; await saveTimer();
  if (tm.mode === 'focus') {
    const min = natural ? tm.durSec / 60 : elapsedSecOf(tm) / 60;
    if (min >= 1) {
      await S.addFocus(tm.taskId, tm.start, min);
      const x = fmtDur(min);
      if (natural) {
        if (S.prefs.sounds) playSound(); // the reminder sound, not a beep
        haptic(200); confetti();
        toast(t('focusDone', { x }), { ms: 5000, action: t('breakTime'), onAction: () => startTimer({ mode: 'break', min: tm.plannedMin >= 50 ? 10 : 5 }) });
        notify(t('focus'), t('focusDone', { x }), 'focus');
      } else toast(t('saved') + ' · ' + fmtDur(min));
    } else if (!natural) toast(t('minFocus'));
  } else if (natural) {
    chime('done'); haptic(120); toast(t('breakDone'), { ms: 5000 });
    notify(t('breakTime'), t('breakDone'), 'focus');
  }
  window.gaam.render();
}
function elapsedSecOf(tm) { const now = tm.pausedAt || Date.now(); return Math.max(0, (now - tm.start - (tm.pausedTotal || 0)) / 1000); }

async function startTimer({ mode = 'focus', min, taskId = null }) {
  timer = { mode, taskId, start: Date.now(), durSec: Math.round(min * 60), pausedAt: null, pausedTotal: 0, plannedMin: min };
  await saveTimer(); haptic(20);
  try { navigator.wakeLock?.request('screen').catch(() => {}); } catch {}
  window.gaam.render();
}

let preset = 25;
let chosenTask = null;
export async function renderFocus(el, { syncDot }) {
  if (pendingTask) { chosenTask = pendingTask; pendingTask = null; }
  const tk = today();
  const [dayTasks, sessions] = await Promise.all([S.getDay(tk), S.focusRange(tk, tk)]);
  const open = S.sortTasks(dayTasks.filter(x => !x.done), 'auto');
  const taskId = timer ? timer.taskId : chosenTask;
  const task = taskId ? (dayTasks.find(x => x.id === taskId) || await S.getTask(taskId)) : null;
  const total = sessions.reduce((s, f) => s + f.min, 0);
  const brk = timer?.mode === 'break';
  const dur = timer ? timer.durSec : preset * 60;
  const rem = timer ? remainingSec() : dur;
  const C = 2 * Math.PI * 140;
  const tracked = task ? await S.trackedFor(task.id) : 0;
  const titles = new Map(dayTasks.map(x => [x.id, x.title]));
  el.innerHTML = `<section class="view">
    <header class="top"><div class="hello"><small>${esc(t('todayFocus'))}: ${esc(fmtDur(total))}</small><h1>${esc(brk ? t('breakTime') : t('focus'))}</h1></div>${syncDot}
      <button class="iconbtn" data-act="settings" aria-label="${esc(t('settings'))}">${icon('gear')}</button></header>
    <div class="focus-wrap">
      <button class="card ftask" data-act="pick" ${timer ? 'disabled' : ''} aria-label="${esc(t('chooseTask'))}">${icon('target')}<span><small>${esc(t('focusTask'))}</small><b dir="${dirOf(task?.title)}">${esc(task ? task.title : t('noTask'))}</b>${task?.est || tracked ? `<small>${esc(task.est ? t('tracked', { a: fmtDur(tracked), e: fmtDur(task.est) }) : t('trackedOnly', { a: fmtDur(tracked) }))}</small>` : ''}</span>${timer ? '' : icon('down', 's')}</button>
      <div class="fring${brk ? ' brk' : ''}" role="timer" aria-live="off" aria-label="${esc(t('focusRing', { t: fmtClock(rem) }))}">
        <svg viewBox="0 0 300 300"><circle class="b" cx="150" cy="150" r="140"/><circle class="f" id="fArc" cx="150" cy="150" r="140" stroke-dasharray="${C}" stroke-dashoffset="${C * (1 - rem / dur)}"/></svg>
        <div class="c"><b id="fClock" class="num">${fmtClock(rem)}</b><small>${esc(timer ? (timer.pausedAt ? t('pause') : brk ? t('breakTime') : t('focusing')) : fmtDur(preset))}</small></div>
      </div>
      ${timer ? '' : `<div class="chips" role="group" aria-label="${esc(t('minutes'))}">${PRESETS.map(m => `<button data-pre="${m}" aria-pressed="${preset === m}">${esc(fmtDurShort(m))}</button>`).join('')}</div>`}
      <div class="fctl">${!timer ? `<button class="btn pri" data-act="start">${icon('play', 's')} ${esc(t('start'))}</button>`
        : `${timer.pausedAt ? `<button class="btn pri" data-act="resume">${icon('play', 's')} ${esc(t('resume'))}</button>` : `<button class="btn" data-act="pause">${icon('pause', 's')} ${esc(t('pause'))}</button>`}
           <button class="btn${brk ? '' : ' pri'}" data-act="stop">${icon('stop', 's')} ${esc(brk ? t('skip') : t('stop'))}</button>
           ${brk ? '' : `<button class="btn ghost danger" data-act="discard">${esc(t('reset'))}</button>`}`}</div>
      ${sessions.length ? `<div class="card sess"><div class="ctitle"><h3>${esc(t('sessions'))}</h3><small>${num(sessions.length)}</small></div><ul class="list" style="gap:0">${sessions.sort((a, b) => b.start - a.start).map(f => `<li><span dir="auto">${esc(f.taskId ? titles.get(f.taskId) || '—' : t('noTask'))}</span><span class="num">${esc(fmtTime(new Date(f.start).toTimeString().slice(0, 5)))} · ${esc(fmtDurShort(f.min))}</span></li>`).join('')}</ul></div>` : ''}
    </div></section>`;
  el.onclick = async e => {
    const b = e.target.closest('[data-act],[data-pre]'); if (!b) return;
    if (b.dataset.pre) { preset = +b.dataset.pre; haptic(5); return window.gaam.render(); }
    switch (b.dataset.act) {
      case 'settings': return window.gaam.openSettings();
      case 'pick': return pickTask(open);
      case 'start': return startTimer({ min: preset, taskId: chosenTask });
      case 'pause': timer.pausedAt = Date.now(); await saveTimer(); return window.gaam.render();
      case 'resume': timer.pausedTotal += Date.now() - timer.pausedAt; timer.pausedAt = null; await saveTimer(); return window.gaam.render();
      case 'stop': return complete(false);
      case 'discard': timer = null; await saveTimer(); return window.gaam.render();
    }
  };
}
// live update of the clock without re-rendering
export function paintClock() {
  const c = document.getElementById('fClock'); if (!c || !timer) return;
  const rem = remainingSec();
  c.textContent = fmtClock(rem);
  const arc = document.getElementById('fArc');
  const C = 2 * Math.PI * 140;
  if (arc) arc.setAttribute('stroke-dashoffset', C * (1 - rem / timer.durSec));
  document.title = (timer.pausedAt ? '⏸ ' : '') + fmtClock(rem) + ' · ' + t('appName');
}

function pickTask(open) {
  const s = sheet({ title: t('chooseTask'), body: `<button class="pick" data-t=""><span>${esc(t('noTask'))}</span></button>${open.map(x => `<button class="pick" data-t="${esc(x.id)}" aria-pressed="${chosenTask === x.id}"><span dir="${dirOf(x.title)}">${esc(x.title)}</span>${x.est ? `<small class="tag">${esc(fmtDurShort(x.est))}</small>` : ''}</button>`).join('')}` });
  $$('[data-t]', s.el).forEach(b => b.onclick = () => {
    chosenTask = b.dataset.t || null;
    const tk = open.find(x => x.id === chosenTask);
    if (tk?.est) preset = Math.min(90, Math.max(5, tk.est));
    s.close(); window.gaam.render();
  });
}
