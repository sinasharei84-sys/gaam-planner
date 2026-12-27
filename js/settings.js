// Settings, sync setup/status, backup & restore, reminders/.ics, onboarding.
import * as S from './store.js';
import { t, num, fmtBytes, getLang, fmtDate } from './i18n.js';
import { today, addDays } from './dates.js';
import { $, $$, esc, icon, sheet, toast, choose, shareOrDownload, haptic, closeAllSheets } from './ui.js';
import * as Sync from './sync.js';
import { notifPermission, askNotif, notify, buildIcs } from './reminders.js';
import { isApp, A, notifStatus } from './native.js';
import { currentSound, openSoundPicker } from './sound.js';
import { idb } from './db.js';

export const VERSION = '1.9.0';
const PALETTES = [['lagoon', '#0e9488'], ['indigo', '#4f46e5'], ['ocean', '#1c7ed6'], ['forest', '#2b8a3e'], ['sunset', '#e8590c'], ['rose', '#d6336c'], ['graphite', '#343a40']];

const seg = (name, val, opts) => `<div class="seg" role="group" data-seg="${name}">${opts.map(([v, l]) => `<button type="button" data-v="${v}" aria-pressed="${String(val) === String(v)}">${esc(l)}</button>`).join('')}</div>`;

export function openSettings() {
  const p = S.prefs;
  const s = sheet({ title: t('settings'), full: true, body: `
    <div class="gtitle">${esc(t('profile'))}</div>
    <div class="group"><div class="setrow"><label for="stName" style="flex:1">${esc(t('yourName'))}</label><input id="stName" class="inp" dir="auto" style="max-width:55%" value="${esc(p.name)}"></div></div>

    <div class="gtitle">${esc(t('language'))} · ${esc(t('calendar'))}</div>
    <div class="group" style="padding:12px 14px">
      ${seg('lang', p.lang, [['fa', 'فارسی'], ['en', 'English']])}
      <div style="height:10px"></div>
      ${seg('cal', p.cal, [['auto', t('calAuto')], ['persian', t('calJalali')], ['gregory', t('calGreg')]])}
      <label class="switch"><span>${esc(t('digits'))}</span><input type="checkbox" data-bool="digits" ${p.digits ? 'checked' : ''}></label>
    </div>

    <div class="gtitle">${esc(t('appearance'))}</div>
    <div class="group" style="padding:12px 14px">
      ${seg('mode', p.mode, [['system', t('mSystem')], ['light', t('mLight')], ['dark', t('mDark')], ['black', t('mBlack')]])}
      <div class="swatches" role="group" aria-label="${esc(t('palette'))}">${PALETTES.map(([k, c]) => `<button class="sw" data-pal="${k}" style="background:${c}" aria-label="${esc(t('palette'))}: ${k}" aria-pressed="${p.palette === k}"></button>`).join('')}</div>
      ${seg('fontSize', p.fontSize, [['s', t('fsS')], ['m', t('fsM')], ['l', t('fsL')]])}
      <label class="switch"><span>${esc(t('haptics'))}</span><input type="checkbox" data-bool="haptics" ${p.haptics ? 'checked' : ''}></label>
      <label class="switch" style="border-top:1px solid var(--line)"><span>${esc(t('sounds'))}</span><input type="checkbox" data-bool="sounds" ${p.sounds ? 'checked' : ''}></label>
    </div>

    <div class="gtitle">${esc(t('dayRules'))}</div>
    <div class="group">
      <div class="setrow"><span><label for="stDay">${esc(t('dayStart'))}</label><small>${esc(t('dayStartHint'))}</small></span>
        <select id="stDay" class="inp">${Array.from({ length: 13 }, (_, h) => `<option value="${h}" ${p.dayStart === h ? 'selected' : ''}>${num(String(h).padStart(2, '0') + ':00')}</option>`).join('')}</select></div>
      <div class="setrow"><label for="stWeek" style="flex:1">${esc(t('weekStart'))}</label>
        <select id="stWeek" class="inp">${[6, 0, 1].map(d => `<option value="${d}" ${p.weekStart === d ? 'selected' : ''}>${esc(t('wdLong')[d])}</option>`).join('')}</select></div>
      <div class="setrow"><span style="flex:1">${esc(t('defaultSort'))}</span>${seg('sort', p.sort, [['auto', t('sortAuto')], ['manual', t('sortManual')]])}</div>
    </div>

    <div class="gtitle">${esc(t('reminders'))}</div>
    <div class="group" style="padding:12px 14px">
      <p class="hint" style="margin:0 0 10px">${esc(t(isApp ? 'notifNoteApp' : 'notifNote'))}</p>
      ${isApp ? `<div class="setrow"><span id="nStat"></span><button class="btn sm" data-x="notif" hidden>${icon('bell', 's')} ${esc(t('remNotifFix'))}</button></div>
      <div class="setrow"><span id="bStat"></span><button class="btn sm" data-x="battery" hidden>${esc(t('remBatteryFix'))}</button></div>`
      : `<div class="setrow"><span id="nStat">${esc(t('notifStatus', { s: nLabel() }))}</span><button class="btn sm" data-x="notif">${icon('bell', 's')} ${esc(t('notifOn'))}</button></div>`}
      <div class="setrow"><span>${esc(t('remSound'))}</span><button class="btn sm" data-x="sound">${icon('volume', 's')} <span id="sndName">${esc(t('snd_' + currentSound()))}</span></button></div>
      <div class="setrow"><span>${esc(t('testNotif'))}${isApp ? `<small>${esc(t('testCloseHint'))}</small>` : ''}</span><button class="btn sm" data-x="test" aria-label="${esc(t('testNotif'))}">${icon('bell', 's')}</button></div>
      <div class="setrow"><span>${esc(t('testAlarm'))}<small>${esc(t(isApp ? 'kindAlarmD' : 'kindAlarmWebD'))}</small></span><button class="btn sm" data-x="testAlarm" aria-label="${esc(t('testAlarm'))}">${icon('alarm', 's')}</button></div>
      <div class="setrow"><span>${esc(t('icsExport'))}<small>${esc(t('icsDays'))}</small></span><button class="btn sm pri" data-x="ics" aria-label="${esc(t('icsExport'))}">${icon('calendar', 's')} .ics</button></div>
    </div>

    <div class="gtitle">${esc(t('sync'))}</div>
    <div class="group" style="padding:12px 14px"><div class="setrow"><span id="syncLine"></span><button class="btn sm" data-x="sync">${icon('cloud', 's')} ${esc(t('sync'))}</button></div></div>

    <div class="gtitle">${esc(t('data'))}</div>
    <div class="group" style="padding:12px 14px">
      <div class="actions" style="margin-top:4px"><button class="btn" data-x="backup">${icon('download', 's')} ${esc(t('backupDl'))}</button>
      <label class="btn" style="cursor:pointer">${icon('upload', 's')} ${esc(t('restore'))}<input type="file" accept=".json,application/json" hidden id="restoreFile"></label></div>
      <p class="hint" id="storageLine" style="margin:12px 0 4px"></p>
      <button class="btn ghost danger block" data-x="wipe">${esc(t('wipe'))}</button>
    </div>

    <div class="gtitle">${esc(t('scoring'))}</div>
    <div class="group" style="padding:12px 14px"><ul style="margin:0;padding-inline-start:18px;font-size:.9em;color:var(--ink2)">${t('scoringText').map(x => `<li style="margin:4px 0">${esc(x)}</li>`).join('')}</ul></div>

    <div class="gtitle">${esc(t('about'))}</div>
    ${isApp ? '' : `<div class="group" style="padding:12px 14px"><p style="margin:0 0 8px"><b>${esc(t('install'))}</b></p><p class="hint" style="margin:0 0 10px">${esc(t('installSteps'))}</p>
      ${window.gaam.canInstall() ? `<button class="btn pri block" data-x="install">${esc(t('installBtn'))}</button>` : ''}
      <p class="hint" style="margin:10px 0 0">${esc(t('appName'))} · ${esc(t('version', { v: num(VERSION) }))}</p></div>`}
    ${isApp ? `<div class="group" style="padding:12px 14px"><p class="hint" style="margin:0">${esc(t('appName'))} · Android · ${esc(t('version', { v: num(A.version?.() || VERSION) }))}</p></div>` : ''}
  `});
  const el = s.el;
  const upd = async ch => { await S.savePrefs(ch); };
  $$('[data-seg]', el).forEach(g => g.onclick = async e => {
    const b = e.target.closest('[data-v]'); if (!b) return;
    $$('[data-v]', g).forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    haptic(5);
    await upd({ [g.dataset.seg]: b.dataset.v });
    if (g.dataset.seg === 'lang') { s.close(); setTimeout(openSettings, 260); }
  });
  $$('[data-bool]', el).forEach(c => c.onchange = () => upd({ [c.dataset.bool]: c.checked }));
  $$('[data-pal]', el).forEach(b => b.onclick = () => { $$('[data-pal]', el).forEach(x => x.setAttribute('aria-pressed', String(x === b))); upd({ palette: b.dataset.pal }); });
  $('#stName', el).onchange = e => upd({ name: e.target.value.trim() });
  $('#stDay', el).onchange = e => upd({ dayStart: +e.target.value });
  $('#stWeek', el).onchange = e => upd({ weekStart: +e.target.value });
  const syncLine = () => { const st = Sync.state; $('#syncLine', el).textContent = syncLabel(st) + (st.pending ? ' · ' + t('syncPending', { n: num(st.pending) }) : '') + (st.email ? ' · ' + st.email : ''); };
  syncLine();
  const off = S.on('sync', syncLine);
  const ob = new MutationObserver(() => { if (!document.body.contains(el)) { off(); ob.disconnect(); } });
  ob.observe(document.body, { childList: true });
  storageInfo($('#storageLine', el));
  // Android: live status of what reminders need while the app is closed (updates when you come back from system settings)
  const remHealth = () => {
    if (!isApp || !document.body.contains(el)) { removeEventListener('gaamnative', remHealth); document.removeEventListener('visibilitychange', remHealth); return; }
    const st = notifStatus(); if (!st) return;
    $('#nStat', el).textContent = t('notifState', { s: t(st.notif ? 'notifIsOn' : 'notifIsOff') });
    $('[data-x=notif]', el).hidden = st.notif;
    $('#bStat', el).textContent = t('batteryState', { s: t(st.battery ? 'batteryFree' : 'batteryLimited') });
    $('[data-x=battery]', el).hidden = st.battery;
  };
  if (isApp) { remHealth(); addEventListener('gaamnative', remHealth); document.addEventListener('visibilitychange', remHealth); }
  $('#restoreFile', el).onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) restoreFlow(f); };
  $$('[data-x]', el).forEach(b => b.onclick = async () => {
    const x = b.dataset.x;
    if (x === 'notif' && isApp) { A.fixNotif?.(); return; }
    if (x === 'battery' && isApp) { localStorage.setItem('gaam.batteryAsked', '1'); A.fixBattery?.(); return; }
    if (x === 'sound') { openSoundPicker({ onChange: v => { $('#sndName', el).textContent = t('snd_' + v); } }); return; }
    if (x === 'testAlarm') {
      if (isApp) { A.testAlarm?.(t('testAlarm'), ''); toast(t('testAlarmSoon'), { ms: 6000 }); }
      else { toast(t('testAlarmWebSoon')); setTimeout(() => window.gaam.inAppAlert({ title: t('testAlarm'), key: 'testalarm', alarm: true }), 10000); }
      return;
    }
    if (x === 'test' && isApp) { A.testNotif?.(t('reminderNow'), t('reminderBody', { t: t('appName') })); toast(t('testSoon')); return; }
    if (x === 'notif') { const r = await askNotif(); $('#nStat', el).textContent = t('notifStatus', { s: nLabel(r) }); }
    if (x === 'test') { const ok = await notify(t('reminderNow'), t('reminderBody', { t: t('appName') }), 'test'); window.gaam.inAppAlert({ title: t('appName'), kind: 'test' }); if (!ok) toast(t('notifStatus', { s: nLabel() })); }
    if (x === 'ics') { const ics = await buildIcs(60); await shareOrDownload('gaam-reminders.ics', ics, 'text/calendar'); toast(t('icsDone'), { ms: 5000 }); }
    if (x === 'sync') openSync();
    if (x === 'backup') backup();
    if (x === 'wipe') wipe();
    if (x === 'install') window.gaam.install();
  });
}

function nLabel(r = notifPermission()) { return t({ granted: 'nGranted', denied: 'nDenied', default: 'nDefault', unsupported: 'nUnsupported' }[r] || 'nDefault'); }
export function syncLabel(st) {
  switch (st.status) {
    case 'local': return t('syncLocal');
    case 'synced': return t('syncOk');
    case 'syncing': case 'connecting': return t('syncing');
    case 'offline': return t('syncOffline');
    case 'signedout': return t('signIn');
    case 'error': return t('syncError') + ': ' + (st.error || '');
  }
  return st.status;
}

async function storageInfo(el) {
  try {
    const est = await navigator.storage?.estimate?.();
    const per = await navigator.storage?.persisted?.();
    const n = await idb.count('tasks');
    el.textContent = `${t('storage')}: ${t('storageUse', { u: fmtBytes(est?.usage || 0), p: per ? t('persisted') : t('notPersisted') })} · ${t('nTasks', { n: num(n) })}`;
  } catch { el.textContent = ''; }
}

async function backup() {
  const data = await S.exportAll();
  const name = `gaam-backup-${today()}.json`;
  await shareOrDownload(name, JSON.stringify(data), 'application/json');
  toast(t('saved'));
}

async function restoreFlow(file) {
  let b;
  try { b = JSON.parse(await file.text()); } catch { return toast(t('badBackup'), { type: 'err' }); }
  if (!S.validBackup(b)) return toast(t('badBackup'), { type: 'err' });
  const sm = S.summarize(b);
  const d = sm.exported ? new Date(sm.exported).toLocaleString(getLang() === 'fa' ? 'fa-IR' : 'en-US') : '?';
  const mode = await choose({ title: t('restoreTitle'),
    text: t('restoreSummary', { d, t: num(sm.tasks), h: num(sm.habits), r: num(sm.series), f: num(sm.focus), n: num(sm.notes || 0), a: sm.from ? fmtDate(sm.from, { day: 'numeric', month: 'short', year: 'numeric' }) : '—', b: sm.to ? fmtDate(sm.to, { day: 'numeric', month: 'short', year: 'numeric' }) : '—' }) + '\n\n' + t('replaceWarn'),
    options: [{ label: t('mergeIn'), value: 'merge', cls: 'pri' }, { label: t('replaceAll'), value: 'replace', cls: 'danger' }, { label: t('cancel'), value: null }] });
  if (!mode) return;
  if (mode === 'replace') {
    const ok = await choose({ title: t('replaceAll') + '?', text: t('replaceWarn'), options: [{ label: t('confirm'), value: true, cls: 'danger' }, { label: t('cancel'), value: false }] });
    if (!ok) return;
  }
  try {
    const n = await S.importAll(b, mode);
    toast(t('restoredOk', { n: num(n) }), { ms: 4000 });
    closeAllSheets();
  } catch (e) { toast(t('saveFailed'), { type: 'err', ms: 6000 }); }
}

async function wipe() {
  const s = sheet({ title: t('wipe'), body: `<p>${esc(t('wipeConfirm'))}</p><input class="inp" id="wipeIn" dir="ltr" autocomplete="off" aria-label="DELETE">`, foot: `<button class="btn" data-c>${esc(t('cancel'))}</button><button class="btn danger" data-ok>${esc(t('delete'))}</button>` });
  $('[data-c]', s.el).onclick = () => s.close();
  $('[data-ok]', s.el).onclick = async () => {
    if ($('#wipeIn', s.el).value.trim() !== 'DELETE') return;
    await Sync.disconnect(); await S.wipeAll(); location.reload();
  };
}

// ---------- sync sheet ----------
export function openSync() {
  const s = sheet({ title: t('sync'), full: true, body: '<div id="syncBody"></div>' });
  const box = $('#syncBody', s.el);
  const draw = () => {
    const st = Sync.state;
    const ic = st.status === 'error' ? 'alert' : 'cloud';
    let h = `<div class="notice ${st.status === 'error' ? '' : 'info'}" role="status">${icon(ic, 's')}<span><b>${esc(syncLabel(st))}</b>${st.last ? `<br><small>${esc(t('lastSync', { t: new Date(st.last).toLocaleTimeString(getLang() === 'fa' ? 'fa-IR' : 'en-US') }))}</small>` : ''}${st.pending ? `<br><small>${esc(t('syncPending', { n: num(st.pending) }))}</small>` : ''}</span></div>`;
    if (!st.configured) {
      h += `<p>${esc(t('syncIntro'))}</p>
        <details><summary style="cursor:pointer;font-weight:700">${esc(t('syncGuide'))}</summary><ol class="guide">${t('syncSteps').map(x => `<li>${esc(x)}</li>`).join('')}</ol>
        <pre class="code" id="rules">${esc(Sync.RULES)}</pre><button class="btn sm" data-x="rules">${icon('copy', 's')} ${esc(t('copyRules'))}</button></details>
        <div class="field"><label for="cfg">${esc(t('fbConfig'))}</label><textarea id="cfg" class="inp" dir="ltr" style="min-height:120px;font-size:13px" placeholder="const firebaseConfig = { apiKey: &quot;…&quot;, projectId: &quot;…&quot;, … }"></textarea></div>
        <button class="btn pri block" data-x="cfg">${esc(t('syncSetup'))}</button>`;
    } else if (!st.email) {
      h += `<div class="field"><label for="em">${esc(t('email'))}</label><input id="em" type="email" class="inp" dir="ltr" autocomplete="email"></div>
        <div class="field"><label for="pw">${esc(t('password'))}</label><input id="pw" type="password" class="inp" dir="ltr" autocomplete="current-password"></div>
        <div class="actions"><button class="btn pri" data-x="in">${esc(t('signIn'))}</button><button class="btn" data-x="up">${esc(t('signUp'))}</button></div>
        <button class="btn ghost block" style="margin-top:12px" data-x="disc">${esc(t('cancel'))} · ${esc(t('syncLocal'))}</button>`;
    } else {
      h += `<p>${esc(t('signedInAs', { e: st.email }))}</p><div class="actions"><button class="btn pri" data-x="now">${icon('cloud', 's')} ${esc(t('syncNow'))}</button><button class="btn" data-x="out">${esc(t('signOut'))}</button></div>`;
    }
    box.innerHTML = h;
    $$('[data-x]', box).forEach(b => b.onclick = () => act(b.dataset.x, b));
  };
  const act = async (x, b) => {
    try {
      if (x === 'rules') { await navigator.clipboard.writeText(Sync.RULES); toast(t('copiedOk')); }
      if (x === 'cfg') { const cfg = Sync.parseConfig($('#cfg', box).value); if (!cfg) return toast(t('badConfig'), { type: 'err' }); b.disabled = true; await Sync.configure(cfg); }
      if (x === 'in' || x === 'up') { b.disabled = true; await Sync.signIn($('#em', box).value.trim(), $('#pw', box).value, x === 'up'); }
      if (x === 'now') { await Sync.flush(); }
      if (x === 'out') { await Sync.signOut(); }
      if (x === 'disc') { await Sync.disconnect(); }
    } catch (e) { toast(String(e.message || e), { type: 'err', ms: 5000 }); b.disabled = false; }
  };
  draw();
  const off = S.on('sync', draw);
  const ob = new MutationObserver(() => { if (!document.body.contains(s.el)) { off(); ob.disconnect(); } });
  ob.observe(document.body, { childList: true });
}

// ---------- onboarding ----------
export function onboarding(done) {
  const el = document.createElement('div');
  el.className = 'onb'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true');
  document.body.appendChild(el);
  const st = { lang: S.prefs.lang, name: '', dayStart: 4 };
  let finished = false;
  const draw = () => {
    el.setAttribute('aria-label', t('welcome'));
    el.innerHTML = `<div class="inner">
      <img class="logo" src="icons/icon-192.png" alt="">
      <h1>${esc(t('welcome'))}</h1><p>${esc(t('welcomeSub'))}</p>
      <div class="langpick" role="group" aria-label="${esc(t('language'))}"><button data-l="fa" aria-pressed="${st.lang === 'fa'}">فارسی</button><button data-l="en" aria-pressed="${st.lang === 'en'}">English</button></div>
      <div class="field"><label for="obN">${esc(t('obName'))}</label><input id="obN" class="inp" dir="auto" value="${esc(st.name)}"></div>
      <div class="field"><label for="obD">${esc(t('obDay'))} <span class="rangeval" id="obDv">${num(String(st.dayStart).padStart(2, '0') + ':00')}</span></label><input type="range" class="range" id="obD" min="0" max="10" value="${st.dayStart}"><p class="hint">${esc(t('dayStartHint'))}</p></div>
      <div class="field"><span class="lbl">${esc(t('scoring'))}</span><div class="obtiers">${[1, 2, 3].map(n => `<span class="t${n}"><b>${esc(t('t' + n))}</b><small><bdi dir="ltr">${esc(t('ptsN', { n: num(S.TIER_PTS[n]) }))}</bdi></small></span>`).join('')}</div><p class="hint">${esc(t('obGoalHint'))}</p></div>
      <button class="btn pri block" id="obGo" style="margin-top:10px">${icon('moonstar', 's')} ${esc(new Date().getHours() >= 15 ? t('letsGo') : t('startNow'))}</button>
    </div>`;
    $$('[data-l]', el).forEach(b => b.onclick = async () => { st.name = $('#obN', el).value; st.lang = b.dataset.l; await window.gaam.applyPrefs({ ...S.prefs, lang: st.lang }); draw(); });
    $('#obN', el).oninput = e => { st.name = e.target.value; };
    $('#obD', el).oninput = e => { st.dayStart = +e.target.value; $('#obDv', el).textContent = num(String(st.dayStart).padStart(2, '0') + ':00'); };
    $('#obGo', el).onclick = async () => {
      finished = true;
      await S.savePrefs({ lang: st.lang, name: st.name.trim(), dayStart: st.dayStart, onboarded: true, weekStart: st.lang === 'fa' ? 6 : 1, cal: 'auto' });
      el.remove(); done?.(new Date().getHours() >= 15);
    };
  };
  draw();
  // settings arrived from another device (sync) -> this device is already set up
  const off = S.on('prefs', () => { if (!finished && S.prefs.onboarded && document.body.contains(el)) { finished = true; el.remove(); off(); done?.(false); } });
}
