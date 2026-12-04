// Shared helpers for the admin tabs (orders, customers, expenses): formatting, API calls and small charts.
window.DMKit = (() => {
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const inr0 = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });
  const inr2 = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 2, maximumFractionDigits: 2 });
  // whole rupees "₹3,500"; with paise "₹3,499.50"
  const money = n => { const v = Math.round((n || 0) * 100) / 100; return Number.isInteger(v) ? inr0.format(v) : inr2.format(v); };
  const short = n => {
    const a = Math.abs(n), s = n < 0 ? '−₹' : '₹';
    return a >= 100000 ? s + (a / 100000).toFixed(1).replace(/\.0$/, '') + 'L'
      : a >= 1000 ? s + (a / 1000).toFixed(1).replace(/\.0$/, '') + 'k' : s + Math.round(a);
  };
  const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
  const qtyText = (q, unit) => `${+Number(q).toFixed(2)} ${unit || 'pcs'}`;
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  // the admin's own calendar day (India time on their phone), not the server's UTC day
  const localDay = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const addDays = (ymd, n) => { const [y, m, d] = ymd.split('-').map(Number); return localDay(new Date(y, m - 1, d + n)); };
  const nice = ymd => { if (!ymd) return ''; const [y, m, d] = ymd.split('-').map(Number); return `${d} ${MONTHS[m - 1]}`; };
  const niceDay = ymd => { const [y, m, d] = ymd.split('-').map(Number); return `${DAYS[new Date(y, m - 1, d).getDay()]}, ${d} ${MONTHS[m - 1]}`; };
  const niceMonth = ym => { const [y, m] = ym.split('-').map(Number); return `${MONTHS[m - 1]} ${y}`; };
  const niceTime = t => { if (!t) return ''; const [h, m] = t.split(':').map(Number); return `${(h % 12) || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`; };
  const toast = t => { const el = $('#toast'); el.textContent = t; el.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove('show'), 2600); };

  async function api(method, url, body) {
    const r = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    const j = await r.json().catch(() => ({}));
    if (r.status === 401) { location.reload(); throw new Error('Please log in again'); }
    if (!r.ok) throw new Error(j.error || 'Something went wrong');
    return j;
  }

  // ---------- charts: one hue, hover tooltip, recessive grid; handles negative values (losses) ----------
  const tip = () => $('#tip');
  const showTip = (html, x, y) => { const t = tip(); t.innerHTML = html; t.hidden = false; t.style.left = x + 'px'; t.style.top = y + 'px'; };
  const hideTip = () => { tip().hidden = true; };
  function niceStep(v) {
    if (v <= 0) return 1000;
    const p = Math.pow(10, Math.floor(Math.log10(v))), n = v / p;
    return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p;
  }
  // data: [{ label, value, tip, sub, now }]
  // opts: emptyText, top(d, roomPx) → small label drawn above each bar (e.g. order count)
  function barChart(el, data, { emptyText = '', top = null } = {}) {
    if (!data.some(d => d.value)) { el.innerHTML = `<div class="empty-chart">${esc(emptyText)}</div>`; el.setAttribute('aria-label', emptyText); return; }
    const W = el.clientWidth || 320, H = el.clientHeight || 220;     // draw at real pixel size, so text never stretches
    const vals = data.map(d => d.value), maxV = Math.max(0, ...vals), minV = Math.min(0, ...vals);
    // round tick steps (₹500, ₹1k, ₹2.5k…) with 3–4 gridlines
    const tickStep = niceStep(Math.max(maxV, -minV, 1) / 3);
    const hi = Math.max(tickStep, Math.ceil(maxV / tickStep) * tickStep), lo = minV < 0 ? -Math.ceil(-minV / tickStep) * tickStep : 0;
    const ticks = []; for (let t = lo; t <= hi + 1e-9; t += tickStep) ticks.push(Math.round(t * 100) / 100);
    const labelW = Math.max(...ticks.map(t => short(t).length)) * 6.5 + 10;
    const m = { t: top ? 20 : 10, r: 6, b: 26, l: Math.max(36, labelW) };
    const iw = W - m.l - m.r, ih = H - m.t - m.b;
    const y = v => m.t + ((hi - v) / (hi - lo)) * ih;
    const step = iw / data.length;
    const bw = Math.max(3, Math.min(34, step * 0.64));                  // slim bars with breathing room
    const every = Math.max(1, Math.ceil(46 / step));                     // x labels at least ~46px apart
    let s = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" aria-hidden="true">`;
    s += `<g class="grid">${ticks.map(t => `<line x1="${m.l}" x2="${W - m.r}" y1="${y(t)}" y2="${y(t)}" class="${t === 0 ? 'base' : ''}"/>`).join('')}</g>`;
    s += `<g class="axis">${ticks.map(t => `<text x="${m.l - 8}" y="${y(t) + 4}" text-anchor="end">${short(t)}</text>`).join('')}</g>`;
    data.forEach((d, i) => {
      const cx = m.l + i * step + step / 2, x = cx - bw / 2;
      const tp = y(Math.max(d.value, 0)), bt = y(Math.min(d.value, 0)), h = bt - tp, r = Math.min(4, bw / 2, h);
      // 4px rounded on the end away from zero, square on the zero line
      const path = h <= 0.5 ? '' : d.value >= 0
        ? `M${x},${bt} V${tp + r} Q${x},${tp} ${x + r},${tp} H${x + bw - r} Q${x + bw},${tp} ${x + bw},${tp + r} V${bt} Z`
        : `M${x},${tp} V${bt - r} Q${x},${bt} ${x + r},${bt} H${x + bw - r} Q${x + bw},${bt} ${x + bw},${bt - r} V${tp} Z`;
      s += `<rect class="hit" data-i="${i}" x="${m.l + i * step}" y="${m.t - (top ? 16 : 0)}" width="${step}" height="${ih + (top ? 16 : 0)}"/>`;
      if (path) s += `<path class="bar${d.now ? ' now' : ''}${d.value < 0 ? ' neg' : ''}" data-i="${i}" d="${path}"/>`;
      const tl = top && top(d, step);
      if (tl) s += `<text class="top-label${d.now ? ' now' : ''}" x="${cx}" y="${(d.value >= 0 ? tp : y(0)) - 6}" text-anchor="middle">${esc(tl)}</text>`;
      const lastIdx = data.length - 1;
      if ((lastIdx - i) % every === 0) s += `<text class="x-label${d.now ? ' now' : ''}" x="${cx}" y="${H - 8}" text-anchor="middle">${esc(d.label)}</text>`;
    });
    el.innerHTML = s + '</svg>';
    el.setAttribute('aria-label', data.map(d => `${d.tip}: ${money(d.value)}${d.sub ? ', ' + d.sub : ''}`).join('; '));
    const svg = el.querySelector('svg'), bars = $$('.bar', svg);
    const mark = i => bars.forEach(b => b.classList.toggle('hover', +b.dataset.i === i));
    svg.addEventListener('pointermove', e => {
      const hit = e.target.closest('[data-i]'); if (!hit) return;
      const i = +hit.dataset.i, d = data[i], box = el.getBoundingClientRect();
      mark(i);
      showTip(`<b>${esc(d.tip)}</b><br>${money(d.value)}${d.sub ? ' · ' + esc(d.sub) : ''}`, box.left + m.l + i * step + step / 2, box.top + y(Math.max(d.value, 0)) - (top ? 14 : 0));
    });
    svg.addEventListener('pointerleave', () => { mark(-1); hideTip(); });
  }
  // rows: [{ name, value, label }]
  function hbars(el, rows, emptyText) {
    if (!rows.length) { el.innerHTML = `<div class="empty-chart" style="height:120px">${esc(emptyText)}</div>`; return; }
    const max = Math.max(...rows.map(r => r.value)) || 1;
    el.innerHTML = rows.map(r => `<div class="hb"><span class="nm" title="${esc(r.name)}">${esc(r.name)}</span><span class="vl">${esc(r.label)}</span>
      <div class="track"><div class="fill" style="width:${Math.max(3, (r.value / max) * 100)}%"></div></div></div>`).join('');
  }
  const csvDownload = (name, cols, rows) => {
    const cell = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const csv = [cols.join(','), ...rows.map(o => cols.map(c => cell(o[c])).join(','))].join('\r\n');
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv' })), download: name });
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  // Month (default) or custom From–To range for a list. ids: <p>Mode, <p>Month, <p>From, <p>To, <p>Range
  function period(p, onChange) {
    const seg = $(`#${p}Mode`), monthIn = $(`#${p}Month`), fromIn = $(`#${p}From`), toIn = $(`#${p}To`), rangeBox = $(`#${p}Range`);
    let mode = 'month';
    const setMode = m => {
      mode = m;
      $$('button', seg).forEach(b => b.classList.toggle('on', b.dataset.mode === m));
      monthIn.closest('label').hidden = m !== 'month';
      rangeBox.hidden = m !== 'range';
      if (m === 'range' && (!fromIn.value || !toIn.value)) {          // start with the shown month up to today
        const today = localDay(), start = (monthIn.value || today.slice(0, 7)) + '-01';
        fromIn.value = start;
        toIn.value = start.slice(0, 7) === today.slice(0, 7) ? today : addDays(addDays(start, 31).slice(0, 7) + '-01', -1);
      }
      onChange();
    };
    seg.addEventListener('click', e => { const b = e.target.closest('button[data-mode]'); if (b && b.dataset.mode !== mode) setMode(b.dataset.mode); });
    monthIn.addEventListener('change', onChange);
    [fromIn, toIn].forEach(i => i.addEventListener('change', () => { if (fromIn.value && toIn.value) onChange(); }));
    const isRange = () => mode === 'range' && fromIn.value && toIn.value;
    const ordered = () => fromIn.value <= toIn.value ? [fromIn.value, toIn.value] : [toIn.value, fromIn.value];
    return {
      init(month) { monthIn.value = month; },
      get mode() { return mode; },
      query: () => isRange() ? `from=${ordered()[0]}&to=${ordered()[1]}` : `month=${monthIn.value}`,
      label: () => {
        if (!isRange()) return niceMonth(monthIn.value);
        const [a, b] = ordered();
        return a === b ? niceDay(a) : `${nice(a)}${a.slice(0, 4) !== b.slice(0, 4) ? ' ' + a.slice(0, 4) : ''} – ${nice(b)} ${b.slice(0, 4)}`;
      },
      file: () => isRange() ? `${ordered()[0]}_to_${ordered()[1]}` : monthIn.value,
      // after saving something dated outside the shown month, jump the month view to it
      follow(ymd) { if (mode === 'month' && ymd.slice(0, 7) !== monthIn.value) { monthIn.value = ymd.slice(0, 7); } }
    };
  }

  // In-page confirm box. The browser's own confirm() is blocked in some in-app/mobile browsers,
  // which made Delete look like it did nothing. Resolves true/false.
  function ask(message, { ok = 'Delete', danger = true } = {}) {
    let dlg = document.getElementById('askDlg');
    if (!dlg) {
      dlg = document.createElement('dialog');
      dlg.id = 'askDlg'; dlg.className = 'ask';
      dlg.innerHTML = `<form method="dialog"><p class="ask-msg"></p><div class="foot">
        <button value="no" class="btn ghost" type="submit">Cancel</button><button value="yes" class="btn ask-ok" type="submit"></button></div></form>`;
      document.body.append(dlg);
    }
    dlg.querySelector('.ask-msg').textContent = message;
    const okBtn = dlg.querySelector('.ask-ok');
    okBtn.textContent = ok; okBtn.classList.toggle('danger-solid', danger);
    return new Promise(resolve => {
      dlg.addEventListener('close', () => resolve(dlg.returnValue === 'yes'), { once: true });
      dlg.returnValue = 'no';
      dlg.showModal(); okBtn.focus();
    });
  }
  const telLink = p => { const d = String(p || '').replace(/[^\d+]/g, ''); return d ? `tel:${d}` : ''; };
  const waLink = p => { let d = String(p || '').replace(/\D/g, ''); if (d.length === 10) d = '91' + d; return d.length >= 11 ? `https://wa.me/${d}` : ''; };

  return { period, ask, $, $$, esc, money, short, plural, qtyText, MONTHS, localDay, addDays, nice, niceDay, niceMonth, niceTime, toast, api, barChart, hbars, csvDownload, telLink, waLink, hideTip };
})();
