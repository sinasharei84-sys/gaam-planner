// Stats: loads only the selected range (by date index). Year view aggregates by week so bars stay readable on a phone.
import * as S from './store.js';
import { t, num, fmtDate, fmtDur, fmtDurShort, dirOf, getLang, dayNum } from './i18n.js';
import { today, addDays, weekday, rangeKeys } from './dates.js';
import { $, $$, esc, icon } from './ui.js';
import { barChart } from './charts.js';

let range = 7;
export async function renderStats(el, { syncDot }) {
  const tk = today();
  const from = addDays(tk, -(range - 1));
  const [stats, all, tasks, focus, habits, logs] = await Promise.all([
    S.statsRange(from, tk), S.allStats(), S.getRange(from, tk), S.focusRange(from, tk), S.habits(), S.logsRange(from, tk)]);
  const sm = new Map(stats.map(s => [s.id, s]));
  const keys = rangeKeys(from, tk);
  const totalAll = all.reduce((a, s) => a + s.xp, 0);
  const lv = S.levelOf(totalAll);
  const xpR = stats.reduce((a, s) => a + s.xp, 0);
  const doneR = stats.reduce((a, s) => a + s.done, 0), totR = stats.reduce((a, s) => a + s.total, 0);
  const focusR = stats.reduce((a, s) => a + s.focusMin, 0);
  const streak = S.streakInfo(all);
  const pc = v => num(Math.round(v)) + (getLang() === 'fa' ? '٪' : '%');
  const okDays = stats.filter(s => s.met).length, planDays = stats.filter(s => s.possible > 0).length;

  // bucket days (weekly for 90/365)
  const bucket = range > 31 ? 7 : 1;
  const groups = [];
  for (let i = 0; i < keys.length; i += bucket) groups.push(keys.slice(i, i + bucket));
  const short = g => bucket === 1 ? (range <= 7 ? t('wd')[weekday(g[0])] : dayNum(g[0])) : dayNum(g[0]);
  const label = g => g.length === 1 ? fmtDate(g[0], { weekday: 'short', day: 'numeric', month: 'short' }) : fmtDate(g[0], { day: 'numeric', month: 'short' }) + ' – ' + fmtDate(g[g.length - 1], { day: 'numeric', month: 'short' });
  const sum = (g, f) => g.reduce((a, k) => a + (sm.get(k)?.[f] || 0), 0);
  // day score = % of that day's own points; weekly buckets average the days that had a plan
  const xpData = groups.map(g => {
    const days = g.map(k => sm.get(k)).filter(x => x && x.possible > 0);
    const v = days.length ? 100 * days.reduce((a, x) => a + x.pct, 0) / days.length : 0;
    const extra = bucket === 1 && days[0] ? ' · ' + t('ofPts', { a: num(days[0].xp), b: num(days[0].possible) }) + ' · ' + num(days[0].done) + '/' + num(days[0].total) : (bucket > 1 ? (getLang() === 'fa' ? ' (میانگین)' : ' (avg)') : '');
    return { short: short(g), v, tip: t('barTip', { d: label(g), v: pc(v) + extra }) };
  });
  // points per day: what you earned (solid) against what that day's plan was worth (faint); weekly buckets sum
  const ptsData = groups.map(g => {
    const v = sum(g, 'xp'), pos = sum(g, 'possible');
    const extra = bucket > 1 ? ' ' + t('weekTotal') : (pos ? ' · ' + pc(100 * v / pos) : '');
    return { short: short(g), v, g: pos, tip: t('barTip', { d: label(g), v: t('ofPts', { a: num(v), b: num(pos) }) + extra }) };
  });
  // average over finished days (or weeks) only: today is still in progress
  const hasPts = ptsData.some(d => d.g > 0 || d.v > 0);
  const ptsAvg = (() => { const p = ptsData.filter((d, i) => d.g > 0 && !groups[i].includes(tk)); return p.length ? p.reduce((a, d) => a + d.v, 0) / p.length : 0; })();

  // weekday productivity (avg XP)
  const wdSum = Array(7).fill(0), wdN = Array(7).fill(0);
  for (const s of all) { if (!(s.possible > 0)) continue; const w = weekday(s.id); wdSum[w] += 100 * s.pct; wdN[w]++; }
  const wdData = (() => { const ws = S.prefs.weekStart ?? 6; return [0, 1, 2, 3, 4, 5, 6].map(i => (ws + i) % 7).map(w => ({ short: t('wd')[w], v: wdN[w] ? wdSum[w] / wdN[w] : 0, tip: t('barTip', { d: t('wdLong')[w], v: pc(wdN[w] ? wdSum[w] / wdN[w] : 0) }) })); })();
  // best weekday: highest average day %, counting only weekdays seen at least twice (one lucky day isn't a pattern)
  const bestWd = (() => { if (all.length < 7) return ''; let w = -1; for (let d = 0; d < 7; d++) if (wdN[d] >= 2 && wdSum[d] > 0 && (w < 0 || wdSum[d] / wdN[d] > wdSum[w] / wdN[w])) w = d; return w < 0 ? '' : t('wdLong')[w]; })();

  // estimate vs actual
  const tracked = new Map();
  for (const f of focus) if (f.taskId) tracked.set(f.taskId, (tracked.get(f.taskId) || 0) + f.min);
  const pairs = tasks.filter(x => x.est && tracked.get(x.id)).map(x => ({ title: x.title, e: x.est, a: tracked.get(x.id) })).sort((a, b) => b.a - a.a).slice(0, 12);
  const sumE = pairs.reduce((a, p) => a + p.e, 0), sumA = pairs.reduce((a, p) => a + p.a, 0);
  const ratio = sumE ? sumA / sumE : 1;
  const accuracy = pairs.length < 2 ? '' : ratio > 1.15 ? t('accuracyUnder', { p: num(Math.round((ratio - 1) * 100)) }) : ratio < 0.85 ? t('accuracyOver', { p: num(Math.round((1 - ratio) * 100)) }) : t('accuracyGood');
  const pmax = Math.max(1, ...pairs.map(p => Math.max(p.e, p.a)));

  // habits consistency
  const lmap = new Map(logs.map(l => [l.id, l]));
  const hrows = habits.map(h => {
    const target = h.type === 'count' ? h.target || 1 : 1;
    let due = 0, ok = 0;
    for (const k of keys) { if (h.created && k < h.created) continue; if (!S.habitDue(h, k)) continue; due++; if ((lmap.get(S.logId(h.id, k))?.v || 0) >= target) ok++; }
    return { h, pct: due ? Math.round(100 * ok / due) : 0, ok, due };
  });

  el.innerHTML = `<section class="view stack-gap">
    <header class="top"><div class="hello"><small>${esc(t('tagline'))}</small><h1>${esc(t('stats'))}</h1></div>${syncDot}
      <button class="iconbtn" data-act="settings" aria-label="${esc(t('settings'))}">${icon('gear')}</button></header>
    <div class="card lvl"><div class="badge num">${num(lv.lvl)}</div><div class="grow"><b>${esc(t('level', { n: num(lv.lvl) }))}</b> <small>· ${num(totalAll)} ${esc(t('xp'))}</small>
      <div class="prog" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(lv.pct * 100)}" aria-label="${esc(t('toNext', { n: num(lv.toNext), l: num(lv.lvl + 1) }))}"><i style="width:${Math.round(lv.pct * 100)}%"></i></div>
      <small>${esc(t('toNext', { n: num(lv.toNext), l: num(lv.lvl + 1) }))}</small></div></div>
    <div class="seg" role="group" aria-label="${esc(t('stats'))}">${[[7, 'last7'], [30, 'last30'], [90, 'last90'], [365, 'last365']].map(([n, k]) => `<button data-r="${n}" aria-pressed="${range === n}">${esc(t(k))}</button>`).join('')}</div>
    <div class="kgrid">
      <div class="card kbox"><small>${esc(t('totalXp'))}</small><b class="num">${num(xpR)}</b></div>
      <div class="card kbox"><small>${esc(t('completion'))}</small><b class="num">${totR ? num(Math.round(100 * doneR / totR)) + (getLang() === 'fa' ? '٪' : '%') : '—'}</b><small>${num(doneR)} / ${num(totR)}</small></div>
      <div class="card kbox"><small>${esc(t('successDays'))}</small><b class="num">${num(okDays)}</b><small>${esc(t('ofDays', { n: num(planDays) }))}</small></div>
      <div class="card kbox"><small>${esc(t('bestStreak'))}</small><b class="num">${num(streak.best)}</b><small>${esc(t('streak'))}: ${num(streak.cur)}</small></div>
    </div>
    <div class="card"><div class="ctitle"><h3>${esc(t('dayScore'))}</h3><small>${esc(t('chartHint'))}</small></div><div id="cXp"></div></div>
    <div class="card"><div class="ctitle"><h3>${esc(t('dayPoints'))}</h3><small>${esc(t('chartHint'))}</small></div><div id="cPts"></div>
      ${hasPts ? `<div class="legend"><span><i style="background:var(--acc)"></i>${esc(t('ptsEarned'))}</span><span><i style="background:color-mix(in srgb,var(--acc) 22%,transparent)"></i>${esc(t('ptsPlanned'))}</span>${ptsAvg ? `<span><i class="ln"></i>${esc(t('avgLine'))} <b class="num">${num(Math.round(ptsAvg))}</b></span>` : ''}</div>` : ''}</div>
    <div class="card"><div class="ctitle"><h3>${esc(t('byWeekday'))}</h3>${bestWd ? `<small>${esc(t('bestDay', { d: bestWd }))}</small>` : ''}</div><div id="cW"></div></div>
    <div class="card"><div class="ctitle"><h3>${esc(t('estVsActual'))}</h3></div>
      ${pairs.length ? `<div class="legend"><span><i style="background:color-mix(in srgb,var(--ink2) 45%,transparent)"></i>${esc(t('estimated'))}</span><span><i style="background:var(--acc)"></i>${esc(t('actual'))}</span></div>
      ${accuracy ? `<p class="hint" style="margin:8px 0 0">${esc(accuracy)}</p>` : ''}
      <div class="pairs">${pairs.map(p => `<div class="pair" role="group" aria-label="${esc(p.title + ': ' + t('estimated') + ' ' + fmtDur(p.e) + ', ' + t('actual') + ' ' + fmtDur(p.a))}"><div class="pn"><span dir="${dirOf(p.title)}">${esc(p.title)}</span><small>${esc(fmtDurShort(p.a))} / ${esc(fmtDurShort(p.e))}</small></div>
        <div class="pbar e"><i style="width:${100 * p.e / pmax}%"></i></div><div class="pbar a${p.a > p.e * 1.15 ? ' over' : ''}"><i style="width:${100 * p.a / pmax}%"></i></div></div>`).join('')}</div>`
        : `<p class="hint" style="margin:8px 0 0">${esc(t('noData'))}</p>`}</div>
    ${hrows.length ? `<div class="card"><div class="ctitle"><h3>${esc(t('habitConsistency'))}</h3></div>${hrows.map(r => `<div class="hrow"><span dir="${dirOf(r.h.name)}">${esc(r.h.name)}</span><div class="pbar a" role="progressbar" aria-valuenow="${r.pct}" aria-valuemin="0" aria-valuemax="100" aria-label="${esc(r.h.name)}"><i style="width:${r.pct}%;background:${esc(r.h.color || 'var(--acc)')}"></i></div><b class="num">${num(r.pct)}${getLang() === 'fa' ? '٪' : '%'}</b></div>`).join('')}</div>` : ''}
  </section>`;
  if (stats.length) {
    barChart($('#cXp', el), xpData, { goal: 80, label: t('dayScore') });
  } else $('#cXp', el).innerHTML = `<p class="hint">${esc(t('noData'))}</p>`;
  if (hasPts) barChart($('#cPts', el), ptsData, { avg: ptsAvg, label: t('dayPoints') });
  else $('#cPts', el).innerHTML = `<p class="hint">${esc(t('noData'))}</p>`;
  if (all.length >= 7) barChart($('#cW', el), wdData, { goal: 80, label: t('byWeekday') });
  else $('#cW', el).innerHTML = `<p class="hint">${esc(t('noData'))}</p>`;
  el.onclick = e => {
    const b = e.target.closest('[data-r],[data-act]'); if (!b) return;
    if (b.dataset.act === 'settings') return window.gaam.openSettings();
    range = +b.dataset.r; window.gaam.render();
  };
}
