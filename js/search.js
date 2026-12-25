// Search across all tasks of all years and all notes (one IndexedDB read, normalised Persian/Arabic letters).
import * as S from './store.js';
import { t, num, fmtDate, dirOf } from './i18n.js';
import { $, esc, icon, sheet } from './ui.js';
import { view as todayView } from './today.js';
import { noteCard, openNote } from './notes.js';

export function openSearch() {
  const s = sheet({ title: t('search'), full: true, body: `
    <div class="row" style="position:sticky;top:0;background:var(--surface);padding:4px 0 10px;z-index:2">
      <label class="sr" for="sq">${esc(t('search'))}</label>
      <input id="sq" class="inp grow" type="search" dir="auto" placeholder="${esc(t('searchPh'))}" autofocus autocomplete="off" enterkeyhint="search">
    </div><ul class="list searchres" id="sr" aria-live="polite"></ul>` });
  const inp = $('#sq', s.el), out = $('#sr', s.el);
  let timer = null, token = 0;
  const run = async () => {
    const q = inp.value.trim(), my = ++token;
    if (!q) { out.innerHTML = ''; return; }
    const [res, nres] = await Promise.all([S.searchTasks(q), S.searchNotes(q)]);
    if (my !== token) return;
    const both = res.length && nres.length;
    const notesHtml = nres.length ? (both ? `<li class="grp">${esc(t('notes'))}</li>` : '') + nres.map(noteCard).join('') : '';
    out.innerHTML = notesHtml + (both ? `<li class="grp">${esc(t('tasks'))}</li>` : '') + (res.length || nres.length ? res.map(x => `<li><button class="arow${x.done ? ' done' : ''}${x.prio ? ' p' + x.prio : ''}" data-k="${esc(x.date)}">
      <i class="dotp" aria-hidden="true"></i><span class="tt" dir="${dirOf(x.title)}">${esc(x.title)}</span><small>${esc(fmtDate(x.date, { day: 'numeric', month: 'short', year: 'numeric' }))}</small></button></li>`).join('')
      : `<li class="empty">${icon('search')}${esc(t('noResults'))}</li>`);
  };
  inp.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(run, 140); });
  out.onclick = async e => {
    const nb = e.target.closest('[data-note]');
    if (nb) { const n = (await S.notes()).find(x => x.id === nb.dataset.note); if (n) openNote(n); return; }
    const b = e.target.closest('[data-k]'); if (!b) return;
    todayView.day = b.dataset.k; s.close(); window.gaam.go('today', { force: true });
  };
}
