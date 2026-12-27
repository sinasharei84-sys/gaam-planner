// Reminder sounds: the same short, original tunes (sounds/rem_*.ogg) on Android, where the system
// notification channel plays them even with the app closed, and in the browser while the app is open.
import * as S from './store.js';
import { t } from './i18n.js';
import { $, $$, esc, icon, sheet } from './ui.js';
import { isApp, A, notifStatus } from './native.js';

export const SOUNDS = ['gaam', 'chime', 'drop', 'system', 'silent'];
// vibration in each tune's rhythm (same patterns as the Android channels)
const VIB = { gaam: [90, 50, 90, 50, 220], chime: [120, 120, 260], drop: [70, 60, 110], system: [250, 250, 250], silent: [120, 80, 120, 80, 260] };
// "the phone's sound" exists only in the Android app
export const soundChoices = () => SOUNDS.filter(s => isApp || s !== 'system');
export function currentSound() { const s = S.prefs.remSound; return soundChoices().includes(s) ? s : 'gaam'; }

// ---------- browser playback (Web Audio: no media range requests, works from the offline cache) ----------
let ctx = null, last = null;
const buffers = {};
const ext = (() => { try { return new Audio().canPlayType('audio/ogg; codecs="vorbis"') ? 'ogg' : 'mp3'; } catch { return 'mp3'; } })();
function decode(id) {
  buffers[id] ||= fetch(`sounds/rem_${id}.${ext}`)
    .then(r => { if (!r.ok) throw new Error('sound ' + r.status); return r.arrayBuffer(); })
    .then(b => new Promise((res, rej) => ctx.decodeAudioData(b, res, rej)))
    .catch(e => { delete buffers[id]; throw e; });
  return buffers[id];
}
function vibrate(id) { try { navigator.vibrate?.(VIB[id] || VIB.gaam); } catch {} }

/** Plays a reminder sound now: a preview in Settings, the alert in the open app, the end of a focus session. */
export async function playSound(id = currentSound(), { vibrate: buzz = false } = {}) {
  if (!SOUNDS.includes(id)) id = 'gaam';
  if (isApp) { try { A.playSound?.(id, buzz); } catch {} return; }
  if (buzz || id === 'silent') vibrate(id);
  if (id === 'silent') return;
  if (id === 'system') id = 'gaam';
  try {
    ctx ||= new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === 'suspended') await ctx.resume().catch(() => {});
    const buf = await decode(id);
    try { last?.stop(); } catch {}
    const src = ctx.createBufferSource(); src.buffer = buf; src.connect(ctx.destination); src.start(); last = src;
  } catch {}
}

/**
 * Browser only (the Android app rings alarms itself): an alarm reminder rings on and on while the app is open,
 * starting soft and getting louder over half a minute, until stop() is called.
 */
const PERIOD = { gaam: 2.0, chime: 2.6, drop: 1.25 };
export function ringAlarm(id = currentSound()) {
  let stopped = false, src = null, buzzT = 0;
  if (!SOUNDS.includes(id) || id === 'system') id = 'gaam';
  const stop = () => {
    stopped = true;
    try { src?.stop(); } catch {}
    clearInterval(buzzT);
    try { navigator.vibrate?.(0); } catch {}
  };
  if (id === 'silent' || S.prefs.haptics) {
    const buzz = () => { try { navigator.vibrate?.(VIB[id] || VIB.gaam); } catch {} };
    buzz(); buzzT = setInterval(buzz, 2000);
  }
  if (id !== 'silent') (async () => {
    try {
      ctx ||= new (window.AudioContext || window.webkitAudioContext)();
      if (ctx.state === 'suspended') await ctx.resume().catch(() => {});
      const buf = await decode(id);
      if (stopped) return;
      // the tune with a short rest after it, looped
      const n = Math.max(buf.length, Math.round((PERIOD[id] || 2) * buf.sampleRate));
      const loop = ctx.createBuffer(buf.numberOfChannels, n, buf.sampleRate);
      for (let c = 0; c < buf.numberOfChannels; c++) loop.getChannelData(c).set(buf.getChannelData(c));
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.35, ctx.currentTime);
      g.gain.linearRampToValueAtTime(1, ctx.currentTime + 30);
      src = ctx.createBufferSource(); src.buffer = loop; src.loop = true;
      src.connect(g); g.connect(ctx.destination);
      try { last?.stop(); } catch {}
      src.start(); last = src;
    } catch {}
  })();
  return { stop };
}

/** A reminder is due while the app is open. In the Android app the system notification already rings (and vibrates). */
export function alertSound() {
  if (isApp && notifStatus()?.notif) return;
  playSound(currentSound(), { vibrate: isApp || !!S.prefs.haptics || currentSound() === 'silent' });
}

// ---------- Android: can the reminder sound actually be heard? ----------
export function soundIssue(st = notifStatus(), id = currentSound()) {
  if (!isApp || !st) return null;
  if (!st.notif) return { msg: t('remNotifOff'), fix: 'notif', btn: t('remNotifFix') };
  if (id === 'silent') return null;
  if (st.ch === 'muted') return { msg: t('sndMuted'), fix: 'channel', btn: t('sndOpen') };
  if (st.ch === 'changed') return { msg: t('sndChanged'), fix: 'channel', btn: t('sndOpen') };
  if (st.ringer === 'vibrate') return { msg: t('sndVibrate') };
  if (st.ringer === 'silent') return { msg: t('sndSilentMode') };
  if (st.vol === 0) return { msg: t('sndVolOff') };
  if (st.dnd) return { msg: t('sndDnd') };
  return null;
}

/** The reminder-sound list: tap a sound to hear it; the chosen one is used for every reminder from now on. */
export function openSoundPicker({ onChange } = {}) {
  let cur = currentSound();
  const row = s => `<label class="sndopt${s === cur ? ' on' : ''}"><input type="radio" name="snd" value="${s}" ${s === cur ? 'checked' : ''}>
      <span class="tx"><b>${esc(t('snd_' + s))}</b><small>${esc(t('snd_' + s + '_d'))}</small></span>${icon(s === 'silent' ? 'vibrate' : 'volume', 's')}</label>`;
  const sh = sheet({ title: t('remSound'), body: `
    <p class="hint" style="margin:0 2px 10px">${esc(t('sndHint'))}</p>
    <div class="sndlist" role="radiogroup" aria-label="${esc(t('remSound'))}">${soundChoices().map(row).join('')}</div>
    ${isApp ? '<div class="thealth" hidden></div>' : ''}` });
  const el = sh.el, box = $('.thealth', el);
  const health = () => {
    if (!box?.isConnected) { removeEventListener('gaamnative', health); document.removeEventListener('visibilitychange', health); return; }
    const p = soundIssue();
    box.hidden = !p;
    if (p) box.innerHTML = `${icon(p.fix === 'notif' ? 'bell' : 'volume', 's')}<span>${esc(p.msg)}</span>${p.fix ? `<button type="button" class="btn sm" data-fix="${p.fix}">${esc(p.btn)}</button>` : ''}`;
  };
  if (box) {
    box.addEventListener('click', e => {
      const b = e.target.closest('[data-fix]'); if (!b) return;
      if (b.dataset.fix === 'notif') A.fixNotif?.(); else A.openSoundSettings?.();
    });
    addEventListener('gaamnative', health); document.addEventListener('visibilitychange', health);
    health();
  }
  // a click on the label is followed by one on its radio: only the radio's counts (also for keyboard and arrow keys)
  $('.sndlist', el).addEventListener('click', async e => {
    const inp = e.target.closest('input[name=snd]'); if (!inp) return;
    const v = inp.value;
    $$('.sndopt', el).forEach(o => o.classList.toggle('on', o.contains(inp)));
    const opt = inp.closest('.sndopt'); opt.classList.remove('playing'); void opt.offsetWidth; opt.classList.add('playing');
    if (v !== cur) {
      cur = v;
      if (isApp) { try { A.setSound?.(v); } catch {} }
      await S.savePrefs({ remSound: v });
      onChange?.(v);
      health();
    }
    playSound(v);
  });
  return sh;
}
