// Notes: a quiet scratchpad one tap from Today (the icon next to search).
// Each note is its own synced document { id, text, pinned, at } — at = last edit of the text,
// so pinning doesn't reorder the list. Empty notes are never kept.
import * as S from './store.js';
import { t, num, fmtDate, dirOf, getLang } from './i18n.js';
import { $, esc, icon, sheet, toast, haptic } from './ui.js';
import { today } from './dates.js';

const firstLine = s => (s || '').trim().split('\n')[0].trim();
const rest = s => (s || '').trim().split('\n').slice(1).join('\n').trim();

function when(ts) {
  const d = new Date(ts);
  const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const hm = d.toLocaleTimeString(getLang() === 'fa' ? 'fa-IR' : 'en-US', { hour: '2-digit', minute: '2-digit' });
  if (k === today()) return hm;
  return fmtDate(k, { day: 'numeric', month: 'short', ...(d.getFullYear() !== new Date().getFullYear() ? { year: 'numeric' } : {}) });
}

const grow = ta => { ta.style.height = 'auto'; ta.style.height = Math.min(ta.scrollHeight + 2, window.innerHeight * 0.6) + 'px'; };

export function noteCard(n) {
  const head = firstLine(n.text), body = rest(n.text);
  return `<li><button class="note${n.pinned ? ' pinned' : ''}" data-note="${esc(n.id)}">
    <b dir="${dirOf(head)}">${esc(head)}</b>${body ? `<span class="nb" dir="${dirOf(body)}">${esc(body)}</span>` : ''}
    <small>${n.pinned ? icon('pin', 'xs') : ''}<span class="num">${esc(when(n.at || n.u))}</span></small></button></li>`;
}

// ---------- the list ----------
export function openNotes() {
  const s = sheet({ title: t('notes'), full: true, body: `
    <form class="ncompose" autocomplete="off">
      <label class="sr" for="nNew">${esc(t('notePh'))}</label>
      <textarea id="nNew" class="inp" dir="auto" rows="2" maxlength="20000" placeholder="${esc(t('notePh'))}"></textarea>
      <button class="btn pri sm" type="submit" disabled>${icon('plus', 's')} ${esc(t('save'))}</button>
    </form>
    <ul class="list notes" id="nList" aria-live="polite"></ul>`, onClose: () => { off(); if (inp.value.trim()) add(); } });
  const inp = $('#nNew', s.el), form = $('form', s.el), btn = $('button[type=submit]', form), list = $('#nList', s.el);

  const draw = async () => {
    const all = await S.notes();
    list.innerHTML = all.length ? all.map(noteCard).join('')
      : `<li class="empty">${icon('note')}<span>${esc(t('notesEmpty'))}</span></li>`;
  };
  const add = async () => {
    const text = inp.value.trim(); if (!text) return;
    inp.value = ''; grow(inp); btn.disabled = true;
    await S.saveNote({ id: S.uid(), text, pinned: false, at: Date.now(), created: Date.now() });
    haptic(8);
  };
  inp.addEventListener('input', () => { grow(inp); btn.disabled = !inp.value.trim(); });
  inp.addEventListener('keydown', e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); add(); } });
  form.onsubmit = e => { e.preventDefault(); add(); inp.focus(); };
  list.onclick = async e => {
    const b = e.target.closest('[data-note]'); if (!b) return;
    const n = (await S.notes()).find(x => x.id === b.dataset.note);
    if (n) openNote(n);
  };
  const off = S.on('change', m => { if (m.col === 'notes' || m.col === '*') draw(); });
  draw();
  return s;
}

// ---------- one note ----------
export function openNote(n) {
  n = { ...n };
  const s = sheet({ title: t('note'), full: true,
    actions: `<button class="iconbtn" data-x="pin" aria-pressed="${!!n.pinned}" aria-label="${esc(t(n.pinned ? 'noteUnpin' : 'notePin'))}">${icon('pin')}</button>
      <button class="chipbtn ntask" data-x="task" aria-label="${esc(t('noteToTask'))}">${icon('plus', 'xs')}${esc(t('noteToTaskShort'))}</button>
      <button class="iconbtn" data-x="del" aria-label="${esc(t('delete'))}">${icon('trash')}</button>`,
    body: `<label class="sr" for="nEd">${esc(t('note'))}</label>
      <textarea id="nEd" class="inp nedit" dir="auto" maxlength="20000" placeholder="${esc(t('notePh'))}">${esc(n.text)}</textarea>
      <p class="hint nmeta" id="nMeta">${esc(t('noteEdited', { t: when(n.at || n.u) }))}</p>`,
    onClose: () => flush(true) });
  const ta = $('#nEd', s.el), meta = $('#nMeta', s.el);
  let timer = null, gone = false;
  const flush = async (closing = false) => {
    clearTimeout(timer);
    if (gone) return;
    const text = ta.value.trim();
    if (!text) { if (closing) { gone = true; await S.deleteNote(n); } return; }
    if (text === (n.text || '').trim()) return;
    n.text = text; n.at = Date.now();
    await S.saveNote(n);
    meta.textContent = t('noteEdited', { t: when(n.at) });
  };
  ta.addEventListener('input', () => { grow(ta); clearTimeout(timer); timer = setTimeout(flush, 500); });
  setTimeout(() => grow(ta), 30);

  s.el.querySelector('header').addEventListener('click', async e => {
    const b = e.target.closest('[data-x]'); if (!b) return;
    const x = b.dataset.x;
    if (x === 'pin') {
      await flush(); n.pinned = !n.pinned; await S.saveNote(n); haptic(6);
      b.setAttribute('aria-pressed', String(n.pinned)); b.setAttribute('aria-label', t(n.pinned ? 'noteUnpin' : 'notePin'));
      toast(t(n.pinned ? 'notePinned' : 'noteUnpinned'));
    }
    if (x === 'del') {
      clearTimeout(timer); gone = true;
      const keep = { ...n, text: ta.value.trim() || n.text };
      await S.deleteNote(keep); s.close(); haptic(12);
      toast(t('noteDeleted'), { action: t('undo'), onAction: () => S.saveNote({ ...keep, deleted: false }) });
    }
    if (x === 'task') {
      const text = ta.value.trim(); if (!text) return;
      clearTimeout(timer); gone = true;
      const keep = { ...n, text };
      const task = await S.createTask({ title: firstLine(text).slice(0, 300), notes: rest(text), date: today() });
      await S.deleteNote(keep); s.close(); haptic(12);
      toast(t('noteToTaskDone'), { action: t('undo'), onAction: async () => { await S.deleteTask?.(task); await S.saveNote({ ...keep, deleted: false }); } });
    }
  });
  return s;
}
