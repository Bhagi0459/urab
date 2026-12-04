// Diwali fireworks over the page for about 5 seconds. The shop loads this only when it is switched on in the admin.
(() => {
  const mk = id => { const c = document.createElement('canvas'); c.id = id; c.setAttribute('aria-hidden', 'true'); document.body.appendChild(c); return c; };
  const cv = mk('crackers'), top = mk('diyas');
  // a night-sky veil behind the sparks (the canvas's own background) so the glow reads on the light page
  cv.style.background = 'radial-gradient(ellipse at 50% 30%, rgba(30, 14, 40, .72), rgba(8, 4, 12, .86))';
  cv.style.opacity = 0;
  requestAnimationFrame(() => { cv.style.opacity = 1; });
  const ctx = cv.getContext('2d'), tx = top.getContext('2d');
  const dpr = Math.min(devicePixelRatio || 1, 2);
  let W, H;
  const fit = () => {
    W = innerWidth; H = innerHeight;
    [[cv, ctx], [top, tx]].forEach(([c, x]) => { c.width = W * dpr; c.height = H * dpr; x.setTransform(dpr, 0, 0, dpr, 0, 0); });
  };
  fit();
  addEventListener('resize', fit);
  const colours = ['#ff6b00', '#ff2d55', '#d946ef', '#3b82f6', '#22c55e', '#fbbf24', '#ef4444', '#06b6d4'];
  const GOLD = '#ffc35a', WHITE = '#fff2d0';
  // one soft glow sprite per colour, drawn additively
  const sprite = {};
  colours.concat(GOLD, WHITE).forEach(c => {
    const s = document.createElement('canvas'); s.width = s.height = 32;
    const g = s.getContext('2d'), gr = g.createRadialGradient(16, 16, 0, 16, 16, 16);
    gr.addColorStop(0, '#fff'); gr.addColorStop(0.2, c); gr.addColorStop(0.5, c + '55'); gr.addColorStop(1, c + '00');
    g.fillStyle = gr; g.fillRect(0, 0, 32, 32);
    sprite[c] = s;
  });
  const pick = a => a[Math.floor(Math.random() * a.length)];
  const rockets = [], sparks = [], flashes = [];
  const launch = () => rockets.push({ x: W * (0.12 + Math.random() * 0.76), y: H + 10, vx: (Math.random() - 0.5) * 0.6, vy: -(H / 62 + Math.random() * 3), top: H * (0.12 + Math.random() * 0.3), c: pick(colours) });
  const spark = (x, y, vx, vy, life, c, o) => sparks.push(Object.assign({ x, y, px: x, py: y, vx, vy, life, max: life, c, g: 0.05, drag: 0.975, w: 2 }, o));
  const burst = r => {
    const type = pick(['peony', 'peony', 'chrys', 'willow', 'ring']);
    flashes.push({ x: r.x, y: r.y, life: 12, c: type === 'willow' ? GOLD : r.c });
    if (type === 'ring') {
      const c2 = pick(colours), tilt = Math.random() * Math.PI;
      for (let i = 0; i < 56; i++) {
        const a = (Math.PI * 2 * i) / 56, ex = Math.cos(a) * 4.2, ey = Math.sin(a) * 4.2 * 0.55; // tilted ring, seen in perspective
        spark(r.x, r.y, ex * Math.cos(tilt) - ey * Math.sin(tilt), ex * Math.sin(tilt) + ey * Math.cos(tilt), 60 + Math.random() * 10, r.c);
        if (i % 2) spark(r.x, r.y, Math.cos(a) * 1.8, Math.sin(a) * 1.8, 55, c2, { w: 1.6 });
      }
      return;
    }
    const willow = type === 'willow', n = willow ? 70 : 80 + Math.floor(Math.random() * 30);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, sp = (willow ? 1.6 : 2) + Math.pow(Math.random(), 0.6) * (willow ? 3 : 4);
      if (willow) spark(r.x, r.y, Math.cos(a) * sp, Math.sin(a) * sp, 100 + Math.random() * 40, GOLD, { g: 0.06, drag: 0.958, crackle: true, w: 1.8 });
      else spark(r.x, r.y, Math.cos(a) * sp, Math.sin(a) * sp, 55 + Math.random() * 30, Math.random() < 0.8 ? r.c : GOLD, { tail: type === 'chrys' });
    }
  };
  // clay diyas along the bottom edge
  const nd = W < 600 ? 3 : 5;
  const diyas = Array.from({ length: nd }, (_, i) => ({ x: W * (i + 0.5) / nd + (Math.random() - 0.5) * 20, ph: Math.random() * 10 }));
  const drawDiya = (d, t, a) => {
    const s = W < 600 ? 0.8 : 1;
    tx.save(); tx.translate(d.x, H - 14); tx.scale(s, s); tx.globalAlpha = a;
    const fl = 1 + 0.16 * Math.sin(t * 11 + d.ph) + 0.09 * Math.sin(t * 27 + d.ph * 3) + (Math.random() - 0.5) * 0.08;
    const sway = Math.sin(t * 5 + d.ph) * 2 + Math.sin(t * 13 + d.ph) * 0.8;
    tx.globalCompositeOperation = 'lighter';
    const glow = tx.createRadialGradient(26, -26, 0, 26, -26, 70 * fl);
    glow.addColorStop(0, 'rgba(255, 180, 70, .45)'); glow.addColorStop(1, 'rgba(255, 140, 40, 0)');
    tx.fillStyle = glow; tx.beginPath(); tx.arc(26, -26, 70 * fl, 0, Math.PI * 2); tx.fill();
    tx.globalCompositeOperation = 'source-over';
    // terracotta bowl with a gold rim and dots
    const bowl = tx.createLinearGradient(0, -18, 0, 4);
    bowl.addColorStop(0, '#c2602d'); bowl.addColorStop(0.6, '#8f3b17'); bowl.addColorStop(1, '#5e230c');
    tx.fillStyle = bowl;
    tx.beginPath(); tx.moveTo(-30, -14); tx.quadraticCurveTo(-26, 4, 0, 4); tx.quadraticCurveTo(26, 4, 34, -16); tx.quadraticCurveTo(10, -10, -30, -14); tx.fill();
    tx.strokeStyle = '#f2c46d'; tx.lineWidth = 1.6; tx.beginPath(); tx.moveTo(-30, -14); tx.quadraticCurveTo(10, -10, 34, -16); tx.stroke();
    tx.fillStyle = '#f2c46d';
    for (let j = -2; j <= 2; j++) { tx.beginPath(); tx.arc(j * 8, -5 + Math.abs(j) * 0.6, 1.4, 0, Math.PI * 2); tx.fill(); }
    // flickering flame at the spout
    const fx = 26, fy = -16, fh = 24 * fl;
    const fg = tx.createRadialGradient(fx + sway * 0.3, fy - fh * 0.3, 1, fx + sway * 0.3, fy - fh * 0.35, fh * 0.6);
    fg.addColorStop(0, '#fffbe6'); fg.addColorStop(0.35, '#ffe07a'); fg.addColorStop(0.7, '#ff9a2e'); fg.addColorStop(1, 'rgba(255, 90, 20, 0)');
    tx.fillStyle = fg;
    tx.beginPath(); tx.moveTo(fx - 5, fy);
    tx.quadraticCurveTo(fx - 7, fy - fh * 0.45, fx + sway, fy - fh);
    tx.quadraticCurveTo(fx + 7, fy - fh * 0.45, fx + 5, fy);
    tx.quadraticCurveTo(fx, fy + 3, fx - 5, fy); tx.fill();
    tx.restore();
  };
  const RUN = 5000, t0 = performance.now(); // about 5 seconds
  let last = t0;
  (function tick(now) {
    now = now || performance.now();
    const t = now - t0, k = Math.min(3, Math.max(0, now - last) / 16.7); last = now;
    if (t < 150 && !rockets.length && !sparks.length) { launch(); launch(); }
    else if (t < RUN - 1500 && Math.random() < 0.045 * k) launch();
    // trails: fade what is already there, then add light on top
    ctx.globalCompositeOperation = 'destination-out';
    ctx.fillStyle = 'rgba(0,0,0,' + Math.min(0.5, 0.2 * k) + ')';
    ctx.fillRect(0, 0, W, H);
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    for (let i = rockets.length - 1; i >= 0; i--) {
      const r = rockets[i];
      r.x += r.vx * k; r.y += r.vy * k; r.vy *= Math.pow(0.992, k);
      ctx.drawImage(sprite[GOLD], r.x - 9, r.y - 9, 18, 18);
      for (let e = 0; e < 2; e++) spark(r.x, r.y + 4, (Math.random() - 0.5) * 0.8, 0.6 + Math.random(), 18 + Math.random() * 14, GOLD, { w: 1.2, g: 0.04 });
      if (r.y <= r.top || r.vy > -2.5) { burst(r); rockets.splice(i, 1); }
    }
    for (let i = sparks.length - 1; i >= 0; i--) {
      const p = sparks[i];
      p.px = p.x; p.py = p.y;
      p.vx *= Math.pow(p.drag, k); p.vy = p.vy * Math.pow(p.drag, k) + p.g * k;
      p.x += p.vx * k; p.y += p.vy * k; p.life -= k;
      let a = Math.max(0, p.life / p.max);
      if (p.crackle && p.life < 30) {
        a = Math.random() < 0.5 ? 1 : 0.1;
        if (Math.random() < 0.03 * k) spark(p.x, p.y, (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2, 10, WHITE, { w: 1, g: 0 });
      }
      if (p.tail && Math.random() < 0.3 * k) spark(p.x, p.y, 0, 0.3, 14, GOLD, { w: 1, g: 0.02 });
      ctx.globalAlpha = a;
      ctx.strokeStyle = p.c; ctx.lineWidth = p.w;
      ctx.beginPath(); ctx.moveTo(p.px, p.py); ctx.lineTo(p.x, p.y); ctx.stroke();
      const sz = 5 + p.w * 3 * a;
      ctx.drawImage(sprite[p.c], p.x - sz / 2, p.y - sz / 2, sz, sz);
      if (p.life <= 0) sparks.splice(i, 1);
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    // burst flashes and diyas, redrawn fresh each frame
    tx.clearRect(0, 0, W, H);
    tx.globalCompositeOperation = 'lighter';
    for (let i = flashes.length - 1; i >= 0; i--) {
      const f = flashes[i], a = Math.max(0, f.life / 12), rad = 90 * (1.4 - a);
      const g = tx.createRadialGradient(f.x, f.y, 0, f.x, f.y, rad);
      g.addColorStop(0, 'rgba(255, 255, 240, ' + 0.8 * a + ')'); g.addColorStop(0.3, f.c + Math.round(0x66 * a).toString(16).padStart(2, '0')); g.addColorStop(1, f.c + '00');
      tx.fillStyle = g; tx.beginPath(); tx.arc(f.x, f.y, rad, 0, Math.PI * 2); tx.fill();
      f.life -= k;
      if (f.life <= 0) flashes.splice(i, 1);
    }
    tx.globalCompositeOperation = 'source-over';
    diyas.forEach(d => drawDiya(d, t / 1000, Math.min(1, t / 600)));
    if ((t < RUN || sparks.length) && t < RUN + 3000) requestAnimationFrame(tick);
    else end();
  })();
  function end() { cv.style.opacity = top.style.opacity = 0; setTimeout(() => { cv.remove(); top.remove(); }, 900); }
  setTimeout(end, RUN + 3500); // in case frames stall (background tab), never leave the veil up
})();
