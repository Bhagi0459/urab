// The embroidery hoop at the top of the shop: a lotus is stitched on cloth, thread by thread,
// then the name the customer types. Everything is drawn on one canvas in a 500 x 530 space.
(() => {
  const cv = document.getElementById('hoop'), input = document.getElementById('hoopName');
  const needle = document.getElementById('needle'), ctx = cv.getContext('2d');
  const W = 500, H = 530, CX = 250, CY = 282, R = 208;
  const DEFAULT = 'నా చేతి కళ', FONT = '"Baloo Tammudu 2", "Poppins", sans-serif';
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const scale = Math.min(devicePixelRatio || 1, 2);
  cv.width = W * scale;
  cv.height = H * scale;
  ctx.scale(scale, scale);
  ctx.lineCap = 'round';

  // ---------- wood, screw and cloth ----------
  function ring(r, width, light, dark) {
    const g = ctx.createLinearGradient(CX - r, CY - r, CX + r, CY + r);
    g.addColorStop(0, light); g.addColorStop(.5, dark); g.addColorStop(1, light);
    ctx.strokeStyle = g; ctx.lineWidth = width;
    ctx.beginPath(); ctx.arc(CX, CY, r, 0, 7); ctx.stroke();
  }
  function base() {
    ctx.clearRect(0, 0, W, H);
    ctx.save();
    ctx.shadowColor = 'rgba(122, 53, 32, .28)'; ctx.shadowBlur = 26 * scale; ctx.shadowOffsetY = 12 * scale;
    ctx.fillStyle = '#fffdf8';
    ctx.beginPath(); ctx.arc(CX, CY, R + 20, 0, 7); ctx.fill();
    ctx.restore();
    ctx.save();
    ctx.beginPath(); ctx.arc(CX, CY, R, 0, 7); ctx.clip();
    ctx.strokeStyle = 'rgba(150, 120, 90, .13)'; ctx.lineWidth = .7;
    ctx.beginPath();
    for (let i = 0; i < W; i += 3.5) { ctx.moveTo(i, 60); ctx.lineTo(i, H); ctx.moveTo(0, i + 60); ctx.lineTo(W, i + 60); }
    ctx.stroke();
    ctx.restore();
    ring(R + 5, 11, '#d9a868', '#b97f42');
    ring(R + 17, 12, '#efc88d', '#d19a58');
    // brass screw that tightens the hoop
    const top = CY - R - 23;
    ctx.fillStyle = '#b98a3a'; ctx.fillRect(CX - 17, top - 13, 9, 25); ctx.fillRect(CX + 8, top - 13, 9, 25);
    ctx.fillStyle = '#e3bd6a'; ctx.fillRect(CX - 30, top - 7, 62, 7);
    ctx.fillStyle = '#b98a3a'; ctx.beginPath(); ctx.roundRect(CX + 27, top - 13, 15, 19, 4); ctx.fill();
  }

  // ---------- stitches: { x1, y1, x2, y2, c, w } or a pearl { x1, y1, pearl } ----------
  const mix = (a, b, t) => `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * t)).join()})`;
  function petal(out, bx, by, deg, len, wide, from, to, pearl) {
    const a = deg * Math.PI / 180, ux = Math.sin(a), uy = -Math.cos(a);
    for (let d = 2; d < len; d += 1.9) {
      const t = d / len, half = wide * Math.pow(Math.sin(Math.PI * Math.pow(t, .85)), .8);
      const tip = Math.min(len, d + half * .55);                     // stitches slant towards the tip
      for (const s of [-1, 1]) {
        const c = mix(from, to, Math.min(1, Math.max(0, t + (Math.random() - .5) * .3)));
        out.push({ x1: bx + ux * d, y1: by + uy * d, x2: bx + ux * tip - uy * half * s, y2: by + uy * tip + ux * half * s, c, w: 2.3 });
      }
    }
    if (pearl) out.push({ x1: bx + ux * (len + 3), y1: by + uy * (len + 3), pearl: true });
  }
  const flower = [];
  const BX = 250, BY = 288, LEAF = [[36, 92, 52], [96, 158, 84]], BACK = [[232, 92, 140], [168, 16, 78]], FRONT = [[250, 168, 192], [214, 40, 104]];
  [-106, 106].forEach(d => petal(flower, BX, BY - 4, d, 128, 19, ...LEAF));
  [[-80, 122, 21], [80, 122, 21], [-54, 140, 25], [54, 140, 25], [-27, 152, 27], [27, 152, 27], [0, 160, 28]].forEach(p => petal(flower, BX, BY, ...p, ...BACK, true));
  [[-66, 84, 19], [66, 84, 19], [-34, 98, 22], [34, 98, 22], [0, 106, 24]].forEach(p => petal(flower, BX, BY, ...p, ...FRONT, true));

  // Letters are filled with slanted satin stitches: draw the text, then keep the parts of each slanted line that fall on it.
  function letters(text) {
    const m = document.createElement('canvas');
    m.width = W; m.height = H;
    const x = m.getContext('2d', { willReadFrequently: true });
    let size = 82;
    do { size -= 2; x.font = `600 ${size}px ${FONT}`; } while (x.measureText(text).width > 310 && size > 20);
    x.textAlign = 'center';
    const box = x.measureText(text);                                  // centre the visible letters, Telugu or English
    x.fillText(text, CX, 392 + (box.actualBoundingBoxAscent - box.actualBoundingBoxDescent) / 2);
    const px = x.getImageData(0, 0, W, H).data, on = (a, b) => px[((b | 0) * W + (a | 0)) * 4 + 3] > 120;
    const out = [], ux = .5, uy = -.866;
    for (let s = 60; s < 720; s += 1.9) {
      let start = null;
      for (let k = 0; k <= 170; k++) {
        const a = s - 85 + k * ux, b = 452 + k * uy, hit = a >= 0 && a < W && on(a, b);
        if (hit && !start) start = [a, b];
        if (start && (!hit || k === 170)) {
          out.push({ x1: start[0], y1: start[1], x2: a, y2: b, c: mix([122, 53, 32], [181, 85, 47], Math.random() * .6), w: 2 });
          start = null;
        }
      }
    }
    return out;
  }

  function stitch(s) {
    if (s.pearl) {
      const g = ctx.createRadialGradient(s.x1 - 1.5, s.y1 - 1.5, .5, s.x1, s.y1, 5);
      g.addColorStop(0, '#fff'); g.addColorStop(1, '#d8c6ae');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(s.x1, s.y1, 4.6, 0, 7); ctx.fill();
      return;
    }
    const line = (c, w, o) => { ctx.strokeStyle = c; ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(s.x1 + o, s.y1 + o); ctx.lineTo(s.x2 + o, s.y2 + o); ctx.stroke(); };
    line('rgba(60, 20, 20, .22)', s.w, .8);
    line(s.c, s.w, 0);
    line('rgba(255, 255, 255, .2)', .6, -.4);
  }

  // ---------- sewing ----------
  let run = 0;
  function sew(list, ms, done) {
    const id = ++run;
    if (still) { list.forEach(stitch); return done?.(); }
    let i = 0, t0 = null, nx = null, ny;
    needle.style.opacity = 1;
    requestAnimationFrame(function tick(now) {
      if (id !== run) return;
      t0 ??= now;
      const upto = Math.min(list.length, Math.ceil(list.length * (now - t0) / ms));
      for (; i < upto; i++) stitch(list[i]);
      const s = list[i - 1];
      if (s) {
        nx = nx == null ? s.x1 : nx + (s.x1 - nx) * .25;
        ny = ny == null ? s.y1 : ny + (s.y1 - ny) * .25;
        needle.style.left = nx / W * 100 + '%';
        needle.style.top = ny / H * 100 + '%';
      }
      if (i < list.length) requestAnimationFrame(tick);
      else { needle.style.opacity = 0; done?.(); }
    });
  }
  const typed = () => input.value.trim().replace(/\s+/g, ' ');
  async function sewName() {
    const text = typed() || DEFAULT;
    await document.fonts.load(`600 60px ${FONT}`, text).catch(() => {});
    if (text !== (typed() || DEFAULT)) return;                        // typed on while the font was loading
    sew(letters(text), 1600);
  }
  function links() {
    const msg = typed()
      ? `Hi Naa Cheti Kala, I'd like a hand-embroidered lotus hoop with the name "${typed()}". The date I need it is: `
      : "Hi Naa Cheti Kala, I'd like a hand-embroidered lotus hoop. The name and date are: ";
    document.querySelectorAll('.hoop-order a').forEach(a => {
      a.dataset[a.dataset.ig ? 'ig' : 'chat'] = msg;
      a.dispatchEvent(new CustomEvent('chat:update', { bubbles: true }));
    });
  }
  let wait;
  input.addEventListener('input', () => {
    links();
    clearTimeout(wait);
    wait = setTimeout(() => { run++; base(); flower.forEach(stitch); sewName(); }, 350);
  });
  base();
  Promise.resolve(window.nckIntro).then(() => sew(flower, 3800, sewName));   // once the opening cloth parts
})();
