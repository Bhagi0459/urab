// Admin › Orders: upcoming deliveries, daily order log (several items per order), totals and trend charts.
(() => {
  const K = window.DMKit;
  const { $, $$, esc, money, plural, qtyText, MONTHS, localDay, addDays, nice, niceDay, niceMonth, niceTime, toast, api } = K;
  let products = [], orders = [], customers = [], filter = '', started = false;
  const per = K.period('o', () => loadOrders().catch(e => toast(e.message)));

  // ---------- upcoming deliveries ----------
  async function loadUpcoming() {
    const today = localDay(), list = await api('GET', `/api/nck/orders/upcoming?today=${today}`);
    const tomorrow = addDays(today, 1);
    const groups = [
      { key: 'late', title: '⚠ Overdue', rows: list.filter(o => o.deliveryDate && o.deliveryDate < today) },
      { key: 'today', title: `Today · ${niceDay(today)}`, rows: list.filter(o => o.deliveryDate === today) },
      { key: 'tom', title: `Tomorrow · ${niceDay(tomorrow)}`, rows: list.filter(o => o.deliveryDate === tomorrow) },
      { key: 'week', title: 'Next 7 days', rows: list.filter(o => o.deliveryDate > tomorrow) },
      { key: 'nodate', title: 'No delivery date yet', rows: list.filter(o => !o.deliveryDate) }
    ].filter(g => g.rows.length);
    $('#upCount').textContent = list.length ? plural(list.length, 'order') + ' to deliver' : '';
    $('#upList').innerHTML = groups.map(g => `
      <div class="up-group ${g.key}"><h4>${esc(g.title)} <span>${g.rows.length}</span></h4>
        ${g.rows.map(o => `
          <div class="up-row" data-id="${esc(o.id)}">
            <div class="up-when">${o.deliveryTime ? esc(niceTime(o.deliveryTime)) : (g.key === 'week' || g.key === 'late' ? esc(nice(o.deliveryDate)) : '—')}${o.deliveryTime && (g.key === 'week' || g.key === 'late') ? `<small>${esc(nice(o.deliveryDate))}</small>` : ''}</div>
            <div class="up-what"><b>${esc(o.customer || 'Customer')}</b>${o.phone ? ` · <a href="${esc(K.telLink(o.phone))}">${esc(o.phone)}</a>` : ''}
              <span>${esc(o.lines.map(l => `${l.item} ${qtyText(l.qty, l.unit)}`).join(' + '))}</span>
              <span class="up-addr">${o.address ? '📍 ' + esc(o.address) : '🏠 Pickup'}</span></div>
            <div class="up-amt">${money(o.amount)}</div>
            <div class="up-acts"><button class="btn gold" data-act="done">✓ Delivered</button><button class="btn ghost" data-act="edit">Edit</button></div>
          </div>`).join('')}
      </div>`).join('') || '<div class="none">Nothing waiting to be delivered 🎉</div>';
    $('#upList').dataset.orders = '';
    upcoming = list;
  }
  let upcoming = [];
  $('#upList').addEventListener('click', e => onRowAction(e, upcoming));

  // ---------- stats ----------
  async function loadStats() {
    const today = localDay();
    const s = await api('GET', `/api/nck/orders/stats?today=${today}`);
    const k = s.kpi;
    $('#todayLabel').textContent = '· ' + nice(today);
    $('#kToday').textContent = money(k.today_rev);
    $('#kTodayN').textContent = plural(k.today_orders, 'order');
    $('#kMonth').textContent = money(k.month_rev);
    $('#kMonthN').textContent = plural(k.month_orders, 'order');
    $('#kAvg').textContent = k.month_orders ? money(k.month_rev / k.month_orders) : '—';
    $('#kLast').textContent = `Last month ${money(k.last_month_rev)}`;
    $('#kPending').textContent = s.pending;
    const d = $('#kDelta');
    if (k.prev_period_rev > 0) {
      const pct = Math.round(((k.month_rev - k.prev_period_rev) / k.prev_period_rev) * 100);
      d.className = 'delta ' + (pct > 0 ? 'up' : pct < 0 ? 'down' : 'flat');
      d.textContent = `${pct > 0 ? '▲' : pct < 0 ? '▼' : '='} ${Math.abs(pct)}%`;
      d.title = `Compared with the same days last month (${money(k.prev_period_rev)})`;
    } else { d.className = 'delta'; d.textContent = ''; d.title = ''; }
    K.barChart($('#chDaily'), s.daily.map((r, i, a) => ({ label: i === a.length - 1 ? 'Today' : nice(r.day), value: r.revenue, sub: plural(r.orders, 'order'), tip: niceDay(r.day), now: i === a.length - 1 })),
      { emptyText: 'No sales in the last 30 days yet. Log your first order!' });
    // order count above every month's bar ("8 orders", or just "8" when bars are narrow)
    K.barChart($('#chMonthly'), s.monthly.map((r, i, a) => ({ label: MONTHS[+r.month.slice(5) - 1], value: r.revenue, orders: r.orders, sub: plural(r.orders, 'order'), tip: niceMonth(r.month), now: i === a.length - 1 })),
      { emptyText: 'Monthly totals will appear here.', top: (d, room) => d.orders ? (room >= 58 ? plural(d.orders, 'order') : String(d.orders)) : '' });
    K.hbars($('#chTop'), s.top.map(t => ({ name: t.item, value: t.revenue, label: `${money(t.revenue)} · ${qtyText(t.qty, t.unit)}` })), 'No orders this month yet.');
    K.hbars($('#chChannel'), s.channels.map(c => ({ name: c.channel, value: c.orders, label: `${plural(c.orders, 'order')} · ${money(c.revenue)}` })), 'No orders this month yet.');
  }

  // ---------- month list ----------
  // only the newest request may draw the list (changing From and To quickly fires two loads)
  let listSeq = 0;
  async function loadOrders() {
    const seq = ++listSeq, data = await api('GET', `/api/nck/orders?${per.query()}`);
    if (seq !== listSeq) return;
    orders = data; renderOrders();
  }
  const lineText = o => o.lines.map(l => `${l.item} · ${qtyText(l.qty, l.unit)}`).join(' + ');
  function renderOrders() {
    const list = orders.filter(o => !filter || o.status === filter);
    $('#oList').innerHTML = list.map(o => `
      <div class="orow ${o.status.toLowerCase()}" data-id="${esc(o.id)}">
        <div class="od">${nice(o.date)}</div>
        <div class="oi"><b title="${esc(lineText(o))}">${esc(lineText(o))}</b>
          <span>${esc(o.customer || 'Customer')}${o.phone ? ' · ' + esc(o.phone) : ''} · ${esc(o.channel)}<span class="pill ${esc(o.status)}">${esc(o.status)}</span></span>
          <span class="oaddr">${o.deliveryDate ? `🚚 ${esc(nice(o.deliveryDate))}${o.deliveryTime ? ' ' + esc(niceTime(o.deliveryTime)) : ''} · ` : ''}${o.address ? '📍 ' + esc(o.address) : '🏠 Pickup'}</span></div>
        <div class="oa">${money(o.amount)}</div>
        <div class="ob">
          ${o.status === 'Pending' ? '<button class="btn gold" data-act="done" title="Mark delivered">✓ Delivered</button>' : ''}
          <button class="btn ghost" data-act="edit">Edit</button>
          <button class="btn danger" data-act="del">Delete</button>
        </div>
      </div>`).join('') || `<div class="none">${filter ? `No ${filter.toLowerCase()} orders` : 'No orders'} in ${per.label()}.</div>`;
    const counted = list.filter(o => o.status !== 'Cancelled');
    $('#oTotal').innerHTML = counted.length ? `${plural(counted.length, 'order')} · <b>${money(counted.reduce((s, o) => s + o.amount, 0))}</b>${filter === 'Cancelled' ? '' : ' (cancelled not counted)'}` : '';
  }
  async function refresh() {
    try { await Promise.all([loadUpcoming(), loadStats(), loadOrders(), loadCustomers()]); }
    catch (e) { toast(e.message); }
    document.dispatchEvent(new CustomEvent('orders:changed'));
  }

  async function onRowAction(e, source) {
    const b = e.target.closest('button[data-act]'); if (!b) return;
    const o = source.find(x => x.id === b.closest('[data-id]').dataset.id); if (!o) return;
    try {
      if (b.dataset.act === 'edit') return openOrder(o);
      if (b.dataset.act === 'done') { await api('PUT', `/api/nck/orders/${o.id}/status`, { status: 'Delivered' }); toast('Marked delivered ✓'); }
      if (b.dataset.act === 'del') {
        if (!(await K.ask(`Delete this order (${o.customer || 'customer'}, ${money(o.amount)})? This cannot be undone.`))) return;
        await api('DELETE', `/api/nck/orders/${o.id}`); toast('Order deleted');
      }
      refresh();
    } catch (err) { toast(err.message); }
  }
  $('#oList').addEventListener('click', e => onRowAction(e, orders));
  $('#oFilter').addEventListener('click', e => {
    const c = e.target.closest('.chip'); if (!c) return;
    filter = c.dataset.s; $$('#oFilter .chip').forEach(x => x.classList.toggle('on', x === c)); renderOrders();
  });
  $('#kPendingBtn').addEventListener('click', () => $('#upcoming').scrollIntoView({ behavior: 'smooth', block: 'start' }));
  $('#oCsv').addEventListener('click', () => K.csvDownload(`naa-cheti-kala-orders-${per.file()}.csv`,
    ['date', 'deliveryDate', 'deliveryTime', 'customer', 'phone', 'address', 'items', 'amount', 'channel', 'status', 'notes'], orders));

  // ---------- customers for auto-fill ----------
  async function loadCustomers() {
    customers = await api('GET', '/api/nck/customers');
    $('#custList').innerHTML = customers.filter(c => c.name).map(c => `<option value="${esc(c.name)}">${esc(c.phone || '')}</option>`).join('');
  }
  const digits = s => String(s || '').replace(/\D/g, '').slice(-10);
  function fillFromCustomer(by) {
    const f = form;
    const c = by === 'phone'
      ? digits(f.phone.value).length === 10 && customers.find(c => digits(c.phone) === digits(f.phone.value))
      : customers.find(c => (c.name || '').toLowerCase() === f.customer.value.trim().toLowerCase());
    if (!c) return;
    if (!f.customer.value.trim()) f.customer.value = c.name || '';
    if (!f.phone.value.trim()) f.phone.value = c.phone || '';
    if (!f.address.value.trim() && c.address) f.address.value = c.address;
    $('#custHint').textContent = `Returning customer · ${plural(c.orders, 'order')} · ${money(c.spent)}`;
  }

  // ---------- add / edit dialog with several item lines ----------
  const dlg = $('#odlg'), form = $('#oform'), linesEl = $('#oLines');
  const CUSTOM = '__custom__';
  let editing = null;
  const findProduct = name => products.find(p => p.name.toLowerCase() === String(name || '').trim().toLowerCase());
  const pickerHTML = () => {
    const groups = {};
    products.forEach(p => (groups[(p.category || 'Other').split(',')[0].trim()] ||= []).push(p));
    return '<option value="" disabled selected>Select an item…</option>' +
      Object.entries(groups).map(([cat, list]) => `<optgroup label="${esc(cat)}">${list.map(p =>
        `<option value="${esc(p.name)}">${esc(p.name)}${p.priceValue ? ' — ' + esc(p.price) : ''}</option>`).join('')}</optgroup>`).join('') +
      `<option value="${CUSTOM}">✎ Other / Custom order…</option>`;
  };
  function addLine(l) {
    const row = document.createElement('div');
    row.className = 'oline';
    row.innerHTML = `
      <div class="ol-item"><select class="ol-pick" aria-label="Item">${pickerHTML()}</select>
        <input class="ol-custom" maxlength="200" placeholder="Describe the custom item, e.g. couple portrait hoop" hidden /></div>
      <div class="ol-qty"><input class="ol-q" type="number" min="1" step="1" value="1" inputmode="numeric" aria-label="Quantity" />
        <select class="ol-u" aria-label="Unit"><option value="pcs">pcs</option><option value="set">set</option><option value="pair">pair</option><option value="box">box</option><option value="dozen">dozen</option><option value="pack">pack</option></select></div>
      <div class="ol-amt"><span>₹</span><input class="ol-a" type="number" min="0" step="0.01" inputmode="decimal" placeholder="Amount" aria-label="Amount" /></div>
      <button type="button" class="ol-del" aria-label="Remove item">✕</button>
      <small class="ol-hint"></small>`;
    linesEl.append(row);
    const pick = $('.ol-pick', row), custom = $('.ol-custom', row), q = $('.ol-q', row), u = $('.ol-u', row), a = $('.ol-a', row);
    // amount = menu price × quantity, while the amount is empty or still filled by us
    const autoAmount = () => {
      const p = findProduct(pick.value), n = Number(q.value) || 0, hint = $('.ol-hint', row);
      if (!p || !p.priceValue) { hint.textContent = ''; return total(); }
      const same = p.priceUnit === u.value;
      hint.textContent = same ? `${money(p.priceValue)} per ${p.priceUnit} × ${+n.toFixed(2)}` : `Shop price is per ${p.priceUnit}`;
      if (same && (!a.value || a.dataset.auto)) { a.value = Math.round(p.priceValue * n * 100) / 100; a.dataset.auto = '1'; }
      total();
    };
    pick.addEventListener('change', () => {
      const isCustom = pick.value === CUSTOM;
      custom.hidden = !isCustom; custom.required = isCustom; if (isCustom) custom.focus();
      const p = findProduct(pick.value);
      if (p) u.value = p.priceUnit;
      autoAmount();
    });
    q.addEventListener('input', autoAmount);
    u.addEventListener('change', autoAmount);
    a.addEventListener('input', () => { a.dataset.auto = ''; total(); });
    $('.ol-del', row).addEventListener('click', () => { if ($$('.oline', linesEl).length > 1) { row.remove(); total(); } else toast('An order needs at least one item'); });
    // fill for edit
    if (l) {
      if (findProduct(l.item)) pick.value = findProduct(l.item).name;
      else { pick.value = CUSTOM; custom.hidden = false; custom.required = true; custom.value = l.item; }
      u.value = l.unit || 'pcs'; q.value = +Number(l.qty).toFixed(2); a.value = l.amount;
    }
    return row;
  }
  function total() {
    const t = $$('.ol-a', linesEl).reduce((s, i) => s + (Number(i.value) || 0), 0);
    $('#oTotalAmt').textContent = money(t);
  }
  function readLines() {
    return $$('.oline', linesEl).map(row => {
      const pick = $('.ol-pick', row);
      return { item: pick.value === CUSTOM ? $('.ol-custom', row).value.trim() : pick.value, qty: $('.ol-q', row).value, unit: $('.ol-u', row).value, amount: $('.ol-a', row).value };
    });
  }

  function openOrder(o, prefill = {}) {
    editing = o || null;
    form.reset(); linesEl.innerHTML = ''; $('#custHint').textContent = '';
    $('#odTitle').textContent = o ? 'Edit order' : 'Log order';
    $('#oDelete').hidden = !o;
    const src = o || prefill;
    form.date.value = o?.date || localDay();
    form.deliveryDate.value = o ? (o.deliveryDate || '') : localDay();
    form.deliveryTime.value = o?.deliveryTime || '';
    form.customer.value = src.customer || src.name || '';
    form.phone.value = src.phone || '';
    form.address.value = src.address || '';
    form.channel.value = o?.channel || 'WhatsApp';
    form.status.value = o?.status || 'Pending';
    form.notes.value = o?.notes || '';
    (o?.lines?.length ? o.lines : [null]).forEach(l => addLine(l));
    total();
    dlg.showModal();
    if (!o) (src.customer || src.name ? $('.ol-pick', linesEl) : form.customer).focus();
  }
  $('#oAddLine').addEventListener('click', () => { $('.ol-pick', addLine(null)).focus(); });
  form.customer.addEventListener('change', () => fillFromCustomer('name'));
  form.phone.addEventListener('change', () => fillFromCustomer('phone'));
  $('#addOrder').addEventListener('click', () => openOrder(null));
  $('#oCancel').addEventListener('click', () => dlg.close());
  $('#oDelete').addEventListener('click', async () => {
    if (!editing) return;
    if (!(await K.ask(`Delete this order (${editing.customer || 'customer'}, ${money(editing.amount)})? This cannot be undone.`))) return;
    try { await api('DELETE', `/api/nck/orders/${editing.id}`); dlg.close(); toast('Order deleted'); refresh(); }
    catch (err) { toast(err.message); }
  });
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const lines = readLines();
    const bad = lines.findIndex(l => !l.item);
    if (bad >= 0) { toast(`Item ${bad + 1}: select what was ordered`); return; }
    const f = Object.fromEntries(new FormData(form));
    const body = { date: f.date, deliveryDate: f.deliveryDate, deliveryTime: f.deliveryTime, customer: f.customer, phone: f.phone, address: f.address, channel: f.channel, status: f.status, notes: f.notes, lines };
    $('#oSave').disabled = true; $('#oSave').textContent = 'Saving…';
    try {
      if (editing) await api('PUT', `/api/nck/orders/${editing.id}`, body); else await api('POST', '/api/nck/orders', body);
      dlg.close(); toast(editing ? 'Order updated ✓' : 'Order logged ✓');
      per.follow(body.date);
      refresh();
    } catch (err) { toast(err.message); }
    finally { $('#oSave').disabled = false; $('#oSave').textContent = 'Save'; }
  });

  // other tabs can open a new order for a customer, or ask for a refresh
  window.DMOrders = { openNew: prefill => { $('[data-tab=orders]').click(); openOrder(null, prefill); }, edit: o => openOrder(o), refresh };

  // ---------- start once the admin is logged in ----------
  document.addEventListener('admin:data', e => {
    products = e.detail.products || [];
    if (!started) { started = true; per.init(localDay().slice(0, 7)); refresh(); }
  });
  let rt; addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => started && loadStats().catch(() => {}), 250); });
})();
