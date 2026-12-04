// Photo admin for one brand: its photos are added, changed, moved and deleted here.
// The page that loads this sets window.SITE (see sai-clicks/admin.html).
(() => {
  const $ = s => document.querySelector(s);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  document.body.insertAdjacentHTML('beforeend', `
  <form class="box" id="login" hidden>
    <img src="${SITE.logo}" alt="">
    <h1>${SITE.name} admin</h1>
    <label>Password <input type="password" id="pw" autocomplete="current-password" required></label>
    <p class="err" id="loginErr" role="alert"></p>
    <button class="main">Log in</button>
  </form>

  <div id="app" hidden>
    <header>
      <h1>${SITE.name} photos</h1>
      <a class="btn" href="${SITE.page}" target="_blank" rel="noopener">View page</a>
      <button type="button" id="logout">Log out</button>
    </header>
    <main>
      <div id="sections"></div>
      <section>
        <h2>Change password</h2>
        <form id="pwForm">
          <label>Current password <input type="password" name="current" autocomplete="current-password" required></label>
          <label>New password <small class="muted">(8 or more characters)</small> <input type="password" name="next" minlength="8" autocomplete="new-password" required></label>
          <p class="err" id="pwErr" role="alert"></p>
          <button class="main">Change password</button>
        </form>
      </section>
    </main>
  </div>

  <input type="file" id="file" accept="image/*" hidden>
  <dialog id="ask"><p>Delete this photo? This can't be undone.</p><form method="dialog"><button value="">Cancel</button><button class="del" value="yes">Delete</button></form></dialog>
  <div id="toast" role="status" hidden></div>`);
  let photos = [];

  function say(text, stay) {
    const t = $('#toast');
    t.textContent = text; t.hidden = false;
    clearTimeout(say.t);
    if (!stay) say.t = setTimeout(() => { t.hidden = true; }, 3000);
  }
  async function api(method, path, body) {
    const r = await fetch(`/api/${SITE.api}/${path}`, { method, headers: { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (r.status === 401 && !['login', 'password'].includes(path)) { show(false); throw new Error('Please log in again'); }
    if (!r.ok) throw new Error(j.error || 'Something went wrong. Please try again.');
    return j;
  }

  // ---------- login ----------
  function show(authed) {
    $('#login').hidden = authed; $('#app').hidden = !authed;
    if (authed) load().catch(e => say(e.message)); else $('#pw').focus();
  }
  $('#login').addEventListener('submit', async e => {
    e.preventDefault();
    $('#loginErr').textContent = '';
    try { await api('POST', 'login', { password: $('#pw').value }); $('#pw').value = ''; show(true); }
    catch (err) { $('#loginErr').textContent = err.message; }
  });
  $('#logout').addEventListener('click', async () => { await api('POST', 'logout').catch(() => {}); show(false); });
  $('#pwForm').addEventListener('submit', async e => {
    e.preventDefault();
    $('#pwErr').textContent = '';
    try { await api('PUT', 'password', Object.fromEntries(new FormData(e.target))); e.target.reset(); say('Password changed'); }
    catch (err) { $('#pwErr').textContent = err.message; }
  });

  // ---------- photos ----------
  const of = id => photos.filter(p => p.section === id);
  async function load() { photos = await api('GET', 'site'); render(); }
  function card(p, i, list, s) {
    const name = s.names ? s.names[i] : p.caption || `photo ${i + 1}`;
    return `<article class="photo" data-id="${esc(p.id)}"><img src="${esc(p.image)}" alt="${esc(p.alt || name)}" loading="lazy"><div>
      ${s.names ? `<b>${esc(name)}</b><button type="button" data-do="change" aria-label="Change photo: ${esc(name)}">Change photo</button>` : `
      ${s.captions ? `<input value="${esc(p.caption)}" maxlength="80" placeholder="Caption (optional)" aria-label="Caption for ${esc(name)}">` : ''}
      <div class="row">
        <button type="button" data-do="-1" ${i ? '' : 'disabled'} aria-label="Move ${esc(name)} earlier">←</button>
        <button type="button" data-do="1" ${i < list.length - 1 ? '' : 'disabled'} aria-label="Move ${esc(name)} later">→</button>
        <button type="button" data-do="change" aria-label="Change ${esc(name)}">Change</button>
        <button type="button" data-do="delete" class="del" aria-label="Delete ${esc(name)}">Delete</button>
      </div>`}</div></article>`;
  }
  function render() {
    $('#sections').innerHTML = SITE.sections.map(s => {
      const list = of(s.id);
      return `<section><div class="head"><div><h2>${esc(s.title)}</h2><p class="muted">${esc(s.text)}</p></div>
        ${s.names ? '' : `<button type="button" class="main" data-add="${s.id}">Add photos</button>`}</div>
        <div class="grid">${list.map((p, i) => card(p, i, list, s)).join('') || '<p class="muted">No photos here yet.</p>'}</div></section>`;
    }).join('');
  }

  // photos are made smaller here, so uploads are quick and the page stays fast
  async function shrink(file) {
    const img = new Image(), url = URL.createObjectURL(file);
    try {
      img.src = url;
      await img.decode();
      const s = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement('canvas');
      c.width = Math.round(img.naturalWidth * s); c.height = Math.round(img.naturalHeight * s);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      return { imageData: c.toDataURL('image/jpeg', .86), width: c.width, height: c.height };
    } catch { throw new Error(`Could not read ${file.name}. Please use a JPG or PNG photo.`); }
    finally { URL.revokeObjectURL(url); }
  }
  function pick(multiple) {
    const f = $('#file');
    f.multiple = multiple; f.value = '';
    return new Promise(done => { f.onchange = () => done([...f.files]); f.click(); });
  }
  async function add(section) {
    const files = await pick(true);
    const failed = [];
    let n = 0;
    for (const file of files.reverse()) {                    // last one first, so they end up in the order picked
      say(`Uploading ${++n} of ${files.length}…`, true);
      try { photos.unshift(await api('POST', 'photos', { section, ...await shrink(file) })); }
      catch (err) { failed.push(err.message); }
    }
    render();
    say(failed.length ? `${files.length - failed.length} added. ${failed[0]}` : files.length === 1 ? 'Photo added' : `${files.length} photos added`);
  }
  const replace = p => { photos[photos.findIndex(x => x.id === p.id)] = p; };

  $('#sections').addEventListener('click', async e => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.add) return add(b.dataset.add);
    const id = b.closest('.photo').dataset.id, p = photos.find(x => x.id === id), act = b.dataset.do;
    try {
      if (act === 'change') {
        const [file] = await pick(false);
        say('Uploading…', true);
        replace(await api('PUT', 'photos/' + id, await shrink(file)));
        say('Photo changed');
      } else if (act === 'delete') {
        const d = $('#ask');
        d.returnValue = '';
        d.showModal();
        await new Promise(r => d.addEventListener('close', r, { once: true }));
        if (d.returnValue !== 'yes') return;
        await api('DELETE', 'photos/' + id);
        photos = photos.filter(x => x.id !== id);
        say('Photo deleted');
      } else {
        const list = of(p.section), i = list.indexOf(p), j = i + +act;
        [list[i], list[j]] = [list[j], list[i]];
        photos = photos.filter(x => x.section !== p.section).concat(list);
        render();
        const moved = document.querySelector(`[data-id="${id}"]`);
        (moved.querySelector(`[data-do="${act}"]:not(:disabled)`) || moved.querySelector('[data-do="change"]')).focus();
        return await api('PUT', 'photos-order', { ids: list.map(x => x.id) });
      }
      render();
    } catch (err) { say(err.message); }
  });
  $('#sections').addEventListener('change', async e => {
    const id = e.target.closest('.photo')?.dataset.id;
    if (!id) return;
    photos.find(x => x.id === id).caption = e.target.value;
    try { replace(await api('PUT', 'photos/' + id, { caption: e.target.value })); say('Caption saved'); }
    catch (err) { say(err.message); }
  });

  api('GET', 'me').then(j => show(j.authed)).catch(err => { show(false); $('#loginErr').textContent = err.message; });
})();
