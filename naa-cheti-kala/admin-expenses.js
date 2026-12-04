// Admin › Expenses: log what the shop spends, and see profit (sales − expenses) by month.
(() => {
  const K = window.DMKit;
  const { $, $$, esc, money, plural, MONTHS, localDay, nice, niceMonth, toast, api } = K;
  let rows = [], loaded = false, editing = null;
  const per = K.period('e', () => loadList().catch(e => toast(e.message)));

  async function loadStats() {
    const s = await api('GET', `/api/nck/expenses/stats?today=${localDay()}`);
    const k = s.kpi, profit = k.sales - k.expenses;
    $('#eSales').textContent = money(k.sales);
    $('#eSpent').textContent = money(k.expenses);
    $('#eProfit').textContent = (profit < 0 ? '−' : '') + money(Math.abs(profit));
    $('#eProfit').classList.toggle('loss', profit < 0);
    $('#eMargin').textContent = k.sales > 0 ? `${Math.round((profit / k.sales) * 100)}% of sales` : 'No sales yet';
    const lastProfit = k.last_sales - k.last_expenses;
    $('#eLast').textContent = (lastProfit < 0 ? '−' : '') + money(Math.abs(lastProfit));
    $('#eLast').classList.toggle('loss', lastProfit < 0);
    K.barChart($('#chProfit'), s.monthly.map((m, i, a) => ({
      label: MONTHS[+m.month.slice(5) - 1], value: m.profit, tip: niceMonth(m.month),
      sub: `sales ${money(m.sales)} − spent ${money(m.expenses)}`, now: i === a.length - 1
    })), { emptyText: 'Profit by month shows here once you have sales or expenses.' });
    K.hbars($('#chCats'), s.categories.map(c => ({ name: c.category, value: c.amount, label: `${money(c.amount)} · ${plural(c.entries, 'entry').replace('entrys', 'entries')}` })), 'No expenses this month yet.');
  }
  let listSeq = 0;   // only the newest request may draw the list
  async function loadList() {
    const seq = ++listSeq, data = await api('GET', `/api/nck/expenses?${per.query()}`);
    if (seq !== listSeq) return;
    rows = data;
    $('#eList').innerHTML = rows.map(x => `
      <div class="erow" data-id="${esc(x.id)}">
        <div class="od">${esc(nice(x.date))}</div>
        <div class="oi"><b>${esc(x.category)}</b><span>${esc(x.description || '—')}</span></div>
        <div class="oa">${money(x.amount)}</div>
        <div class="ob"><button class="btn ghost" data-act="edit">Edit</button><button class="btn danger" data-act="del">Delete</button></div>
      </div>`).join('') || `<div class="none">No expenses in ${per.label()}.</div>`;
    $('#eTotal').innerHTML = rows.length ? `${plural(rows.length, 'expense')} · <b>${money(rows.reduce((s, x) => s + x.amount, 0))}</b>` : '';
  }
  const refresh = () => Promise.all([loadStats(), loadList()]).catch(e => toast(e.message));

  $('#eList').addEventListener('click', async e => {
    const b = e.target.closest('button[data-act]'); if (!b) return;
    const x = rows.find(r => r.id === b.closest('.erow').dataset.id); if (!x) return;
    if (b.dataset.act === 'edit') return openExpense(x);
    if (!(await K.ask(`Delete this expense (${x.category}, ${money(x.amount)})? This cannot be undone.`))) return;
    try { await api('DELETE', `/api/nck/expenses/${x.id}`); toast('Expense deleted'); refresh(); } catch (err) { toast(err.message); }
  });
  $('#eCsv').addEventListener('click', () => K.csvDownload(`naa-cheti-kala-expenses-${per.file()}.csv`, ['date', 'category', 'description', 'amount'], rows));

  const dlg = $('#edlg'), form = $('#eform'), linesEl = $('#eLines');
  const CATS = ['Materials', 'Packaging', 'Courier', 'Tools', 'Marketing', 'Other'];
  function addRow(x) {
    const row = document.createElement('div');
    row.className = 'eline';
    row.innerHTML = `
      <select class="el-cat" aria-label="Category">${CATS.map(c => `<option>${esc(c)}</option>`).join('')}</select>
      <input class="el-desc" maxlength="200" placeholder="What for — thread, hoops, boxes…" aria-label="What for" />
      <div class="ol-amt"><span>₹</span><input class="el-amt" type="number" min="0.01" step="0.01" inputmode="decimal" placeholder="Amount" aria-label="Amount" required /></div>
      <button type="button" class="ol-del" aria-label="Remove row">✕</button>`;
    linesEl.append(row);
    if (x) { $('.el-cat', row).value = x.category; $('.el-desc', row).value = x.description || ''; $('.el-amt', row).value = x.amount; }
    else {
      const prev = row.previousElementSibling;   // a new row starts with the previous row's category
      if (prev) $('.el-cat', row).value = $('.el-cat', prev).value;
    }
    $('.el-amt', row).addEventListener('input', total);
    $('.ol-del', row).addEventListener('click', () => { if ($$('.eline', linesEl).length > 1) { row.remove(); total(); } else toast('Add at least one expense'); });
    total();
    return row;
  }
  function total() { $('#eTotalAmt').textContent = money($$('.el-amt', linesEl).reduce((s, i) => s + (Number(i.value) || 0), 0)); }
  function openExpense(x) {
    editing = x || null; form.reset(); linesEl.innerHTML = '';
    $('#edTitle').textContent = x ? 'Edit expense' : 'Add expenses';
    form.date.value = x?.date || localDay();
    addRow(x || null);
    $('#eAddLine').hidden = !!x;                       // editing changes one entry
    dlg.showModal(); $('.el-amt', linesEl).focus();
  }
  $('#eAddLine').addEventListener('click', () => { $('.el-amt', addRow(null)).focus(); });
  $('#addExpense').addEventListener('click', () => openExpense(null));
  $('#eCancel').addEventListener('click', () => dlg.close());
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const entries = $$('.eline', linesEl).map(r => ({ category: $('.el-cat', r).value, description: $('.el-desc', r).value, amount: $('.el-amt', r).value }));
    $('#eSave').disabled = true;
    try {
      if (editing) await api('PUT', `/api/nck/expenses/${editing.id}`, { date: form.date.value, ...entries[0] });
      else await api('POST', '/api/nck/expenses', { date: form.date.value, entries });
      dlg.close(); toast(editing ? 'Expense updated ✓' : (entries.length > 1 ? `${entries.length} expenses added ✓` : 'Expense added ✓'));
      per.follow(form.date.value);
      refresh();
    } catch (err) { toast(err.message); }
    finally { $('#eSave').disabled = false; }
  });

  // load when the tab is first opened; sales feed the profit, so refresh after orders change
  document.addEventListener('click', e => {
    if (e.target.closest('[data-tab=expenses]') && !loaded) { loaded = true; per.init(localDay().slice(0, 7)); refresh(); }
  });
  document.addEventListener('orders:changed', () => { if (loaded) loadStats().catch(() => {}); });
  let rt; addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => loaded && loadStats().catch(() => {}), 250); });
})();
