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
// Deleting is quick and always undoable: the trash on each note, a swipe to the left (as with tasks), or
// "Select" (or press and hold a note) to pick several and delete them together.
function noteRow(n, sel) {
  const head = firstLine(n.text), body = rest(n.text), on = sel?.has(n.id);
  return `<li class="nrow${n.pinned ? ' pinned' : ''}${on ? ' sel' : ''}" data-row="${esc(n.id)}">
    <div class="nswbg" aria-hidden="true"><b>${esc(t('delete'))}</b>${icon('trash', 's')}</div>
    <div class="nin">
      <span class="nck" aria-hidden="true">${icon('check', 'xs')}</span>
      <button class="note" data-note="${esc(n.id)}"${sel ? ` role="checkbox" aria-checked="${!!on}"` : ''}>
        <b dir="${dirOf(head)}">${esc(head)}</b>${body ? `<span class="nb" dir="${dirOf(body)}">${esc(body)}</span>` : ''}
        <small>${n.pinned ? icon('pin', 'xs') : ''}<span class="num">${esc(when(n.at || n.u))}</span></small></button>
      ${sel ? '' : `<button class="iconbtn ndel" data-del="${esc(n.id)}" aria-label="${esc(t('noteDeleteOne', { t: head }))}">${icon('trash', 's')}</button>`}
    </div></li>`;
}

export function openNotes() {
  const s = sheet({ title: t('notes'), full: true,
    actions: `<button class="chipbtn nselbtn" data-x="select" hidden>${icon('check', 'xs')}${esc(t('noteSelect'))}</button>`,
    body: `
    <form class="ncompose" autocomplete="off">
      <label class="sr" for="nNew">${esc(t('notePh'))}</label>
      <textarea id="nNew" class="inp" dir="auto" rows="2" maxlength="20000" placeholder="${esc(t('notePh'))}"></textarea>
      <button class="btn pri sm" type="submit" disabled>${icon('plus', 's')} ${esc(t('save'))}</button>
    </form>
    <p class="hint ntip" hidden>${icon('info', 's')}<span>${esc(t('noteDelTip'))}</span></p>
    <ul class="list notes" id="nList" aria-live="polite"></ul>
    <div class="nselbar" hidden role="toolbar" aria-label="${esc(t('noteSelect'))}">
      <span class="ncount sr" aria-live="polite"></span>
      <button class="btn sm" data-s="all">${esc(t('noteSelectAll'))}</button>
      <button class="btn sm" data-s="cancel">${esc(t('cancel'))}</button>
      <button class="btn sm danger-fill" data-s="del" disabled>${icon('trash', 's')}<span></span></button>
    </div>`, onClose: () => { off(); if (inp.value.trim()) add(); } });
  const el = s.el, inp = $('#nNew', el), form = $('form', el), btn = $('button[type=submit]', form), list = $('#nList', el);
  const selBtn = $('[data-x=select]', el), bar = $('.nselbar', el), tip = $('.ntip', el);
  let all = [], sel = null; // sel: the chosen ids while selecting several, else null
  let tipped = false; try { tipped = !!localStorage.getItem('gaamNoteDel'); } catch {}
  const used = () => { tipped = true; tip.hidden = true; try { localStorage.setItem('gaamNoteDel', '1'); } catch {} };

  const draw = async () => {
    all = await S.notes();
    if (sel) for (const id of [...sel]) if (!all.some(n => n.id === id)) sel.delete(id);
    list.classList.toggle('selecting', !!sel);
    list.innerHTML = all.length ? all.map(n => noteRow(n, sel)).join('')
      : `<li class="empty">${icon('note')}<span>${esc(t('notesEmpty'))}</span></li>`;
    selBtn.hidden = !all.length || !!sel;
    tip.hidden = tipped || all.length < 1 || !!sel;
    if (sel && !all.length) endSelect();
    paintBar();
  };
  const paintBar = () => {
    bar.hidden = !sel;
    form.hidden = !!sel;
    s.setTitle(sel ? t('noteSelected', { n: num(sel.size) }) : t('notes'));
    if (!sel) return;
    const n = sel.size;
    $('.ncount', bar).textContent = t('noteSelected', { n: num(n) });
    const d = $('[data-s=del]', bar); d.disabled = !n; $('span', d).textContent = t('noteDeleteN', { n: num(n) });
    $('[data-s=all]', bar).textContent = t(n === all.length ? 'noteSelectNone' : 'noteSelectAll');
  };
  const startSelect = id => { sel = new Set(id ? [id] : []); haptic(12); used(); draw(); };
  const endSelect = () => { sel = null; draw(); };

  const add = async () => {
    const text = inp.value.trim(); if (!text) return;
    inp.value = ''; grow(inp); btn.disabled = true;
    await S.saveNote({ id: S.uid(), text, pinned: false, at: Date.now(), created: Date.now() });
    haptic(8);
  };
  // delete with Undo; rows fold away first
  const fold = rows => Promise.all(rows.map(r => new Promise(res => {
    if (!r || matchMedia('(prefers-reduced-motion: reduce)').matches) return res();
    r.style.height = r.offsetHeight + 'px'; r.offsetHeight; r.classList.add('gone'); setTimeout(res, 230);
  })));
  const remove = async (ids, { swiped = false } = {}) => {
    const keep = all.filter(n => ids.includes(n.id));
    if (!keep.length) return;
    if (!swiped) await fold(keep.map(n => list.querySelector(`[data-row="${CSS.escape(n.id)}"]`)));
    await S.save('notes', keep.map(n => ({ ...n, deleted: true })));
    haptic(14);
    toast(keep.length === 1 ? t('noteDeleted') : t('notesDeleted', { n: num(keep.length) }),
      { action: t('undo'), onAction: () => S.save('notes', keep.map(n => ({ ...n, deleted: false }))) });
  };

  inp.addEventListener('input', () => { grow(inp); btn.disabled = !inp.value.trim(); });
  inp.addEventListener('keydown', e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); add(); } });
  form.onsubmit = e => { e.preventDefault(); add(); inp.focus(); };
  selBtn.onclick = () => startSelect(null);
  bar.onclick = async e => {
    const b = e.target.closest('[data-s]'); if (!b) return;
    if (b.dataset.s === 'cancel') return endSelect();
    if (b.dataset.s === 'all') { sel = sel.size === all.length ? new Set() : new Set(all.map(n => n.id)); haptic(5); return draw(); }
    if (b.dataset.s === 'del' && sel.size) { const ids = [...sel]; sel = null; paintBar(); await remove(ids); draw(); }
  };

  let suppress = false;
  list.onclick = async e => {
    if (suppress) { e.preventDefault(); return; }
    const d = e.target.closest('[data-del]');
    if (d) { used(); return remove([d.dataset.del]); }
    const b = e.target.closest('[data-note]'); if (!b) return;
    if (sel) {
      const id = b.dataset.note;
      sel.has(id) ? sel.delete(id) : sel.add(id);
      const row = b.closest('.nrow'); row.classList.toggle('sel', sel.has(id)); b.setAttribute('aria-checked', String(sel.has(id)));
      haptic(5); paintBar(); return;
    }
    const n = all.find(x => x.id === b.dataset.note);
    if (n) openNote(n);
  };
  list.addEventListener('keydown', e => { if (e.key === 'Delete' && e.target.matches('[data-note]') && !sel) { e.preventDefault(); remove([e.target.dataset.note]); } });

  // swipe a note to the left to delete it; press and hold to start choosing several
  let g = null;
  const quiet = () => { suppress = true; setTimeout(() => { suppress = false; }, 120); };
  list.addEventListener('pointerdown', e => {
    if (e.button > 0) return;
    const nin = e.target.closest('.nrow .nin'); if (!nin) return;
    const row = nin.parentElement;
    g = { nin, row, id: e.pointerId, x: e.clientX, y: e.clientY, on: false, dx: 0, armed: false };
    if (!sel && !e.target.closest('.ndel')) g.hold = setTimeout(() => { if (g && !g.on) { const id = row.dataset.row; g = null; quiet(); startSelect(id); } }, 450);
  });
  list.addEventListener('pointermove', e => {
    if (!g || e.pointerId !== g.id) return;
    const dx = e.clientX - g.x, dy = e.clientY - g.y;
    if (!g.on) {
      if (Math.abs(dx) > 8 || Math.abs(dy) > 8) clearTimeout(g.hold);
      if (sel || (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx))) { if (Math.abs(dy) > 10 || Math.abs(dx) > 10) g = null; return; }
      if (Math.abs(dx) < 14) return;
      g.on = true; g.row.classList.add('swiping');
      try { g.nin.setPointerCapture(e.pointerId); } catch {}
    }
    const d = dx > 0 ? dx * 0.2 : dx; // only to the left
    g.dx = d;
    g.nin.style.transform = `translateX(${d}px)`;
    const armed = d < -Math.min(110, g.row.offsetWidth * 0.3);
    if (armed !== g.armed) { g.armed = armed; g.row.classList.toggle('armed', armed); if (armed) haptic(12); }
  });
  const up = async e => {
    if (!g || e.pointerId !== g.id) return;
    const st = g; g = null; clearTimeout(st.hold);
    if (!st.on) return;
    quiet();
    if (st.armed) {
      used();
      st.nin.style.transition = 'transform .2s ease-in';
      st.nin.style.transform = `translateX(${-st.row.offsetWidth}px)`;
      await sleep(170);
      await fold([st.row]);
      remove([st.row.dataset.row], { swiped: true });
    } else {
      st.nin.style.transition = 'transform .28s cubic-bezier(.2,.8,.2,1)';
      st.nin.style.transform = '';
      setTimeout(() => { st.nin.style.transition = ''; st.row.classList.remove('swiping', 'armed'); }, 290);
    }
  };
  list.addEventListener('pointerup', up);
  list.addEventListener('pointercancel', up);
  list.addEventListener('contextmenu', e => { if (e.target.closest('.nrow')) e.preventDefault(); });

  const off = S.on('change', m => { if (m.col === 'notes' || m.col === '*') draw(); });
  draw();
  return s;
}
const sleep = ms => new Promise(r => setTimeout(r, ms));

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
