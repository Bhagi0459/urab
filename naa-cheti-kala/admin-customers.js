// Admin › Customers: everyone who has ordered, built from the orders (same phone = same customer).
(() => {
  const K = window.DMKit;
  const { $, esc, money, plural, qtyText, nice, toast, api } = K;
  let list = [], loaded = false, open = null;

  async function load() {
    list = await api('GET', '/api/nck/customers');
    loaded = true;
    const repeat = list.filter(c => c.orders > 1).length;
    $('#cTotal').textContent = list.length;
    $('#cRepeat').textContent = repeat;
    $('#cRepeatPct').textContent = list.length ? `${Math.round((repeat / list.length) * 100)}% come back` : '';
    const top = list[0];
    $('#cTop').textContent = top ? (top.name || top.phone) : '—';
    $('#cTopSub').textContent = top ? `${plural(top.orders, 'order')} · ${money(top.spent)}` : '';
    render();
  }
  function render() {
    const q = $('#cSearch').value.trim().toLowerCase(), qd = q.replace(/\D/g, '');
    const rows = list.filter(c => !q || (c.name || '').toLowerCase().includes(q) || (qd && (c.phone || '').replace(/\D/g, '').includes(qd)) || (c.address || '').toLowerCase().includes(q));
    $('#cList').innerHTML = rows.map(c => `
      <div class="crow${open === c.key ? ' open' : ''}" data-key="${esc(c.key)}">
        <button class="c-main" type="button" aria-expanded="${open === c.key}">
          <span class="c-av">${esc((c.name || '?').trim().charAt(0).toUpperCase())}</span>
          <span class="c-id"><b>${esc(c.name || 'No name')}</b><small>${esc(c.phone || 'No phone')}${c.orders > 1 ? ' · <em>Repeat</em>' : ''}</small></span>
          <span class="c-num"><b>${money(c.spent)}</b><small>${plural(c.orders, 'order')} · last ${esc(nice(c.last_order))}</small></span>
        </button>
        <div class="c-more" ${open === c.key ? '' : 'hidden'}>
          <div class="c-acts">
            <button class="btn gold" data-act="new" type="button">+ New order</button>
            <button class="btn danger" data-act="forget" type="button">Remove customer</button>
          </div>
          ${c.address ? `<p class="c-addr">📍 ${esc(c.address)}</p>` : ''}
          <div class="c-hist" id="hist-${esc(c.key)}"><div class="none">Loading orders…</div></div>
        </div>
      </div>`).join('') || `<div class="none">${q ? 'No customer matches your search.' : 'Customers appear here after you log orders with a name or phone.'}</div>`;
    if (open && rows.some(c => c.key === open)) loadHistory(open);
  }
  async function loadHistory(key) {
    const box = document.getElementById('hist-' + key); if (!box) return;
    try {
      const orders = await api('GET', `/api/nck/customers/orders?key=${encodeURIComponent(key)}`);
      box.innerHTML = orders.map(o => `
        <div class="c-order ${o.status.toLowerCase()}"><span>${esc(nice(o.date))}</span>
          <span class="c-items">${esc(o.lines.map(l => `${l.item} ${qtyText(l.qty, l.unit)}`).join(' + '))}</span>
          <span class="pill ${esc(o.status)}">${esc(o.status)}</span><b>${money(o.amount)}</b></div>`).join('') || '<div class="none">No orders</div>';
    } catch (e) { box.innerHTML = `<div class="none">${esc(e.message)}</div>`; }
  }
  $('#cList').addEventListener('click', async e => {
    const row = e.target.closest('.crow'); if (!row) return;
    const c = list.find(x => x.key === row.dataset.key);
    if (e.target.closest('[data-act=new]')) { window.DMOrders?.openNew({ name: c.name, phone: c.phone, address: c.address }); return; }
    if (e.target.closest('[data-act=forget]')) {
      // orders stay (sales totals stay right); only the name, phone and address are cleared
      const ok = await K.ask(`Remove ${c.name || c.phone} from customers? Their ${plural(c.orders, 'order')} will stay in your sales, but the name, phone and address on them will be cleared. This cannot be undone.`, { ok: 'Remove' });
      if (!ok) return;
      try { await api('POST', '/api/nck/customers/forget', { key: c.key }); toast('Customer removed'); open = null; await load(); window.DMOrders?.refresh(); }
      catch (err) { toast(err.message); }
      return;
    }
    if (e.target.closest('.c-main')) { open = open === c.key ? null : c.key; render(); }
  });
  $('#cSearch').addEventListener('input', render);
  $('#cCsv').addEventListener('click', () => K.csvDownload('naa-cheti-kala-customers.csv', ['name', 'phone', 'address', 'orders', 'spent', 'first_order', 'last_order'], list));

  // load when the tab is first opened, and refresh after orders change
  document.addEventListener('click', e => { if (e.target.closest('[data-tab=customers]') && !loaded) load().catch(err => toast(err.message)); });
  document.addEventListener('orders:changed', () => { if (loaded) load().catch(() => {}); });
})();
