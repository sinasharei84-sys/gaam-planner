// Domain logic: tasks, recurring series, habits, focus, day notes, scoring & stats.
import { idb, openDB, getMeta, setMeta, SYNCED } from './db.js';
import { addDays, today, weekday, calParts, monthEnd, diffDays, parseKey, setDayStart } from './dates.js';

export const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2)).replace(/-/g, '').slice(0, 20);

export const DEFAULT_PREFS = {
  id: 'prefs', name: '', lang: 'fa', cal: 'auto', digits: true, mode: 'system', palette: 'lagoon', fontSize: 'm',
  haptics: true, sounds: true, remSound: 'gaam', remAlarm: false, dayStart: 4, weekStart: 6, goal: 150, sort: 'auto', onboarded: false, u: 1,
};
export let prefs = { ...DEFAULT_PREFS };
export let deviceId = '';

// ---------- events ----------
const listeners = {};
export function on(ev, fn) { (listeners[ev] ||= []).push(fn); return () => listeners[ev] = listeners[ev].filter(f => f !== fn); }
export function emit(ev, data) { (listeners[ev] || []).forEach(f => { try { f(data); } catch (e) { console.error(e); } }); }

let bc = null;
try { bc = new BroadcastChannel('gaam'); bc.onmessage = e => emit('change', { ...e.data, remote: true }); } catch {}

export async function init() {
  await openDB();
  deviceId = await getMeta('deviceId');
  if (!deviceId) { deviceId = uid(); await setMeta('deviceId', deviceId); }
  const p = await idb.get('prefs', 'prefs');
  if (p) prefs = { ...DEFAULT_PREFS, ...p };
  setDayStart(prefs.dayStart);
  try { navigator.storage?.persist?.(); } catch {}
  // scoring model changed (v2: importance tiers, % of the day's own plan) -> recompute history once
  if ((await getMeta('statsV')) !== 2) { try { await rebuildStats(); await setMeta('statsV', 2); } catch (e) { console.error(e); } }
}

// ---------- writing ----------
// Each document keeps a per-field timestamp map (fu). Sync merges field by field, so two devices
// editing different fields of the same task at the same time both keep their change.
const META_KEYS = new Set(['id', 'u', 'u0', 'dev', 'fu', '_prevDate']);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
// a field never edited since creation carries the creation time (u0), not the doc's latest time
const ft = (d, k) => (d.fu && d.fu[k] != null ? d.fu[k] : d.u0 ?? d.u ?? 0);
function stampFields(d, old, now) {
  const fu = { ...(old?.fu || {}) };
  if (!old && d.u0 == null) d.u0 = now;
  if (old) {
    if (old.u0 != null) d.u0 = old.u0; else if (d.u0 == null) d.u0 = old.u || 0;
    const keys = new Set([...Object.keys(d), ...Object.keys(old)]);
    for (const k of keys) if (!META_KEYS.has(k) && !same(d[k], old[k])) fu[k] = now;
  }
  d.fu = fu;
}
// Merge two versions of a document field by field (newest field wins). Habit counters merge per device.
export function mergeDocs(a, b) {
  const out = { id: a.id };
  const fu = {};
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const k of keys) {
    if (META_KEYS.has(k)) continue;
    const ta = ft(a, k), tb = ft(b, k);
    const pickB = tb > ta || (tb === ta && String(b.dev || '') > String(a.dev || ''));
    out[k] = pickB ? b[k] : a[k];
    fu[k] = Math.max(ta, tb);
  }
  if (a.c || b.c) { // per-device counters (habit logs): union, newest entry per device
    const c = { ...(a.c || {}) };
    for (const [dv, e] of Object.entries(b.c || {})) if (!c[dv] || (e.t || 0) > (c[dv].t || 0)) c[dv] = e;
    out.c = c;
    out.v = Math.max(0, Object.values(c).reduce((s, e) => s + (e.n || 0), 0));
  }
  out.fu = fu;
  const z = [a.u0, b.u0].filter(x => x != null); if (z.length) out.u0 = Math.min(...z);
  out.u = Math.max(a.u || 0, b.u || 0);
  const newer = (b.u || 0) >= (a.u || 0) ? b : a;
  out.dev = newer.dev;
  return out;
}

// Every write: stamp updatedAt (u) + device, store locally, queue for sync, refresh stats.
export async function save(col, docs, { silent = false, noStats = false } = {}) {
  docs = Array.isArray(docs) ? docs : [docs];
  if (!docs.length) return;
  const now = Date.now();
  const extra = [];
  const small = docs.length <= 60;
  for (const d of docs) {
    if (d._prevDate) { extra.push(d._prevDate); delete d._prevDate; }
    if (small) { try { stampFields(d, await idb.get(col, d.id), now); } catch {} }
    d.u = Math.max(now, (d.u || 0) + 1); d.dev = deviceId;
  }
  try {
    await idb.putMany(col, docs, true);
  } catch (e) {
    console.error('save failed', e);
    emit('saveError', e);
    throw e;
  }
  if (col === 'prefs') { prefs = { ...DEFAULT_PREFS, ...docs[0] }; setDayStart(prefs.dayStart); }
  if (!noStats) await afterChange(col, docs, extra);
  emit('saved', { col, n: docs.length });
  if (!silent) {
    const msg = { col, ids: docs.map(d => d.id) };
    emit('change', msg);
    try { bc?.postMessage(msg); } catch {}
  }
}

// Apply documents from the server: field-level merge with the local copy.
export async function applyRemote(col, docs) {
  const fresh = [], reupload = [], extra = [];
  for (const d of docs) {
    const cur = await idb.get(col, d.id);
    if (!cur) { fresh.push(d); continue; }
    const m = mergeDocs(cur, d);
    if (same({ ...m, fu: 0, u: 0, dev: 0 }, { ...cur, fu: 0, u: 0, dev: 0 })) continue;
    if (cur.date && cur.date !== m.date) extra.push(cur.date);
    // if our copy still holds newer fields, the merged result must go back to the server
    if (!same({ ...m, fu: 0, u: 0, dev: 0 }, { ...d, fu: 0, u: 0, dev: 0 })) { m.u = Math.max(m.u, Date.now()); reupload.push(m); } else fresh.push(m);
  }
  if (!fresh.length && !reupload.length) return 0;
  try {
    if (fresh.length) await idb.putMany(col, fresh, false);
    if (reupload.length) await idb.putMany(col, reupload, true);
  } catch (e) { emit('saveError', e); throw e; }
  const all = [...fresh, ...reupload];
  if (col === 'prefs') { const p = all.find(x => x.id === 'prefs'); if (p) { prefs = { ...DEFAULT_PREFS, ...p }; setDayStart(prefs.dayStart); emit('prefs'); } }
  if (col === 'series') seriesCache = null;
  await afterChange(col, all, extra);
  emit('change', { col, ids: all.map(d => d.id), remote: true });
  if (reupload.length) emit('saved', { col, n: reupload.length });
  return all.length;
}

async function afterChange(col, docs, extra = []) {
  const dates = new Set(extra);
  for (const d of docs) if (d.date) dates.add(d.date);
  if (col === 'focus') {
    for (const f of docs) if (f.taskId) { const t = await idb.get('tasks', f.taskId); if (t) dates.add(t.date); }
  }
  if (col === 'habits' || col === 'prefs') { dates.add(today()); dates.add(addDays(today(), -1)); }
  for (const k of dates) await recomputeDay(k);
}

// ---------- recurring series ----------
export function seriesMatches(s, k) {
  if (s.deleted || k < s.start || (s.end && k > s.end)) return false;
  const r = s.rule || { freq: 'daily' };
  const n = Math.max(1, r.interval || 1);
  switch (r.freq) {
    case 'daily': return diffDays(s.start, k) % n === 0;
    case 'weekdays': return (r.days || []).includes(weekday(k));
    case 'weekly': { const d = diffDays(s.start, k); return d % 7 === 0 && (d / 7) % n === 0; }
    case 'monthly': {
      const c = s.cal || 'gregory';
      const want = calParts(s.start, c).d;
      const p = calParts(k, c);
      const len = calParts(monthEnd(k, c), c).d;
      return p.d === Math.min(want, len);
    }
  }
  return false;
}
const instId = (sid, k) => sid + '_' + k.replace(/-/g, '');

function instanceFrom(s, k) {
  return {
    id: instId(s.id, k), seriesId: s.id, sdate: k, date: k, title: s.title, notes: s.notes || '', prio: s.prio || 0,
    est: s.est || 0, rem: s.rem || '', alarm: !!(s.rem && s.alarm), mit: !!s.mit, done: false, order: s.order ?? 500,
    steps: (s.steps || []).map(x => ({ id: uid(), t: x.t, d: false })),
    u: 1, // generated: any real edit (on any device) always wins over a generated copy
  };
}

let seriesCache = null;
export async function allSeries() {
  if (!seriesCache) seriesCache = (await idb.all('series')).filter(s => !s.deleted);
  return seriesCache;
}
on('change', e => { if (e.col === 'series') seriesCache = null; });

// Materialise routine instances for a day (deterministic ids => never duplicated across devices)
async function ensureSeries(k) {
  const list = await allSeries();
  const add = [];
  for (const s of list) {
    if (!seriesMatches(s, k)) continue;
    const id = instId(s.id, k);
    if (!(await idb.get('tasks', id))) add.push(instanceFrom(s, k));
  }
  if (add.length) { await idb.putMany('tasks', add, false); await recomputeDay(k); }
}

// ---------- tasks ----------
export async function getDay(k) {
  await ensureSeries(k);
  return (await idb.byIndex('tasks', 'date', k)).filter(t => !t.deleted);
}
export async function getRange(from, to) {
  return (await idb.range('tasks', 'date', from, to)).filter(t => !t.deleted);
}
export const getTask = id => idb.get('tasks', id);
// Unfinished one-off tasks from the last 30 days (routines are not carried over: a missed routine is just missed)
export async function overdue(k) {
  const list = await getRange(addDays(k, -30), addDays(k, -1));
  return list.filter(t => !t.done && !t.seriesId).sort((a, b) => a.date.localeCompare(b.date) || (a.order ?? 0) - (b.order ?? 0));
}
// Full-text search over all tasks (title, notes, steps). Arabic/Persian letter variants are normalised.
const norm = s => String(s || '').toLowerCase().replace(/[يى]/g, 'ی').replace(/ك/g, 'ک').replace(/[\u064B-\u065F\u200c]/g, '').replace(/[۰-۹]/g, d => d.charCodeAt(0) - 1776);
export async function searchTasks(q, limit = 60) {
  const n = norm(q).trim(); if (!n) return [];
  const words = n.split(/\s+/);
  const all = await idb.all('tasks');
  const hit = all.filter(t => !t.deleted && words.every(w => norm(t.title + ' ' + (t.notes || '') + ' ' + (t.steps || []).map(x => x.t).join(' ')).includes(w)));
  return hit.sort((a, b) => b.date.localeCompare(a.date)).slice(0, limit);
}

// ---------- notes ----------
export async function notes() {
  return (await idb.all('notes')).filter(n => !n.deleted && n.text)
    .sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || (b.at || b.u || 0) - (a.at || a.u || 0));
}
export async function saveNote(n) { await save('notes', n); return n; }
export async function deleteNote(n) { await save('notes', { ...n, deleted: true }); }
export async function searchNotes(q, limit = 40) {
  const n = norm(q).trim(); if (!n) return [];
  const words = n.split(/\s+/);
  return (await notes()).filter(x => words.every(w => norm(x.text).includes(w))).slice(0, limit);
}

export function sortTasks(list, mode) {
  const a = [...list];
  if (mode === 'manual') return a.sort((x, y) => (x.order ?? 0) - (y.order ?? 0));
  const pr = p => (p ? p : 9);
  const tm = r => r || '99:99';
  return a.sort((x, y) => (y.mit - x.mit) || (pr(x.prio) - pr(y.prio)) || tm(x.rem).localeCompare(tm(y.rem)) || ((x.order ?? 0) - (y.order ?? 0)));
}

export async function createTask(fields) {
  const k = fields.date || today();
  const day = await getDay(k);
  const maxOrder = day.reduce((m, t) => Math.max(m, t.order ?? 0), 0);
  if (fields.repeat && fields.repeat.freq !== 'none') {
    const s = await createSeries({ ...fields, start: k }, false);
    await ensureSeries(k);
    const inst = await idb.get('tasks', instId(s.id, k));
    if (inst && fields.mit) { inst.mit = true; await save('tasks', inst); }
    else emit('change', { col: 'tasks', ids: [] });
    return inst;
  }
  const t = {
    id: uid(), title: fields.title.trim(), notes: fields.notes || '', date: k, prio: fields.prio || 0, est: fields.est || 0,
    rem: fields.rem || '', alarm: !!(fields.rem && fields.alarm), mit: !!fields.mit, done: false, order: maxOrder + 10, steps: fields.steps || [], created: Date.now(),
  };
  await save('tasks', t);
  return t;
}

export async function updateTask(t, changes) {
  const prev = t.date;
  Object.assign(t, changes);
  if (changes.date && changes.date !== prev) t._prevDate = prev;
  await save('tasks', t);
  return t;
}

export function canComplete(k) { return k <= today(); }

export async function toggleDone(t) {
  if (!t.done && !canComplete(t.date)) throw new Error('future');
  t.done = !t.done;
  t.doneAt = t.done ? Date.now() : null;
  await save('tasks', t);
}

export async function deleteTask(t) {
  t.deleted = true;
  await save('tasks', t);
}
export async function restoreTask(t) { t.deleted = false; await save('tasks', t); }

export async function moveTask(t, k) {
  const prev = t.date;
  if (prev === k) return t;
  const day = await getDay(k);
  t.order = day.reduce((m, x) => Math.max(m, x.order ?? 0), 0) + 10;
  t.date = k; t._prevDate = prev;
  if (t.seriesId) t.custom = true;
  if (t.date > today() && t.done) { t.done = false; t.doneAt = null; }
  await save('tasks', t);
  return t;
}
// Batch move: pairs of [task, targetDay]; one write, one re-render.
export async function moveMany(pairs) {
  const top = {}, out = [];
  for (const [t, k] of pairs) {
    if (!k || t.date === k) continue;
    if (!(k in top)) top[k] = (await getDay(k)).reduce((m, x) => Math.max(m, x.order ?? 0), 0);
    top[k] += 10; t.order = top[k];
    t._prevDate = t.date; t.date = k;
    if (t.seriesId) t.custom = true;
    if (t.date > today() && t.done) { t.done = false; t.doneAt = null; }
    out.push(t);
  }
  if (out.length) await save('tasks', out);
}
export async function copyTask(t, k) {
  const day = await getDay(k);
  const c = {
    id: uid(), title: t.title, notes: t.notes || '', date: k, prio: t.prio, est: t.est, rem: t.rem, alarm: !!(t.rem && t.alarm), mit: false, done: false,
    order: day.reduce((m, x) => Math.max(m, x.order ?? 0), 0) + 10, steps: (t.steps || []).map(s => ({ ...s, id: uid(), d: false })),
    created: Date.now(),
  };
  await save('tasks', c);
  return c;
}

// Drag & drop: renumber the day so the new order is explicit and stable
export async function reorder(dayList, movedId, toIndex) {
  const list = [...dayList];
  const from = list.findIndex(t => t.id === movedId);
  if (from < 0) return;
  const [m] = list.splice(from, 1);
  list.splice(Math.max(0, Math.min(list.length, toIndex)), 0, m);
  const changed = [];
  list.forEach((t, i) => { const o = (i + 1) * 10; if (t.order !== o) { t.order = o; changed.push(t); } });
  if (changed.length) await save('tasks', changed);
}

// ---------- series CRUD ----------
export async function createSeries(f, emitIt = true) {
  const s = {
    id: uid(), title: f.title.trim(), notes: f.notes || '', prio: f.prio || 0, mit: !!f.mit, est: f.est || 0, rem: f.rem || '', alarm: !!(f.rem && f.alarm),
    steps: (f.steps || []).map(x => ({ t: x.t })), rule: f.repeat, start: f.start || today(), end: f.end || null,
    cal: f.cal || 'gregory', order: 500,
  };
  await save('series', s, { silent: !emitIt });
  seriesCache = null;
  return s;
}

// "This and all upcoming": update series in place if the rule is unchanged, otherwise split it.
export async function editSeriesFrom(inst, fields) {
  const s = await idb.get('series', inst.seriesId);
  if (!s) return updateTask(inst, fields);
  const k = inst.date;
  const ruleChanged = fields.repeat && JSON.stringify(fields.repeat) !== JSON.stringify(s.rule);
  const base = { title: fields.title, notes: fields.notes, prio: fields.prio, mit: !!fields.mit, est: fields.est, rem: fields.rem, alarm: !!(fields.rem && fields.alarm), steps: (fields.steps || []).map(x => ({ t: x.t })) };
  const future = (await idb.range('tasks', 'date', k, '9999')).filter(t => t.seriesId === s.id && !t.deleted && !t.done);
  if (!ruleChanged && k > s.start) {
    // keep series history, just change template + upcoming non-customised copies
    Object.assign(s, base);
    await save('series', s);
    const upd = future.filter(t => !t.custom || t.id === inst.id).map(t => Object.assign(t, base, { steps: t.steps?.length ? t.steps : base.steps.map(x => ({ id: uid(), t: x.t, d: false })) }));
    if (fields.date && fields.date !== inst.date) { inst.custom = true; }
    await save('tasks', upd);
    return;
  }
  if (!ruleChanged) { Object.assign(s, base); await save('series', s); }
  else {
    s.end = addDays(k, -1);
    await save('series', s);
    const del = future.map(t => Object.assign(t, { deleted: true }));
    await save('tasks', del);
    if (fields.repeat.freq !== 'none') await createSeries({ ...fields, start: k, cal: fields.cal });
    else await createTask({ ...fields, date: k, repeat: null });
    seriesCache = null;
    await ensureSeries(k);
    emit('change', { col: 'tasks', ids: [] });
    return;
  }
  const upd = future.map(t => Object.assign(t, base));
  await save('tasks', upd);
}

export async function deleteSeriesFrom(inst) {
  const s = await idb.get('series', inst.seriesId);
  const k = inst.date;
  if (s) {
    if (k <= s.start) s.deleted = true; else s.end = addDays(k, -1);
    await save('series', s);
  }
  const future = (await idb.range('tasks', 'date', k, '9999')).filter(t => t.seriesId === inst.seriesId && !t.deleted && !t.done);
  await save('tasks', future.map(t => Object.assign(t, { deleted: true })));
  seriesCache = null;
}
export async function deleteSeries(s) {
  s.deleted = true; await save('series', s);
  const future = (await idb.range('tasks', 'date', today(), '9999')).filter(t => t.seriesId === s.id && !t.deleted && !t.done);
  await save('tasks', future.map(t => Object.assign(t, { deleted: true })));
  seriesCache = null;
}

// ---------- habits ----------
export async function habits(includeArchived = false) {
  const all = (await idb.all('habits')).filter(h => !h.deleted && (includeArchived || !h.archived));
  return all.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
}
export const habitDue = (h, k) => !h.days?.length || h.days.includes(weekday(k));
export const logId = (hid, k) => hid + '_' + k.replace(/-/g, '');
export async function logsRange(from, to) { return idb.range('logs', 'date', from, to); }
export async function setHabit(h, k, v) {
  if (k > today()) throw new Error('future');
  const id = logId(h.id, k);
  const cur = (await idb.get('logs', id)) || { id, habitId: h.id, date: k, v: 0 };
  const c = { ...(cur.c || (cur.v ? { _: { n: cur.v, t: 0 } } : {})) };
  const sum = Object.values(c).reduce((s, e) => s + (e.n || 0), 0);
  const want = Math.max(0, v);
  const mine = c[deviceId] || { n: 0, t: 0 };
  c[deviceId] = { n: mine.n + (want - sum), t: Date.now() };
  cur.c = c;
  cur.v = want;
  await save('logs', cur);
  return cur.v;
}
export function habitStreak(h, logMap, k = today()) {
  const target = h.type === 'count' ? (h.target || 1) : 1;
  let n = 0, d = k, guard = 0;
  // today not yet completed doesn't break the streak
  if (!((logMap.get(logId(h.id, d))?.v || 0) >= target)) d = addDays(d, -1);
  while (guard++ < 3700) {
    if (h.created && d < h.created) break;
    if (habitDue(h, d)) {
      if ((logMap.get(logId(h.id, d))?.v || 0) >= target) n++; else break;
    }
    d = addDays(d, -1);
  }
  return n;
}

// ---------- focus ----------
export async function addFocus(taskId, startMs, min) {
  const f = { id: uid(), taskId: taskId || null, start: startMs, min: Math.round(min * 10) / 10, date: today() };
  await save('focus', f);
  return f;
}
export async function trackedFor(taskId) {
  const list = await idb.byIndex('focus', 'taskId', taskId);
  return list.filter(f => !f.deleted).reduce((s, f) => s + f.min, 0);
}
export async function focusRange(from, to) { return (await idb.range('focus', 'date', from, to)).filter(f => !f.deleted); }

// ---------- day notes (intention, win) ----------
export async function getDayNote(k) { return (await idb.get('days', k)) || { id: k, date: k }; }
export async function saveDayNote(n) { await save('days', n); }

// ---------- scoring ----------
// Three importance tiers. Points grow faster than linearly so one critical task is worth more than
// a pile of small ones ("eat the frog"), and the day's score is a percentage of the day's OWN plan,
// so splitting tasks or over-planning never inflates it.
export const TIER_PTS = { 1: 10, 2: 20, 3: 40 };
export const HABIT_XP = 10;
export const SUCCESS = 0.8; // a "successful day" = 80% of the day's points (perfection is not required)
export const tierOf = t => (t.mit ? 3 : (t.prio === 1 || t.prio === 2) ? 2 : 1);
export const tierFields = n => (n === 3 ? { mit: true, prio: 1 } : n === 2 ? { mit: false, prio: 2 } : { mit: false, prio: 0 });
export const taskPts = t => TIER_PTS[tierOf(t)];
export const focusXp = () => 0;

function computeDay(k, tasks, focus, tracked, hs, logs) {
  let earned = 0, possible = 0, done = 0, mitDone = 0, mitTotal = 0, planned = 0, doneMin = 0;
  for (const t of tasks) {
    const pts = taskPts(t);
    possible += pts;
    planned += t.est || 0;
    if (t.mit) mitTotal++;
    if (t.done) {
      done++; earned += pts; if (t.mit) mitDone++;
      doneMin += tracked(t.id) || t.est || 0;
    }
  }
  const focusMin = focus.reduce((s, f) => s + f.min, 0);
  let habitsDone = 0, habitsDue = 0;
  for (const h of hs) {
    if (h.created && k < h.created) continue;
    if (!habitDue(h, k)) continue;
    habitsDue++;
    const l = logs.find(x => x.habitId === h.id);
    if ((l?.v || 0) >= (h.type === 'count' ? (h.target || 1) : 1)) habitsDone++;
  }
  earned += habitsDone * HABIT_XP; possible += habitsDue * HABIT_XP;
  const pct = possible ? earned / possible : 0;
  return { id: k, v: 2, xp: earned, possible, pct, done, total: tasks.length, mitDone, mitTotal, focusMin: Math.round(focusMin), habitsDone, habitsDue, planned, doneMin,
    rest: possible === 0, met: possible > 0 && pct >= SUCCESS - 1e-9 };
}
export async function recomputeDay(k) {
  const tasks = (await idb.byIndex('tasks', 'date', k)).filter(t => !t.deleted);
  const focus = (await idb.byIndex('focus', 'date', k)).filter(f => !f.deleted);
  const hs = await habits();
  const logs = await idb.byIndex('logs', 'date', k);
  const tr = new Map();
  for (const t of tasks) if (t.done) tr.set(t.id, await trackedFor(t.id));
  const st = computeDay(k, tasks, focus, id => tr.get(id) || 0, hs, logs);
  try { await idb.put('stats', st); } catch (e) { emit('saveError', e); }
  return st;
}
export async function statsRange(from, to) {
  const rows = await idb.keys('stats', from, to).catch(() => null);
  return rows || [];
}
export async function allStats() { return idb.all('stats'); }
// Recompute every day in memory (used after restore / goal change): one read per store, one bulk write.
export async function rebuildStats() {
  const group = (arr, key = 'date') => { const m = new Map(); for (const x of arr) { if (x.deleted) continue; (m.get(x[key]) || m.set(x[key], []).get(x[key])).push(x); } return m; };
  const tasks = group(await idb.all('tasks'));
  const focusAll = await idb.all('focus');
  const focus = group(focusAll);
  const logs = group(await idb.all('logs'));
  const tracked = new Map();
  for (const f of focusAll) if (f.taskId && !f.deleted) tracked.set(f.taskId, (tracked.get(f.taskId) || 0) + f.min);
  const hs = await habits();
  const dates = new Set([...tasks.keys(), ...focus.keys(), ...logs.keys()]);
  const rows = [...dates].map(k => computeDay(k, tasks.get(k) || [], focus.get(k) || [], id => tracked.get(id) || 0, hs, logs.get(k) || []));
  await idb.clear('stats');
  await idb.putMany('stats', rows, false);
}

// Streak with the "never miss twice" rule
export function streakInfo(stats) {
  const m = new Map(stats.map(s => [s.id, s]));
  const k0 = today();
  let cur = 0, d = k0, miss = 0;
  if (!m.get(d)?.met) d = addDays(d, -1); // today still in progress
  for (let i = 0; i < 4000; i++) {
    const s = m.get(d);
    if (s?.met) { cur++; miss = 0; }
    else if (!s || !s.rest) { miss++; if (miss >= 2) break; } // a day with nothing planned is a rest day: neutral
    d = addDays(d, -1);
  }
  // best streak across history
  const keys = [...m.keys()].sort();
  let best = 0, run = 0, ms = 0;
  if (keys.length) {
    let k = keys[0];
    while (k <= k0) {
      const s = m.get(k);
      if (s?.met) { run++; ms = 0; } else if (!s || !s.rest) { ms++; if (ms >= 2) run = 0; }
      best = Math.max(best, run);
      k = addDays(k, 1);
    }
  }
  return { cur, best: Math.max(best, cur) };
}
export function levelOf(total) {
  const lvl = Math.floor(Math.sqrt(total / 50)) + 1;
  const next = 50 * lvl * lvl;
  const prev = 50 * (lvl - 1) * (lvl - 1);
  return { lvl, next, prev, toNext: next - total, pct: (total - prev) / (next - prev) };
}

// ---------- export / import ----------
export async function exportAll() {
  const out = { app: 'gaam', format: 1, exported: new Date().toISOString(), data: {} };
  for (const c of SYNCED) out.data[c] = await idb.all(c);
  return out;
}
export function summarize(b) {
  const d = b.data || {};
  const tasks = (d.tasks || []).filter(t => !t.deleted);
  const dates = tasks.map(t => t.date).sort();
  return { tasks: tasks.length, habits: (d.habits || []).filter(h => !h.deleted).length, series: (d.series || []).filter(s => !s.deleted).length,
    focus: (d.focus || []).length, notes: (d.notes || []).filter(n => !n.deleted && n.text).length, from: dates[0], to: dates[dates.length - 1], exported: b.exported };
}
export function validBackup(b) { return b && b.app === 'gaam' && b.data && typeof b.data === 'object'; }
export async function importAll(b, mode) {
  let n = 0;
  for (const c of SYNCED) {
    const local = new Map((await idb.all(c)).map(d => [d.id, d]));
    const incoming = (b.data[c] || []).filter(d => d && d.id);
    let docs;
    if (mode === 'replace') {
      // tombstone what is not in the backup (so deletion also reaches other devices), then write the backup
      const keep = new Set(incoming.map(d => d.id));
      const gone = c === 'prefs' ? [] : [...local.values()].filter(d => !keep.has(d.id) && !d.deleted).map(d => ({ ...d, deleted: true }));
      docs = [...gone, ...incoming.map(d => ({ ...d }))];
    } else {
      docs = incoming.filter(d => { const cur = local.get(d.id); return !cur || (d.u || 0) > (cur.u || 0); }).map(d => ({ ...d }));
    }
    for (let i = 0; i < docs.length; i += 2000) await save(c, docs.slice(i, i + 2000), { silent: true, noStats: true });
    n += incoming.length && docs.length ? Math.min(docs.length, incoming.length) : 0;
  }
  seriesCache = null;
  const p = await idb.get('prefs', 'prefs'); if (p) { prefs = { ...DEFAULT_PREFS, ...p }; setDayStart(prefs.dayStart); }
  await rebuildStats();
  emit('prefs');
  emit('change', { col: '*', ids: [] });
  return n;
}
export async function wipeAll() {
  for (const c of [...SYNCED, 'stats', 'outbox']) await idb.clear(c);
  for (const k of ['cursor', 'timer', 'syncCfg']) await idb.del('meta', k).catch(() => {});
}

export async function savePrefs(changes) {
  const p = { ...prefs, ...changes, id: 'prefs' };
  await save('prefs', p);
  emit('prefs');
}
export { parseKey };
