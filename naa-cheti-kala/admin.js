(() => {
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  let DATA = { settings: {}, products: [] };
  let editing = null, pendingImage = null, removeImage = false;

  const toast = t => { const el = $('#toast'); el.textContent = t; el.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove('show'), 2600); };
  async function api(method, url, body) {
    const r = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    const j = await r.json().catch(() => ({}));
    if (r.status === 401 && url !== '/api/nck/login' && url !== '/api/nck/password') { showLogin(); throw new Error('Session expired'); }
    if (!r.ok) throw new Error(j.error || 'Something went wrong');
    return j;
  }

  // ---------- auth ----------
  function showLogin() {
    $('#loginView').hidden = false; $('#appView').hidden = true; $('#pw').focus();
    let idle = false; try { idle = sessionStorage.getItem('nck-idle') === '1'; sessionStorage.removeItem('nck-idle'); } catch {}
    $('#loginNote').textContent = idle ? `You were logged out after ${IDLE_MIN} minutes of no activity.` : '';
  }
  async function showApp() { $('#loginView').hidden = true; $('#appView').hidden = false; startIdleWatch(); await load(); }

  // ---------- idle timeout: log out after 15 minutes with no taps, typing or scrolling ----------
  const IDLE_MIN = 15;
  let lastActive = Date.now(), idleTimer = null, warned = false;
  const bump = () => { lastActive = Date.now(); if (warned) { warned = false; $('#toast').classList.remove('show'); } };
  function startIdleWatch() {
    if (idleTimer) return;
    lastActive = Date.now();
    ['pointerdown', 'keydown', 'scroll', 'touchstart', 'wheel'].forEach(ev => addEventListener(ev, bump, { passive: true, capture: true }));
    idleTimer = setInterval(checkIdle, 15000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) checkIdle(); });   // phone woke up
  }
  async function checkIdle() {
    const idle = Date.now() - lastActive;
    if (idle >= IDLE_MIN * 60000) {
      clearInterval(idleTimer);
      try { await fetch('/api/nck/logout', { method: 'POST' }); } catch {}
      try { sessionStorage.setItem('nck-idle', '1'); } catch {}
      location.reload();                                  // fresh page, back to the login screen
    } else if (idle >= (IDLE_MIN - 1) * 60000 && !warned) {
      warned = true; toast('No activity — you will be logged out in 1 minute. Tap anywhere to stay.'); clearTimeout(toast.t);
    }
  }
  $('#loginForm').addEventListener('submit', async e => {
    e.preventDefault(); $('#loginErr').textContent = '';
    try { await api('POST', '/api/nck/login', { password: $('#pw').value }); $('#pw').value = ''; showApp(); }
    catch (err) { $('#loginErr').textContent = err.message; }
  });
  $('#logout').addEventListener('click', async () => { await api('POST', '/api/nck/logout'); showLogin(); });

  // ---------- show / hide password ----------
  const EYE = '<svg viewBox="0 0 24 24"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
  const EYE_OFF = '<svg viewBox="0 0 24 24"><path d="M3 3l18 18M10.6 5.1A10.8 10.8 0 0 1 12 5c6.4 0 10 7 10 7a17.7 17.7 0 0 1-3.2 4.2M6.6 6.6C3.9 8.4 2 12 2 12s3.6 7 10 7c1.6 0 3-.4 4.3-1M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>';
  $$('input[type=password]').forEach(input => {
    const wrap = document.createElement('div'); wrap.className = 'pw-wrap';
    input.before(wrap); wrap.append(input);
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'pw-eye'; b.innerHTML = EYE; b.setAttribute('aria-label', 'Show password');
    b.addEventListener('click', () => {
      const show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      b.innerHTML = show ? EYE_OFF : EYE; b.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
      input.focus();
    });
    wrap.append(b);
    input.form?.addEventListener('submit', () => { input.type = 'password'; b.innerHTML = EYE; });   // hide again after submit
  });

  // ---------- tabs ----------
  $$('.tab').forEach(t => t.addEventListener('click', () => {
    $$('.tab').forEach(x => x.classList.toggle('active', x === t));
    $$('.panel').forEach(p => p.classList.toggle('active', p.id === t.dataset.tab));
  }));

  // ---------- data ----------
  async function load() {
    DATA = await api('GET', '/api/nck/admin-data');
    renderList(); fillSettings();  }
  function renderList() {
    $('#count').textContent = `(${DATA.products.length})`;
    $('#plist').innerHTML = DATA.products.map((p, i) => `
      <div class="row" data-id="${esc(p.id)}">
        <div class="thumb">${p.image ? `<img src="${esc(p.image)}" alt="" />` : '🧵'}</div>
        <div class="info"><b>${esc(p.name)}${p.featured ? '<span class="pill f">★ Bestseller</span>' : ''}${p.available ? '' : '<span class="pill s">Sold out</span>'}${p.hidden ? '<span class="pill Cancelled">Hidden</span>' : ''}</b>
          <span>${esc(p.category)} · ${esc(p.price || 'No price')}</span></div>
        <div class="acts">
          <button class="btn ghost" data-act="up" ${i === 0 ? 'disabled' : ''} title="Move up">↑</button>
          <button class="btn ghost" data-act="down" ${i === DATA.products.length - 1 ? 'disabled' : ''} title="Move down">↓</button>
          <button class="btn ghost" data-act="edit">Edit</button>
          <button class="btn danger" data-act="del">Delete</button>
        </div>
      </div>`).join('') || '<p style="color:var(--muted)">No products yet. Click "Add product".</p>';
    $('#cats').innerHTML = [...new Set(['Birthday', 'Embroidery', 'Crochet', 'Festive', ...DATA.products.map(p => p.category)])].map(c => `<option value="${esc(c)}">`).join('');
    document.dispatchEvent(new CustomEvent('admin:data', { detail: DATA }));  // keep the Orders item list in sync
  }
  $('#plist').addEventListener('click', async e => {
    const b = e.target.closest('button[data-act]'); if (!b) return;
    const id = b.closest('.row').dataset.id;
    const i = DATA.products.findIndex(p => p.id === id);
    const p = DATA.products[i];
    if (b.dataset.act === 'edit') return openDlg(p);
    if (b.dataset.act === 'del') {
      if (!(await window.DMKit.ask(`Delete "${p.name}"? This cannot be undone.`))) return;
      try { await api('DELETE', `/api/nck/products/${id}`); DATA.products.splice(i, 1); renderList(); toast('Deleted'); } catch (err) { toast(err.message); }
      return;
    }
    const j = b.dataset.act === 'up' ? i - 1 : i + 1;
    [DATA.products[i], DATA.products[j]] = [DATA.products[j], DATA.products[i]];
    renderList();
    try { await api('PUT', '/api/nck/products-order', { ids: DATA.products.map(p => p.id) }); } catch (err) { toast(err.message); }
  });

  // ---------- product dialog ----------
  const dlg = $('#dlg'), form = $('#pform');
  function setPreview(src) {
    $('#preview').innerHTML = src ? `<img src="${esc(src)}" alt="" />` : '';
    $('#dropText').textContent = src ? 'Tap to change photo' : 'Tap to upload a photo';
    $('#rmImg').style.display = src ? '' : 'none';
  }
  function openDlg(p) {
    editing = p || null; pendingImage = null; removeImage = false;
    form.reset();
    $('#dlgTitle').textContent = p ? 'Edit product' : 'Add product';
    form.name.value = p?.name || '';
    form.category.value = p?.category || '';
    form.priceValue.value = p?.priceValue ?? '';
    form.priceUnit.value = p?.priceUnit || 'pcs';
    form.description.value = p?.description || '';
    form.featured.checked = !!p?.featured;
    form.available.checked = p ? p.available : true;
    form.elements.hidden.checked = !!p?.hidden;
    setPreview(p?.image || '');
    $('#file').value = '';
    dlg.showModal();
  }
  $('#addBtn').addEventListener('click', () => openDlg(null));
  $('#cancel').addEventListener('click', () => dlg.close());
  $('#rmImg').addEventListener('click', () => { pendingImage = null; removeImage = true; setPreview(''); });

  // resize image in-browser so uploads stay small
  $('#file').addEventListener('change', e => {
    const f = e.target.files[0]; if (!f) return;
    const img = new Image();
    img.onload = () => {
      const max = 1200, s = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      pendingImage = c.toDataURL('image/jpeg', .85); removeImage = false;
      setPreview(pendingImage); URL.revokeObjectURL(img.src);
    };
    img.onerror = () => toast('Could not read that image');
    img.src = URL.createObjectURL(f);
  });

  form.addEventListener('submit', async e => {
    e.preventDefault();
    const body = {
      name: form.name.value, category: form.category.value, priceValue: form.priceValue.value, priceUnit: form.priceUnit.value,
      description: form.description.value, featured: form.featured.checked, available: form.available.checked, hidden: form.elements.hidden.checked,
      imageData: pendingImage || undefined, removeImage
    };
    $('#saveBtn').disabled = true; $('#saveBtn').textContent = 'Saving…';
    try {
      if (editing) {
        const p = await api('PUT', `/api/nck/products/${editing.id}`, body);
        DATA.products[DATA.products.findIndex(x => x.id === p.id)] = p;
      } else {
        DATA.products.unshift(await api('POST', '/api/nck/products', body));
      }
      renderList(); dlg.close(); toast('Saved ✓');
    } catch (err) { toast(err.message); }
    finally { $('#saveBtn').disabled = false; $('#saveBtn').textContent = 'Save'; }
  });

  // ---------- settings ----------
  function fillSettings() {
    const f = $('#settingsForm');
    for (const [k, v] of Object.entries(DATA.settings)) if (f[k]) f[k].value = v;
    showWaStatus();
  }
  function showWaStatus() {
    const el = $('#waStatus');
    let n = (DATA.settings.whatsapp || '').replace(/\D/g, '');
    if (n.length === 10) n = '91' + n;
    el.innerHTML = n
      ? `✅ Buttons open <a href="https://wa.me/${n}" target="_blank" rel="noopener">wa.me/${n}</a> — tap to test`
      : '<span style="color:var(--red)">⚠️ No number saved — WhatsApp buttons are hidden on the website.</span>';
  }
  $('#settingsForm').addEventListener('submit', async e => {
    e.preventDefault();
    const body = Object.fromEntries(new FormData(e.target));
    try { DATA.settings = await api('PUT', '/api/nck/settings', body); fillSettings(); toast('Contact details saved ✓'); }
    catch (err) { toast(err.message); }
  });

  $('#pwForm').addEventListener('submit', async e => {
    e.preventDefault(); $('#pwErr').textContent = '';
    try { await api('PUT', '/api/nck/password', Object.fromEntries(new FormData(e.target))); e.target.reset(); toast('Password changed ✓'); }
    catch (err) { $('#pwErr').textContent = err.message; }
  });

  fetch('/api/nck/me').then(r => r.json()).then(j => j.authed ? showApp() : showLogin()).catch(showLogin);
})();
