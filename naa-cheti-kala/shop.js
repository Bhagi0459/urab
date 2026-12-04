// Naa Cheti Kala shop. Products and prices come from the admin (/naa-cheti-kala/admin).
// If the database can't be reached, the list in products.json is shown instead, so the page is never empty.
(() => {
  const $ = s => document.querySelector(s);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const money = n => '₹' + n.toLocaleString('en-IN', { maximumFractionDigits: 2, minimumFractionDigits: Number.isInteger(n) ? 0 : 2 });
  const reverse = s => [...String(s || '')].reverse().join('');
  const tagsOf = p => p.category.split(',').map(t => t.trim()).filter(Boolean);
  const soldOut = p => p.available === false;
  const priceText = p => p.priceValue ? p.price : 'Price on request';

  let products = [];
  // the WhatsApp number is kept backwards so it never appears as plain text
  let settings = { wa: '525770193919', instagram: 'naa_cheti_kala', email: 'support@urab.in' };

  const toast = $('#toast');
  function say(msg) {
    toast.textContent = msg;
    toast.classList.add('show');
    clearTimeout(say.t);
    say.t = setTimeout(() => toast.classList.remove('show'), 2600);
  }

  // ---------- chat links ----------
  function link(a, href, onclick) { a.href = href; a.target = '_blank'; a.rel = 'noopener'; a.onclick = onclick; }
  // Instagram links can't carry a message, so it is copied for the customer to paste.
  const setInsta = (a, msg) => link(a, `https://ig.me/m/${settings.instagram}`,
    () => { navigator.clipboard?.writeText(msg).then(() => say('Message copied. Paste it in the Instagram chat.')).catch(() => {}); });
  function setChat(a, msg) {
    if (settings.wa) link(a, `https://wa.me/${reverse(settings.wa)}?text=${encodeURIComponent(msg)}`, null);
    else setInsta(a, msg);
  }

  // the hoop at the top changes its message as the customer types a name
  document.addEventListener('chat:update', e => (e.target.dataset.ig ? setInsta(e.target, e.target.dataset.ig) : setChat(e.target, e.target.dataset.chat)));

  // ---------- product grid ----------
  let filter = 'All';
  function renderFilters() {
    const tags = ['All', ...new Set(products.flatMap(tagsOf))];
    if (!tags.includes(filter)) filter = 'All';
    $('#filters').innerHTML = tags.map(t => `<button type="button" class="${t === filter ? 'active' : ''}" aria-pressed="${t === filter}">${esc(t)}</button>`).join('');
  }
  function renderGrid() {
    const list = products.filter(p => filter === 'All' || tagsOf(p).includes(filter));
    $('#grid').innerHTML = list.map(p => `
      <article class="item">
        <button type="button" class="item-img" data-item="${esc(p.id)}" aria-label="See ${esc(p.name)}">
          ${p.image ? `<img src="${esc(p.image)}" alt="" loading="lazy">` : ''}
          <span class="item-tag">${esc(soldOut(p) ? 'Sold out' : p.featured ? '★ Bestseller' : tagsOf(p)[0])}</span>
        </button>
        <div class="item-body">
          <h3>${esc(p.name)}</h3>
          <p>${esc(p.description)}</p>
          <span class="price${p.priceValue ? ' set' : ''}">${esc(priceText(p))}</span>
          ${soldOut(p) ? '' : `<button type="button" class="order-btn" data-add="${esc(p.id)}" aria-label="Add ${esc(p.name)} to bag">Add to bag</button>`}
        </div>
      </article>`).join('') || '<p>New pieces are on the way.</p>';
  }
  $('#filters').addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    filter = b.textContent;
    renderFilters();
    renderGrid();
    [...$('#filters').children].find(x => x.textContent === filter).focus({ preventScroll: true });
  });

  // ---------- bag: [{ id, note, qty }], prices always come from the current products ----------
  let bag = [];
  try { bag = JSON.parse(localStorage.getItem('nck-bag')) || []; } catch { /* storage blocked */ }
  const find = id => products.find(p => p.id === id);
  const lines = () => bag.map(l => ({ ...l, p: find(l.id) })).filter(l => l.p && !soldOut(l.p));
  function totals() {
    const ls = lines();
    return {
      ls, count: ls.reduce((s, l) => s + l.qty, 0),
      sum: Math.round(ls.reduce((s, l) => s + (l.p.priceValue || 0) * l.qty, 0) * 100) / 100,
      ask: ls.filter(l => !l.p.priceValue).length
    };
  }
  const totalText = t => t.sum ? money(t.sum) + (t.ask ? ' + quote' : '') : 'Price on request';
  function add(id, qty, note = '') {
    const same = bag.find(l => l.id === id && l.note === note);
    if (same) same.qty = Math.min(99, same.qty + qty); else bag.push({ id, qty, note });
    renderBag();
    say('Added to your bag');
  }
  function orderMessage({ ls, ask, sum }) {
    const row = (l, i) => `${i + 1}. ${l.p.name} x ${l.qty}${l.p.priceUnit && l.p.priceUnit !== 'pcs' ? ' ' + l.p.priceUnit : ''}`
      + ` - ${l.p.priceValue ? money(l.p.priceValue * l.qty) : 'price?'}${l.note ? `\n   ${l.note}` : ''}`;
    return `Hi Naa Cheti Kala, I'd like to order:\n\n${ls.map(row).join('\n')}\n\n`
      + (sum ? `Total: ${money(sum)}${ask ? ` + ${ask} to be priced` : ''}` : 'Please share the price.');
  }
  function renderBag() {
    try { localStorage.setItem('nck-bag', JSON.stringify(bag)); } catch { /* storage blocked */ }
    const t = totals();
    $('.bag-count').textContent = t.count;
    $('.bag-bar').hidden = !t.count;
    $('#barCount').textContent = `View bag (${t.count})`;
    $('#barTotal').textContent = totalText(t);
    $('#bagLines').innerHTML = t.ls.map(l => `
      <div class="line" data-i="${bag.findIndex(b => b.id === l.id && b.note === l.note)}">
        <img src="${esc(l.p.image)}" alt="">
        <div><b>${esc(l.p.name)}</b>${l.note ? `<small>${esc(l.note)}</small>` : ''}</div>
        <span class="amt">${l.p.priceValue ? money(l.p.priceValue * l.qty) : 'On request'}</span>
        <div class="step"><button type="button" data-q="-1" aria-label="One less ${esc(l.p.name)}">−</button><output>${l.qty}</output><button type="button" data-q="1" aria-label="One more ${esc(l.p.name)}">+</button></div>
      </div>`).join('') || '<p>Your bag is empty. Add a piece you like and the total shows up here.</p>';
    $('#bagFoot').hidden = !t.count;
    $('#bagTotal').textContent = totalText(t);
    $('#bagNote').textContent = (t.ask ? `${t.ask} ${t.ask === 1 ? 'piece is' : 'pieces are'} priced on chat. ` : '') + 'Delivery is extra and confirmed on chat.';
    setChat($('#send'), orderMessage(t));
    setInsta($('#sendIg'), orderMessage(t));
  }
  $('#bagLines').addEventListener('click', e => {
    const b = e.target.closest('[data-q]');
    if (!b) return;
    const i = +b.closest('.line').dataset.i;
    bag[i].qty = Math.min(99, bag[i].qty + +b.dataset.q);
    if (bag[i].qty < 1) bag.splice(i, 1);
    renderBag();
  });
  $('#empty').addEventListener('click', () => { bag = []; renderBag(); });

  // ---------- item popup ----------
  let current = null, qty = 1;
  function showQty() {
    $('#iQty').textContent = qty;
    $('#iAdd').textContent = soldOut(current) ? 'Sold out' : current.priceValue ? `Add · ${money(current.priceValue * qty)}` : 'Add to bag';
  }
  function openItem(p) {
    current = p;
    qty = 1;
    $('#iImg').src = p.image || '/images/naa-cheti-kala/logo.jpg';
    $('#iImg').alt = p.name;
    $('#iName').textContent = p.name;
    $('#iPrice').textContent = priceText(p);
    $('#iPrice').classList.toggle('set', !!p.priceValue);
    $('#iDesc').textContent = p.description;
    $('#iNote').value = '';
    $('#iAdd').disabled = soldOut(p);
    showQty();
    $('#item').showModal();
  }
  $('#iForm').addEventListener('click', e => {
    const b = e.target.closest('[data-q]');
    if (!b) return;
    qty = Math.min(99, Math.max(1, qty + +b.dataset.q));
    showQty();
  });
  $('#iForm').addEventListener('submit', () => add(current.id, qty, $('#iNote').value.trim().replace(/\s+/g, ' ')));

  document.addEventListener('click', e => {
    const item = e.target.closest('[data-item]'), plus = e.target.closest('[data-add]');
    if (item) openItem(find(item.dataset.item));
    else if (plus) add(plus.dataset.add, 1);
    else if (e.target.closest('[data-open-bag]')) $('#bag').showModal();
    else if (e.target.closest('[data-close]')) e.target.closest('dialog').close();
    else if (e.target.matches('dialog')) {                      // a tap outside the popup closes it
      const r = e.target.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) e.target.close();
    }
  });

  // ---------- load ----------
  async function getJson(url, ms) {
    const r = await fetch(url, { signal: AbortSignal.timeout(ms) });
    if (!r.ok) throw new Error(url + ' ' + r.status);
    return r.json();
  }
  async function load() {
    $('#grid').innerHTML = '<div class="ghost"></div>'.repeat(8);
    try {
      const d = await getJson('/api/nck/site', 8000);
      products = d.products;
      settings = { ...settings, ...d.settings };
    } catch {
      products = (await getJson('/naa-cheti-kala/products.json', 15000).catch(() => [])).filter(p => !p.hidden);
    }
    renderFilters();
    renderGrid();
    renderBag();
    document.querySelectorAll('[data-chat]').forEach(a => setChat(a, a.dataset.chat));
    document.querySelectorAll('[data-ig]').forEach(a => setInsta(a, a.dataset.ig));
    document.body.classList.toggle('no-wa', !settings.wa);
    document.querySelector('.chat-label').textContent = settings.wa ? 'Chat on WhatsApp' : 'Chat on Instagram';
    $('#announce').textContent = settings.announcement || '';
    $('#announce').hidden = !settings.announcement;
    if (settings.email) { $('#mail').textContent = settings.email; $('#mail').href = `mailto:${settings.email}?subject=Naa%20Cheti%20Kala%20order`; }
    await window.nckIntro;
    if (settings.crackers && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      document.body.append(Object.assign(document.createElement('script'), { src: '/naa-cheti-kala/crackers.js' }));
    }
  }
  $('#year').textContent = new Date().getFullYear();
  load();
})();
