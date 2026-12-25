// Touch-friendly SVG bar chart: drawn at the container's real width, tap/hover a bar to see its value.
import { esc } from './ui.js';
import { num, isRTL } from './i18n.js';

// data: [{label, short, v, g, tip}]  (g = optional faint bar behind, e.g. planned points)
// opts: {goal, avg, height, label}
// round axis top whose middle tick is round too (0 / 50 / 100, 0 / 60 / 120, 0 / 20 / 40)
const niceTop = v => {
  v = Math.max(2, v);
  const p = 10 ** Math.floor(Math.log10(v));
  const steps = p >= 10 ? [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10] : [1, 2, 4, 6, 8, 10];
  return Math.round(p * steps.find(m => m * p >= v - 1e-9));
};

export function barChart(el, data, opts = {}) {
  el.classList.add('chart');
  el.innerHTML = '<svg role="img"></svg><div class="tip" hidden></div>';
  const svg = el.querySelector('svg');
  const tip = el.querySelector('.tip');
  svg.setAttribute('aria-label', opts.label || '');
  let sel = -1;
  const draw = () => {
    const W = el.clientWidth || 320, H = opts.height || 170;
    const padT = 10, padB = 24, padS = 30;
    const top = niceTop(Math.max(1, opts.goal || 0, ...data.map(d => Math.max(d.v, d.g || 0))));
    const max = top * 1.06;
    const n = data.length;
    const iw = W - padS - 4;
    const bw = iw / n;
    const gap = Math.min(6, bw * 0.28);
    const rtl = isRTL();
    const X = i => rtl ? (W - padS) - (i + 1) * bw : padS + i * bw;
    const Y = v => padT + (H - padT - padB) * (1 - v / max);
    let h = '';
    // grid + y labels
    for (let g = 0; g <= 2; g++) {
      const v = top * g / 2, y = Y(v);
      h += `<line class="grid" x1="${rtl ? 0 : padS}" x2="${rtl ? W - padS : W}" y1="${y}" y2="${y}"/>`;
      h += `<text class="axis" x="${rtl ? W - 2 : padS - 6}" y="${y + 4}" text-anchor="end">${esc(num(Math.round(v)))}</text>`;
    }
    if (opts.avg > 0) h += `<line class="avg" x1="${rtl ? 0 : padS}" x2="${rtl ? W - padS : W}" y1="${Y(opts.avg)}" y2="${Y(opts.avg)}"/>`;
    if (opts.goal) h += `<line class="goal" x1="${rtl ? 0 : padS}" x2="${rtl ? W - padS : W}" y1="${Y(opts.goal)}" y2="${Y(opts.goal)}"/>`;
    const every = Math.ceil(n / Math.max(1, Math.floor(iw / 34)));
    data.forEach((d, i) => {
      const x = X(i) + gap / 2, w = Math.max(2, bw - gap), y = Y(d.v), bh = Math.max(d.v > 0 ? 3 : 0, H - padB - y);
      const r = Math.min(6, w / 2);
      if (d.g > 0) { const gy = Y(d.g), gh = Math.max(3, H - padB - gy); h += `<rect class="ghost${sel >= 0 && sel !== i ? ' dim' : ''}" x="${x}" y="${H - padB - gh}" width="${w}" height="${gh}" rx="${r}"/>`; }
      h += `<rect class="bar${sel >= 0 && sel !== i ? ' dim' : ''}${sel === i ? ' sel' : ''}" x="${x}" y="${H - padB - bh}" width="${w}" height="${bh}" rx="${r}"/>`;
      if (i % every === 0 || i === n - 1) h += `<text class="axis" x="${x + w / 2}" y="${H - 6}" text-anchor="middle">${esc(d.short)}</text>`;
      h += `<rect class="hit" data-i="${i}" x="${X(i)}" y="0" width="${bw}" height="${H}" tabindex="0" role="button" aria-label="${esc(d.tip)}"/>`;
    });
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.setAttribute('height', H);
    svg.innerHTML = h;
    if (sel >= 0) {
      const d = data[sel];
      tip.hidden = false; tip.textContent = d.tip;
      const cx = X(sel) + bw / 2;
      tip.style.left = Math.min(W - 60, Math.max(60, cx)) + 'px';
      tip.style.top = Math.max(0, Y(Math.max(d.v, d.g || 0)) - 4) + 'px';
    } else tip.hidden = true;
  };
  const pick = i => { sel = sel === i ? -1 : i; draw(); };
  svg.addEventListener('click', e => { const r = e.target.closest('.hit'); if (r) pick(+r.dataset.i); });
  svg.addEventListener('keydown', e => { const r = e.target.closest('.hit'); if (r && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); pick(+r.dataset.i); } });
  svg.addEventListener('pointermove', e => {
    if (e.pointerType !== 'mouse') return;
    const r = e.target.closest('.hit'); if (r && +r.dataset.i !== sel) { sel = +r.dataset.i; draw(); }
  });
  svg.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') { sel = -1; draw(); } });
  const ro = new ResizeObserver(() => draw());
  ro.observe(el);
  draw();
  return { destroy: () => ro.disconnect() };
}
