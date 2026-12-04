// Opening: a needle sews the name patch onto quilted cloth, then the seam gives way and the cloth parts onto the shop.
// Once per visit, skipped for reduced motion. Tap or any key opens it early.
// window.nckIntro resolves when the cloth starts to open, so the hoop and fireworks can wait for it.
(() => {
  let seen = false;
  try { seen = sessionStorage.getItem('nck-intro') === '1'; sessionStorage.setItem('nck-intro', '1'); } catch { /* storage blocked */ }
  if (seen || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  let opened;
  window.nckIntro = new Promise(r => { opened = r; });

  const el = document.createElement('div');
  el.className = 'intro';
  el.setAttribute('aria-hidden', 'true');
  el.innerHTML = '<canvas class="cloth"></canvas><div class="patch"><canvas width="800" height="800"></canvas>'
    + '<p><b lang="te">నా చేతి కళ</b><i>Naa Cheti Kala</i><small>Handmade with love</small></p></div>';
  document.body.append(el);
  document.documentElement.style.overflow = 'hidden';
  const [cv, pc] = el.querySelectorAll('canvas'), ctx = cv.getContext('2d'), px = pc.getContext('2d');
  px.scale(2, 2);                                                     // the patch is drawn in a 400 x 400 space
  const clamp = v => Math.min(1, Math.max(0, v));
  const line = (c, x1, y1, x2, y2, colour, w) => { c.strokeStyle = colour; c.lineWidth = w; c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke(); };
  const thread = (c, x1, y1, x2, y2, colour, w) => { line(c, x1 + .8, y1 + 1.2, x2 + .8, y2 + 1.2, 'rgba(50, 18, 8, .3)', w); line(c, x1, y1, x2, y2, colour, w); };

  // ---------- quilted cloth: rows of running stitch spreading out from the patch ----------
  const cloth = document.createElement('canvas');
  let W, H, dpr;
  function fit() {
    W = innerWidth; H = innerHeight; dpr = Math.min(devicePixelRatio || 1, 2);
    for (const c of [cv, cloth]) { c.width = W * dpr; c.height = H * dpr; }
    const x = cloth.getContext('2d'), far = Math.hypot(W, H) / 2;
    x.scale(dpr, dpr);
    const g = x.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, far);
    g.addColorStop(0, '#b5552f'); g.addColorStop(1, '#7a3520');
    x.fillStyle = g; x.fillRect(0, 0, W, H);
    x.fillStyle = 'rgba(40, 10, 0, .09)';
    for (let i = 0; i < W; i += 3) x.fillRect(i, 0, 1, H);
    for (let i = 0; i < H; i += 3) x.fillRect(0, i, W, 1);
    for (let r = 30, n = 0; r < far; r += 24, n++) {
      const ring = (colour, w, dy) => { x.strokeStyle = colour; x.lineWidth = w; x.beginPath(); x.arc(W / 2, H / 2 + dy, r, 0, 7); x.stroke(); };
      x.setLineDash([]);
      ring('rgba(50, 14, 2, .08)', 12, 0); ring('rgba(50, 14, 2, .1)', 6, 0);      // the cloth dips where it is sewn
      x.lineCap = 'round';
      x.setLineDash([9, 9]); x.lineDashOffset = n % 2 * 9;
      ring('rgba(50, 14, 2, .35)', 2, 1.4);
      ring(n % 4 === 3 ? '#e8b95c' : 'rgba(250, 226, 196, .72)', 2, 0);
    }
  }

  // ---------- the patch: a wreath like the one in the logo, in the order the needle sews it ----------
  const sewn = [], at = (deg, r) => [200 + r * Math.cos(deg * Math.PI / 180), 200 + r * Math.sin(deg * Math.PI / 180)];
  function leaf([x, y], deg, len, wide, colours) {                                // satin stitches either side of a vein
    const a = deg * Math.PI / 180, ux = Math.cos(a), uy = Math.sin(a);
    for (let d = 1, n = 0; d < len; d += 1.7, n++) {
      const half = wide * Math.sin(Math.PI * Math.pow(d / len, .8)), tip = Math.min(len, d + half * .6);
      for (const s of [-1, 1]) sewn.push([x + ux * d, y + uy * d, x + ux * tip - uy * half * s, y + uy * tip + ux * half * s, colours[(n + (s > 0)) % colours.length], 1.9]);
    }
  }
  const GREEN = ['#7f9873', '#93a985', '#6c8661'], PINK = ['#dd9a8e', '#e9b4a8', '#d08478'];
  const flower = (deg, size) => {
    const c = at(deg, 160);
    for (let i = 0; i < 5; i++) leaf(c, deg + i * 72, size, size * .36, PINK);
    sewn.push([c[0] - 1, c[1], c[0] + 1, c[1], '#d9a441', size * .42]);
  };
  for (let t = 0; t < 360; t += 5) {
    const deg = 90 + t, side = t < 180 ? 1 : -1, near = Math.min(t, 360 - t);      // near: how far from the bottom of the patch
    if (near < 112) {
      sewn.push([...at(deg, 160), ...at(deg + 5, 160), '#6c8661', 2]);
      if (t % 10 === 0 && near > 14 && near !== 60) leaf(at(deg, 160), deg + side * (t % 20 ? 48 : 132), 28 - near * .08, 6.8, GREEN);
    } else sewn.push([...at(deg, 160), ...at(deg + 2.9, 160), '#b5552f', 2.4]);
    if (near === 0) flower(90, 19);
    if (near === 60) flower(deg, 13);
  }
  function needle(x, y, deg) {
    px.save(); px.translate(x, y); px.rotate(deg * Math.PI / 180);
    thread(px, -54, 0, 0, 0, '#8d949c', 3.4); line(px, -50, -.6, -3, -.6, '#f3f5f7', 1.1);
    px.strokeStyle = '#c8205f'; px.lineWidth = 1.8; px.beginPath(); px.moveTo(-50, 0); px.bezierCurveTo(-74, -16, -66, 16, -88, 4); px.stroke();
    px.restore();
  }
  px.lineCap = 'round';
  function patch(t) {
    px.clearRect(0, 0, 400, 400);
    const upto = Math.ceil(sewn.length * t);
    for (let i = 0; i < upto; i++) thread(px, ...sewn[i]);
    if (t < 1 && upto) { const s = sewn[upto - 1]; needle(s[2], s[3], Math.atan2(s[3] - 200, s[2] - 200) * 180 / Math.PI + 62); }
  }

  // ---------- the cloth opens from the middle, like a petal ----------
  const ease = t => (t < .5 ? 4 * t * t * t : 1 - Math.pow(2 - 2 * t, 3) / 2);
  function draw(t) {
    const gap = y => ease(clamp((t - Math.pow(y / H * 2 - 1, 2) * .45) / .55)) * (W / 2 + 30), mid = W / 2, h = 2;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, cv.width, cv.height);
    ctx.scale(dpr, dpr);
    for (let y = 0; y < H; y += h) {
      const g = gap(y), half = cloth.width / 2;
      ctx.drawImage(cloth, 0, y * dpr, half, h * dpr, -g, y, mid, h);
      ctx.drawImage(cloth, half, y * dpr, half, h * dpr, mid + g, y, mid, h);
    }
    const edge = s => { ctx.moveTo(mid + s * gap(0), 0); for (let y = 4; y < H + 4; y += 4) ctx.lineTo(mid + s * gap(y), y); };
    const edges = (how, colour, w) => {
      ctx.globalCompositeOperation = how; ctx.strokeStyle = colour; ctx.lineWidth = w;
      ctx.beginPath(); edge(-1); edge(1); ctx.stroke();
    };
    if (t > 0) edges('destination-out', '#000', 5);                                 // trims the edge smooth
    edges('source-atop', 'rgba(255, 226, 190, .16)', 22);                           // folded hem
    edges('source-atop', 'rgba(40, 10, 0, .35)', t > 0 ? 7 : 1.5);
    if (t > 0) for (const w of [12, 24, 38]) edges('destination-over', 'rgba(50, 18, 8, .08)', w);
    ctx.globalCompositeOperation = 'source-over';
    ctx.lineCap = 'round';
    for (let y = H / 2 % 22; y < H; y += 22) {                                      // cross stitches stretch, then snap
      const g = gap(y);
      if (g > 18) continue;
      thread(ctx, mid - g - 8, y - 6, mid + g + 8, y + 6, '#f0c468', 2.6);
      thread(ctx, mid - g - 8, y + 6, mid + g + 8, y - 6, '#f0c468', 2.6);
    }
  }

  // ---------- timing ----------
  const SEW = 1300, HOLD = 350, OPEN = 1500;
  let ready = document.readyState !== 'loading', skip = false, start = null, opening = null;
  document.addEventListener('DOMContentLoaded', () => { ready = true; });
  const hurry = () => { skip = true; };
  const resize = () => { fit(); draw(0); };
  el.addEventListener('click', hurry);
  addEventListener('keydown', hurry);
  addEventListener('resize', resize);
  resize();
  requestAnimationFrame(function tick(now) {
    start ??= now;
    const t = now - start;
    if (opening === null) {
      patch(clamp(t / SEW));
      if (skip || (t > SEW + HOLD && (ready || t > 4000))) {
        opening = now;
        el.classList.add('open');
        document.documentElement.style.overflow = '';
        opened();
      }
    } else draw((now - opening) / OPEN);
    if (opening === null || now - opening < OPEN) return requestAnimationFrame(tick);
    el.remove();
    removeEventListener('keydown', hurry);
    removeEventListener('resize', resize);
  });
})();
