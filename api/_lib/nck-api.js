// Naa Cheti Kala — shop and admin API (used by api/nck.js on Vercel and dev/server.js locally).
// Everything is stored in Postgres: products, photos, orders, expenses, contact details and the admin password.
// Table names start with nck_, so this can share a database with another site.
// Sai Clicks and GK Signature (photos-api.js) use the same login and photo code through /api/sai and /api/gk,
// each with its own password and cookie.
const crypto = require('crypto');
const SEED = require('../../naa-cheti-kala/products.json');
const photos = require('./photos-api');

let sql = null;
const connect = client => { sql = client; };
// admin login ends after 30 minutes without any admin request (each request renews it)
const SESSION_MS = 1000 * 60 * 30;

const reverse = s => [...s].reverse().join('');
// The WhatsApp number is written backwards here and in the public API, so it never appears as plain text.
const DEFAULT_SETTINGS = {
  whatsapp: reverse('525770193919'), instagram: 'naa_cheti_kala', email: 'support@urab.in', announcement: '', crackers: ''
};
const publicSettings = ({ whatsapp, ...s }) => ({ ...s, wa: reverse(whatsapp) });

// ---------- schema ----------
const SCHEMA = 1;
let ready;
function init() {
  ready ??= (async () => {
    await sql`CREATE TABLE IF NOT EXISTS nck_kv (key text PRIMARY KEY, value jsonb NOT NULL)`;
    if ((await kvGet('schema')) === SCHEMA) return;
    await sql`CREATE TABLE IF NOT EXISTS nck_products (
      id text PRIMARY KEY, position integer NOT NULL DEFAULT 0, name text NOT NULL, category text NOT NULL,
      price text NOT NULL DEFAULT '', price_value numeric(10,2), price_unit text NOT NULL DEFAULT 'pcs',
      description text NOT NULL DEFAULT '', image text NOT NULL DEFAULT '', featured boolean NOT NULL DEFAULT false,
      available boolean NOT NULL DEFAULT true, hidden boolean NOT NULL DEFAULT false)`;
    await sql`CREATE TABLE IF NOT EXISTS nck_images (id text PRIMARY KEY, mime text NOT NULL, b64 text NOT NULL, created_at timestamptz NOT NULL DEFAULT now())`;
    await sql`CREATE TABLE IF NOT EXISTS nck_orders (
      id text PRIMARY KEY, order_date date NOT NULL, delivery_date date, delivery_time text NOT NULL DEFAULT '',
      customer text NOT NULL DEFAULT '', phone text NOT NULL DEFAULT '', address text NOT NULL DEFAULT '',
      items text NOT NULL DEFAULT '', lines jsonb NOT NULL DEFAULT '[]'::jsonb, amount numeric(12,2) NOT NULL DEFAULT 0,
      channel text NOT NULL DEFAULT 'WhatsApp', status text NOT NULL DEFAULT 'Pending', notes text NOT NULL DEFAULT '',
      created_at timestamptz NOT NULL DEFAULT now())`;
    await sql`CREATE INDEX IF NOT EXISTS nck_orders_date_idx ON nck_orders (order_date)`;
    await sql`CREATE INDEX IF NOT EXISTS nck_orders_delivery_idx ON nck_orders (delivery_date)`;
    await sql`CREATE TABLE IF NOT EXISTS nck_expenses (
      id text PRIMARY KEY, exp_date date NOT NULL, category text NOT NULL DEFAULT 'Other',
      description text NOT NULL DEFAULT '', amount numeric(12,2) NOT NULL DEFAULT 0, created_at timestamptz NOT NULL DEFAULT now())`;
    await sql`CREATE INDEX IF NOT EXISTS nck_expenses_date_idx ON nck_expenses (exp_date)`;
    // first run only: start with the products that were on the website
    await sql`INSERT INTO nck_products (id, position, name, category, description, image, hidden)
      SELECT p->>'id', n, p->>'name', p->>'category', p->>'description', p->>'image', (p->>'hidden')::boolean
      FROM jsonb_array_elements(${JSON.stringify(SEED)}::jsonb) WITH ORDINALITY AS s(p, n) ON CONFLICT (id) DO NOTHING`;
    await kvSet('schema', SCHEMA);
  })().catch(e => { ready = null; throw e; });
  return ready;
}
async function kvGet(key) { const r = await sql`SELECT value FROM nck_kv WHERE key = ${key}`; return r[0]?.value ?? null; }
async function kvSet(key, value) {
  await sql`INSERT INTO nck_kv (key, value) VALUES (${key}, ${JSON.stringify(value)}::jsonb)
            ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`;
}
async function getSettings() { return { ...DEFAULT_SETTINGS, ...(await kvGet('settings') || {}) }; }
const rowToProduct = r => ({ id: r.id, name: r.name, category: r.category, price: r.price,
  priceValue: r.price_value == null ? null : Number(r.price_value), priceUnit: r.price_unit,
  description: r.description, image: r.image, featured: r.featured, available: r.available, hidden: r.hidden });
async function getProducts() { return (await sql`SELECT * FROM nck_products ORDER BY position, id`).map(rowToProduct); }

// ---------- auth (stateless signed cookie, works on serverless) ----------
const hashPassword = (pw, salt = crypto.randomBytes(16).toString('hex')) => ({ salt, hash: crypto.scryptSync(pw, salt, 64).toString('hex') });
// The first password comes from NCK_ADMIN_PASSWORD. There is no built-in one, because this code is public.
async function getAuth(site) {
  const key = site === 'nck' ? 'auth' : site + '-auth';
  const saved = await kvGet(key);
  if (saved) return saved;
  const first = process.env.NCK_ADMIN_PASSWORD || '';
  if (first.length < 8) throw Object.assign(new Error('Set NCK_ADMIN_PASSWORD (8 or more characters) in Vercel first'), { status: 503 });
  const a = { ...hashPassword(first), secret: crypto.randomBytes(32).toString('hex') };
  await sql`INSERT INTO nck_kv (key, value) VALUES (${key}, ${JSON.stringify(a)}::jsonb) ON CONFLICT (key) DO NOTHING`;
  return kvGet(key);
}
const sign = (data, a) => crypto.createHmac('sha256', a.secret + a.salt).update(data).digest('hex'); // password change ⇒ old sessions invalid
async function checkPassword(pw, site) {
  const a = await getAuth(site);
  return crypto.timingSafeEqual(crypto.scryptSync(String(pw || ''), a.salt, 64), Buffer.from(a.hash, 'hex'));
}
async function renewSession(req, res, site) {
  const exp = String(Date.now() + SESSION_MS);
  const token = `${exp}.${sign(exp, await getAuth(site))}`;
  res.setHeader('Set-Cookie', `${site}_admin=${token}; HttpOnly; SameSite=Strict; Path=/api/${site}; Max-Age=${SESSION_MS / 1000}${isHttps(req) ? '; Secure' : ''}`);
}
async function isAuthed(req, site) {
  const m = new RegExp(`(?:^|;\\s*)${site}_admin=(\\d+)\\.([a-f0-9]{64})`).exec(req.headers.cookie || '');
  if (!m || +m[1] < Date.now()) return false;
  const a = await getAuth(site);
  const good = sign(m[1], a);
  return crypto.timingSafeEqual(Buffer.from(good), Buffer.from(m[2]));
}
const isHttps = req => (req.headers['x-forwarded-proto'] || '').includes('https');

// ---------- helpers ----------
function send(res, status, body, headers = {}) {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...headers });
  res.end(JSON.stringify(body));
}
async function readBody(req, limit = 4 * 1024 * 1024) {
  if (req.body !== undefined && req.body !== null) {               // Vercel pre-parses JSON bodies
    if (typeof req.body === 'object' && !Buffer.isBuffer(req.body)) return req.body;
    return JSON.parse(String(req.body) || '{}');
  }
  const chunks = []; let size = 0;
  for await (const c of req) { size += c.length; if (size > limit) throw Object.assign(new Error('Photo too large'), { status: 413 }); chunks.push(c); }
  return JSON.parse(Buffer.concat(chunks).toString() || '{}');
}
const clean = (v, max = 600) => String(v ?? '').trim().slice(0, max);
async function saveImage(dataUrl, site = 'nck') {
  const m = /^data:(image\/(?:png|jpe?g|webp|gif));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl || '');
  if (!m) return null;
  const id = Date.now().toString(36) + crypto.randomBytes(5).toString('hex');
  await sql`INSERT INTO nck_images (id, mime, b64) VALUES (${id}, ${m[1]}, ${m[2]})`;
  return `/api/${site}/img/${id}`;
}
async function removeImage(url) {
  const m = /^\/api\/(?:nck|sai|gk)\/img\/([\w-]+)$/.exec(url || '');
  if (m) await sql`DELETE FROM nck_images WHERE id = ${m[1]}`;
}
// units used for product prices ("₹650", "₹900 / set") and order quantities ("2 set")
const UNITS = ['pcs', 'set', 'pair', 'box', 'dozen', 'pack'];
const inr = n => '₹' + Number(n).toLocaleString('en-IN', { maximumFractionDigits: 2, minimumFractionDigits: Number.isInteger(Number(n)) ? 0 : 2 });
const toMoney = v => { const n = Math.round(Number(v) * 100) / 100; return isFinite(n) && n > 0 && n <= 10000000 ? n : null; };
function sanitizeProduct(p, existing = {}) {
  const priceValue = toMoney(p.priceValue);
  const priceUnit = UNITS.includes(p.priceUnit) ? p.priceUnit : (existing.priceUnit || 'pcs');
  const price = priceValue ? inr(priceValue) + (priceUnit === 'pcs' ? '' : ` / ${priceUnit}`) : '';
  return {
    id: existing.id || 'p' + crypto.randomBytes(5).toString('hex'),
    name: clean(p.name, 120) || 'Untitled', category: clean(p.category, 80) || 'Gifts',
    price, priceValue, priceUnit,
    description: clean(p.description, 400),
    image: existing.image || '', featured: !!p.featured, available: p.available !== false, hidden: !!p.hidden
  };
}
async function upsertProduct(p, position) {
  await sql`INSERT INTO nck_products (id, position, name, category, price, price_value, price_unit, description, image, featured, available, hidden)
    VALUES (${p.id}, ${position}, ${p.name}, ${p.category}, ${p.price}, ${p.priceValue ?? null}, ${p.priceUnit || 'pcs'}, ${p.description}, ${p.image}, ${p.featured}, ${p.available}, ${!!p.hidden})
    ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, category = EXCLUDED.category, price = EXCLUDED.price,
      price_value = EXCLUDED.price_value, price_unit = EXCLUDED.price_unit,
      description = EXCLUDED.description, image = EXCLUDED.image, featured = EXCLUDED.featured, available = EXCLUDED.available, hidden = EXCLUDED.hidden`;
}

// ---------- orders ----------
// An order has one or more lines: [{ item, qty, unit, amount }]. orders.amount is the total,
// orders.items is a readable summary ("Birthday Hoop 1 pcs + Lotus Lamps 2 set").
const ORDER_STATUS = ['Pending', 'Delivered', 'Cancelled'];
const ORDER_CHANNEL = ['WhatsApp', 'Instagram', 'Phone call', 'Walk-in', 'Other'];
const EXPENSE_CATEGORY = ['Materials', 'Packaging', 'Courier', 'Tools', 'Marketing', 'Other'];
const isDate = s => /^\d{4}-\d{2}-\d{2}$/.test(s || '') && !isNaN(Date.parse(s + 'T00:00:00Z')) ? s : null;
const isMonth = s => /^\d{4}-\d{2}$/.test(s || '') ? s : null;
const isTime = s => /^([01]\d|2[0-3]):[0-5]\d$/.test(s || '') ? s : '';
const ymd = d => d == null ? '' : d instanceof Date
  ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  : String(d).slice(0, 10);
const qtyLabel = (q, u) => `${+Number(q).toFixed(2)} ${u}`;
const money2 = v => { const n = Math.round(Number(v) * 100) / 100; return isFinite(n) && n >= 0 && n <= 10000000 ? n : null; };

function rowToOrder(r) {
  return {
    id: r.id, date: ymd(r.order_date), deliveryDate: ymd(r.delivery_date), deliveryTime: r.delivery_time || '',
    customer: r.customer, phone: r.phone, address: r.address || '',
    lines: r.lines.map(l => ({ item: l.item, qty: Number(l.qty), unit: l.unit || 'pcs', amount: Number(l.amount) })),
    items: r.items, amount: Number(r.amount), channel: r.channel, status: r.status, notes: r.notes
  };
}
function cleanLine(l, i) {
  const item = clean(l?.item, 200);
  if (!item) return { error: `Item ${i + 1}: pick what was ordered` };
  const qty = Number(l.qty);
  if (!Number.isInteger(qty) || qty <= 0 || qty > 9999) return { error: `Item ${i + 1}: quantity should be a whole number like 1 or 12` };
  const unit = UNITS.includes(l.unit) ? l.unit : 'pcs';
  const amount = money2(l.amount);
  if (amount == null) return { error: `Item ${i + 1}: amount should be a number like 650` };
  return { item, qty, unit, amount };
}
function cleanOrder(b) {
  const date = isDate(b.date);
  if (!date) return { error: 'Pick a valid order date' };
  const raw = Array.isArray(b.lines) ? b.lines : [];
  if (!raw.length) return { error: 'Add at least one item' };
  if (raw.length > 30) return { error: 'Too many items in one order (max 30)' };
  const lines = [];
  for (let i = 0; i < raw.length; i++) { const l = cleanLine(raw[i], i); if (l.error) return l; lines.push(l); }
  const amount = Math.round(lines.reduce((s, l) => s + l.amount, 0) * 100) / 100;
  return {
    date, lines, amount,
    items: lines.map(l => `${l.item} ${qtyLabel(l.qty, l.unit)}`).join(' + ').slice(0, 1000),
    deliveryDate: isDate(b.deliveryDate) || null, deliveryTime: isTime(b.deliveryTime),
    customer: clean(b.customer, 80), phone: clean(b.phone, 20).replace(/[^\d+ ]/g, ''),
    address: clean(b.address, 400),
    channel: ORDER_CHANNEL.includes(b.channel) ? b.channel : 'Other',
    status: ORDER_STATUS.includes(b.status) ? b.status : 'Pending',
    notes: clean(b.notes, 300)
  };
}
async function saveOrder(o, id) {
  const lines = JSON.stringify(o.lines);
  if (!id) {
    await sql`INSERT INTO nck_orders (id, order_date, delivery_date, delivery_time, customer, phone, address, items, lines, amount, channel, status, notes)
      VALUES (${o.id}, ${o.date}, ${o.deliveryDate}, ${o.deliveryTime}, ${o.customer}, ${o.phone}, ${o.address}, ${o.items}, ${lines}::jsonb,
              ${o.amount}, ${o.channel}, ${o.status}, ${o.notes})`;
    return o.id;
  }
  const r = await sql`UPDATE nck_orders SET order_date = ${o.date}, delivery_date = ${o.deliveryDate}, delivery_time = ${o.deliveryTime},
      customer = ${o.customer}, phone = ${o.phone}, address = ${o.address}, items = ${o.items}, lines = ${lines}::jsonb,
      amount = ${o.amount}, channel = ${o.channel}, status = ${o.status}, notes = ${o.notes}
    WHERE id = ${id} RETURNING id`;
  return r[0]?.id || null;
}

async function orderStats(today) {
  const [daily, monthly, kpi, top, channels] = await Promise.all([
    sql`SELECT d::date::text AS day,
          COALESCE(SUM(o.amount) FILTER (WHERE o.status <> 'Cancelled'), 0)::float AS revenue,
          COUNT(o.id) FILTER (WHERE o.status <> 'Cancelled')::int AS orders
        FROM generate_series(${today}::date - 29, ${today}::date, interval '1 day') d
        LEFT JOIN nck_orders o ON o.order_date = d::date
        GROUP BY d ORDER BY d`,
    sql`SELECT to_char(m, 'YYYY-MM') AS month,
          COALESCE(SUM(o.amount) FILTER (WHERE o.status <> 'Cancelled'), 0)::float AS revenue,
          COUNT(o.id) FILTER (WHERE o.status <> 'Cancelled')::int AS orders
        FROM generate_series(date_trunc('month', ${today}::date) - interval '11 months', date_trunc('month', ${today}::date), interval '1 month') m
        LEFT JOIN nck_orders o ON date_trunc('month', o.order_date) = m
        GROUP BY m ORDER BY m`,
    sql`WITH t AS (SELECT ${today}::date AS d, date_trunc('month', ${today}::date)::date AS m0)
        SELECT
          COALESCE(SUM(amount) FILTER (WHERE order_date = t.d), 0)::float AS today_rev,
          COUNT(*) FILTER (WHERE order_date = t.d)::int AS today_orders,
          COALESCE(SUM(amount) FILTER (WHERE order_date BETWEEN t.m0 AND t.d), 0)::float AS month_rev,
          COUNT(*) FILTER (WHERE order_date BETWEEN t.m0 AND t.d)::int AS month_orders,
          COALESCE(SUM(amount) FILTER (WHERE order_date BETWEEN (t.m0 - interval '1 month')::date AND (t.d - interval '1 month')::date), 0)::float AS prev_period_rev,
          COUNT(*) FILTER (WHERE order_date BETWEEN (t.m0 - interval '1 month')::date AND (t.d - interval '1 month')::date)::int AS prev_period_orders,
          COALESCE(SUM(amount) FILTER (WHERE order_date >= (t.m0 - interval '1 month')::date AND order_date < t.m0), 0)::float AS last_month_rev
        FROM nck_orders, t WHERE status <> 'Cancelled'`,
    // best sellers come from the individual lines, so a hoop + lamps order counts for both
    sql`SELECT min(l->>'item') AS item, l->>'unit' AS unit, SUM((l->>'qty')::numeric)::float AS qty,
          SUM((l->>'amount')::numeric)::float AS revenue, COUNT(*)::int AS orders
        FROM nck_orders o, jsonb_array_elements(o.lines) l
        WHERE o.status <> 'Cancelled' AND o.order_date BETWEEN date_trunc('month', ${today}::date)::date AND ${today}::date
        GROUP BY lower(trim(l->>'item')), l->>'unit' ORDER BY revenue DESC, qty DESC LIMIT 6`,
    sql`SELECT channel, COUNT(*)::int AS orders, SUM(amount)::float AS revenue
        FROM nck_orders WHERE status <> 'Cancelled'
          AND order_date BETWEEN date_trunc('month', ${today}::date)::date AND ${today}::date
        GROUP BY channel ORDER BY orders DESC`
  ]);
  const [{ pending }] = await sql`SELECT COUNT(*)::int AS pending FROM nck_orders WHERE status = 'Pending'`;
  return { today, daily, monthly, top, channels, pending, kpi: kpi[0] || {} };
}

// Pending orders to deliver: overdue, today, the next 7 days, and ones with no delivery date yet
async function upcomingOrders(today) {
  const rows = await sql`SELECT * FROM nck_orders WHERE status = 'Pending'
      AND (delivery_date IS NULL OR delivery_date <= ${today}::date + 7)
    ORDER BY delivery_date NULLS LAST, NULLIF(delivery_time, '') NULLS LAST, created_at LIMIT 200`;
  return rows.map(rowToOrder);
}

// ---------- customers (built from orders: same phone = same customer; no phone → same name) ----------
async function customerList() {
  return sql`WITH c AS (
      SELECT CASE WHEN regexp_replace(phone, '\\D', '', 'g') <> '' THEN 'p:' || right(regexp_replace(phone, '\\D', '', 'g'), 10)
                  ELSE 'n:' || lower(trim(customer)) END AS key, *
      FROM nck_orders WHERE trim(customer) <> '' OR regexp_replace(phone, '\\D', '', 'g') <> '')
    SELECT key,
      (array_agg(customer ORDER BY order_date DESC, created_at DESC) FILTER (WHERE trim(customer) <> ''))[1] AS name,
      (array_agg(phone ORDER BY order_date DESC, created_at DESC) FILTER (WHERE phone <> ''))[1] AS phone,
      (array_agg(address ORDER BY order_date DESC, created_at DESC) FILTER (WHERE address <> ''))[1] AS address,
      COUNT(*) FILTER (WHERE status <> 'Cancelled')::int AS orders,
      COALESCE(SUM(amount) FILTER (WHERE status <> 'Cancelled'), 0)::float AS spent,
      MAX(order_date)::text AS last_order, MIN(order_date)::text AS first_order
    FROM c GROUP BY key ORDER BY spent DESC, last_order DESC LIMIT 1000`;
}
async function customerOrders(key) {
  const rows = await sql`SELECT * FROM nck_orders
    WHERE CASE WHEN regexp_replace(phone, '\\D', '', 'g') <> '' THEN 'p:' || right(regexp_replace(phone, '\\D', '', 'g'), 10)
               ELSE 'n:' || lower(trim(customer)) END = ${key}
    ORDER BY order_date DESC, created_at DESC LIMIT 200`;
  return rows.map(rowToOrder);
}

// ---------- expenses ----------
const rowToExpense = r => ({ id: r.id, date: ymd(r.exp_date), category: r.category, description: r.description, amount: Number(r.amount) });
function cleanExpense(b) {
  const date = isDate(b.date);
  if (!date) return { error: 'Pick a valid date' };
  const amount = money2(b.amount);
  if (amount == null || amount === 0) return { error: 'Amount should be a number like 450' };
  return {
    date, amount,
    category: EXPENSE_CATEGORY.includes(b.category) ? b.category : 'Other',
    description: clean(b.description, 200)
  };
}
async function expenseStats(today) {
  const [monthly, kpi, cats] = await Promise.all([
    sql`SELECT to_char(m, 'YYYY-MM') AS month,
          COALESCE((SELECT SUM(amount) FROM nck_orders o WHERE o.status <> 'Cancelled' AND date_trunc('month', o.order_date) = m), 0)::float AS sales,
          COALESCE((SELECT SUM(amount) FROM nck_expenses e WHERE date_trunc('month', e.exp_date) = m), 0)::float AS expenses
        FROM generate_series(date_trunc('month', ${today}::date) - interval '11 months', date_trunc('month', ${today}::date), interval '1 month') m
        ORDER BY m`,
    sql`WITH t AS (SELECT ${today}::date AS d, date_trunc('month', ${today}::date)::date AS m0)
        SELECT
          COALESCE((SELECT SUM(amount) FROM nck_orders, t WHERE status <> 'Cancelled' AND order_date BETWEEN t.m0 AND t.d), 0)::float AS sales,
          COALESCE((SELECT SUM(amount) FROM nck_expenses, t WHERE exp_date BETWEEN t.m0 AND t.d), 0)::float AS expenses,
          COALESCE((SELECT SUM(amount) FROM nck_orders, t WHERE status <> 'Cancelled' AND order_date >= (t.m0 - interval '1 month')::date AND order_date < t.m0), 0)::float AS last_sales,
          COALESCE((SELECT SUM(amount) FROM nck_expenses, t WHERE exp_date >= (t.m0 - interval '1 month')::date AND exp_date < t.m0), 0)::float AS last_expenses`,
    sql`SELECT category, SUM(amount)::float AS amount, COUNT(*)::int AS entries FROM nck_expenses
        WHERE exp_date BETWEEN date_trunc('month', ${today}::date)::date AND ${today}::date
        GROUP BY category ORDER BY amount DESC`
  ]);
  return { today, monthly: monthly.map(m => ({ ...m, profit: Math.round((m.sales - m.expenses) * 100) / 100 })), kpi: kpi[0] || {}, categories: cats };
}

// ---------- routes ----------
async function handle(req, res, site = 'nck') {
  try {
    if (!sql) throw Object.assign(new Error('The shop database is not connected yet'), { status: 503 });
    await init();
    const kit = { site, sql, kvGet, kvSet, readBody, clean, saveImage, removeImage };
    if (site !== 'nck') await photos.init(kit);
    // Vercel rewrites /api/nck/… to /api/nck?path=… (and /api/sai, /api/gk the same way); the local server passes the real path
    const url = new URL(req.url, 'http://x');
    const path = '/api/' + (url.pathname.replace(/^\/api\/(nck|sai|gk)(\.js)?\/?/, '') || url.searchParams.get('path') || '');
    const route = `${req.method} ${path}`;

    // open to other sites, because gksignature.vercel.app shows these photos too
    if (route === 'GET /api/site' && site !== 'nck') return send(res, 200, await photos.photos(kit), { 'Access-Control-Allow-Origin': '*' });
    if (route === 'GET /api/site') {
      const [settings, products] = await Promise.all([getSettings(), getProducts()]);
      return send(res, 200, { settings: publicSettings(settings), products: products.filter(p => !p.hidden) });
    }
    const img = /^\/api\/img\/([\w-]+)$/.exec(path);
    if (img && req.method === 'GET') {
      const r = await sql`SELECT mime, b64 FROM nck_images WHERE id = ${img[1]}`;
      if (!r[0]) return send(res, 404, { error: 'Not found' });
      res.writeHead(200, { 'Content-Type': r[0].mime, 'Cache-Control': 'public, max-age=31536000, s-maxage=31536000, immutable', 'X-Content-Type-Options': 'nosniff' });
      return res.end(Buffer.from(r[0].b64, 'base64'));
    }

    if (route === 'POST /api/login') {
      const ip = String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '').split(',')[0].trim();
      const key = (site === 'nck' ? '' : site + '-') + 'login:' + ip;
      const a = (await kvGet(key)) || { n: 0, t: 0 };
      if (a.n >= 5 && Date.now() - a.t < 5 * 60 * 1000) return send(res, 429, { error: 'Too many attempts. Try again in 5 minutes.' });
      const body = await readBody(req);
      if (!(await checkPassword(body.password, site))) {
        await kvSet(key, { n: (Date.now() - a.t < 5 * 60 * 1000 ? a.n : 0) + 1, t: Date.now() });
        return send(res, 401, { error: 'Wrong password' });
      }
      await sql`DELETE FROM nck_kv WHERE key = ${key}`;
      await renewSession(req, res, site);
      return send(res, 200, { ok: true });
    }
    if (route === 'POST /api/logout') return send(res, 200, { ok: true }, { 'Set-Cookie': `${site}_admin=; HttpOnly; SameSite=Strict; Path=/api/${site}; Max-Age=0` });
    if (route === 'GET /api/me') { const authed = await isAuthed(req, site); if (authed) await renewSession(req, res, site); return send(res, 200, { authed }); }

    // ----- admin only -----
    if (!(await isAuthed(req, site))) return send(res, 401, { error: 'Not logged in' });
    await renewSession(req, res, site);

    if (route === 'PUT /api/password') {
      const body = await readBody(req);
      if (!(await checkPassword(body.current, site))) return send(res, 401, { error: 'Current password is wrong' });
      if (String(body.next || '').length < 8) return send(res, 400, { error: 'New password must be at least 8 characters' });
      const a = await getAuth(site);
      await kvSet(site === 'nck' ? 'auth' : site + '-auth', { ...hashPassword(String(body.next)), secret: a.secret });
      return send(res, 200, { ok: true });
    }
    if (site !== 'nck') {
      const r = await photos.admin(kit, req, path);
      return r ? send(res, r.error ? 400 : 200, r) : send(res, 404, { error: 'Not found' });
    }

    if (route === 'GET /api/admin-data') {
      const [settings, products] = await Promise.all([getSettings(), getProducts()]);
      return send(res, 200, { settings, products });
    }
    if (route === 'PUT /api/settings') {
      const body = await readBody(req);
      const s = await getSettings();
      for (const k of Object.keys(DEFAULT_SETTINGS)) if (k in body) s[k] = clean(body[k], 800);
      s.whatsapp = s.whatsapp.replace(/\D/g, '');
      if (s.whatsapp.length === 10) s.whatsapp = '91' + s.whatsapp;
      s.instagram = s.instagram.replace(/^@/, '').replace(/[^\w.]/g, '');
      if (s.whatsapp && (s.whatsapp.length < 10 || s.whatsapp.length > 15))
        return send(res, 400, { error: 'WhatsApp number should be a 10-digit mobile number (or with country code, e.g. 919876543210)' });
      await kvSet('settings', s);
      return send(res, 200, s);
    }
    if (route === 'POST /api/products') {
      const body = await readBody(req);
      const p = sanitizeProduct(body);
      if (body.imageData) p.image = (await saveImage(body.imageData)) || '';
      const r = await sql`SELECT COALESCE(MIN(position), 0) - 1 AS pos FROM nck_products`;
      await upsertProduct(p, r[0].pos);
      return send(res, 200, p);
    }
    const pm = /^\/api\/products\/([\w-]+)$/.exec(path);
    if (pm) {
      const rows = await sql`SELECT * FROM nck_products WHERE id = ${pm[1]}`;
      if (!rows[0]) return send(res, 404, { error: 'Not found' });
      const old = rowToProduct(rows[0]);
      if (req.method === 'PUT') {
        const body = await readBody(req);
        const p = sanitizeProduct(body, old);
        if (body.imageData) { const im = await saveImage(body.imageData); if (im) { await removeImage(old.image); p.image = im; } }
        if (body.removeImage) { await removeImage(old.image); p.image = ''; }
        await upsertProduct(p, rows[0].position);
        return send(res, 200, p);
      }
      if (req.method === 'DELETE') {
        await removeImage(old.image);
        await sql`DELETE FROM nck_products WHERE id = ${old.id}`;
        return send(res, 200, { ok: true });
      }
    }
    if (route === 'PUT /api/products-order') {
      const body = await readBody(req);
      const ids = (Array.isArray(body.ids) ? body.ids : []).map(String);
      if (ids.length) await sql`UPDATE nck_products p SET position = o.ord FROM unnest(${ids}::text[]) WITH ORDINALITY AS o(id, ord) WHERE p.id = o.id`;
      return send(res, 200, { ok: true });
    }
    // ----- orders (admin only) -----
    // "today" always comes from the admin's own device, so days follow Indian time, not the server's UTC
    const todayParam = () => isDate(url.searchParams.get('today')) || new Date().toISOString().slice(0, 10);
    // list window: ?from=YYYY-MM-DD&to=YYYY-MM-DD (custom range), otherwise ?month=YYYY-MM (default: this month)
    const listRange = () => {
      let from = isDate(url.searchParams.get('from')), to = isDate(url.searchParams.get('to'));
      if (from && to) {
        if (from > to) [from, to] = [to, from];
        if (Date.parse(to) - Date.parse(from) > 3 * 366 * 864e5) return { error: 'Pick a range of 3 years or less' };
        return { from, to };
      }
      const month = isMonth(url.searchParams.get('month')) || new Date().toISOString().slice(0, 7);
      const [y, m] = month.split('-').map(Number);
      return { from: month + '-01', to: `${month}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, '0')}` };
    };
    if (route === 'GET /api/orders') {
      const r = listRange();
      if (r.error) return send(res, 400, { error: r.error });
      const rows = await sql`SELECT * FROM nck_orders WHERE order_date BETWEEN ${r.from}::date AND ${r.to}::date
        ORDER BY order_date DESC, created_at DESC`;
      return send(res, 200, rows.map(rowToOrder));
    }
    if (route === 'GET /api/orders/stats') return send(res, 200, await orderStats(todayParam()));
    if (route === 'GET /api/orders/upcoming') return send(res, 200, await upcomingOrders(todayParam()));
    if (route === 'POST /api/orders') {
      const o = cleanOrder(await readBody(req));
      if (o.error) return send(res, 400, { error: o.error });
      o.id = 'o' + Date.now().toString(36) + crypto.randomBytes(3).toString('hex');
      await saveOrder(o);
      return send(res, 200, o);
    }
    const os = /^\/api\/orders\/([\w-]+)\/status$/.exec(path);
    if (os && req.method === 'PUT') {
      const { status } = await readBody(req);
      if (!ORDER_STATUS.includes(status)) return send(res, 400, { error: 'Unknown status' });
      const r = await sql`UPDATE nck_orders SET status = ${status} WHERE id = ${os[1]} RETURNING id`;
      return r[0] ? send(res, 200, { ok: true }) : send(res, 404, { error: 'Order not found' });
    }
    const om = /^\/api\/orders\/([\w-]+)$/.exec(path);
    if (om && !['stats', 'upcoming'].includes(om[1])) {
      if (req.method === 'PUT') {
        const o = cleanOrder(await readBody(req));
        if (o.error) return send(res, 400, { error: o.error });
        return (await saveOrder(o, om[1])) ? send(res, 200, { ...o, id: om[1] }) : send(res, 404, { error: 'Order not found' });
      }
      if (req.method === 'DELETE') {
        await sql`DELETE FROM nck_orders WHERE id = ${om[1]}`;
        return send(res, 200, { ok: true });
      }
    }

    // ----- customers (admin only, built from orders) -----
    if (route === 'GET /api/customers') return send(res, 200, await customerList());
    if (route === 'GET /api/customers/orders') {
      const key = clean(url.searchParams.get('key'), 200);
      return key ? send(res, 200, await customerOrders(key)) : send(res, 400, { error: 'Missing customer' });
    }

    if (route === 'POST /api/customers/forget') {
      const key = clean((await readBody(req)).key, 200);
      if (!key) return send(res, 400, { error: 'Missing customer' });
      const r = await sql`UPDATE nck_orders SET customer = '', phone = '', address = ''
        WHERE CASE WHEN regexp_replace(phone, '\\D', '', 'g') <> '' THEN 'p:' || right(regexp_replace(phone, '\\D', '', 'g'), 10)
                   ELSE 'n:' || lower(trim(customer)) END = ${key} RETURNING id`;
      return send(res, 200, { ok: true, orders: r.length });
    }

    // ----- expenses (admin only) -----
    if (route === 'GET /api/expenses') {
      const r = listRange();
      if (r.error) return send(res, 400, { error: r.error });
      const rows = await sql`SELECT * FROM nck_expenses WHERE exp_date BETWEEN ${r.from}::date AND ${r.to}::date
        ORDER BY exp_date DESC, created_at DESC`;
      return send(res, 200, rows.map(rowToExpense));
    }
    if (route === 'GET /api/expenses/stats') return send(res, 200, await expenseStats(todayParam()));
    if (route === 'POST /api/expenses') {
      const body = await readBody(req);
      const raw = Array.isArray(body.entries) ? body.entries.map(x => ({ ...x, date: body.date })) : [body];
      if (!raw.length || raw.length > 50) return send(res, 400, { error: 'Add between 1 and 50 expenses' });
      const list = [];
      for (let i = 0; i < raw.length; i++) {          // check every row first, so it's all or nothing
        const e = cleanExpense(raw[i]);
        if (e.error) return send(res, 400, { error: raw.length > 1 ? `Row ${i + 1}: ${e.error}` : e.error });
        e.id = 'e' + Date.now().toString(36) + crypto.randomBytes(3).toString('hex') + i;
        list.push(e);
      }
      for (const e of list) await sql`INSERT INTO nck_expenses (id, exp_date, category, description, amount) VALUES (${e.id}, ${e.date}, ${e.category}, ${e.description}, ${e.amount})`;
      return send(res, 200, list.length === 1 ? list[0] : { ok: true, added: list.length });
    }
    const em = /^\/api\/expenses\/([\w-]+)$/.exec(path);
    if (em && em[1] !== 'stats') {
      if (req.method === 'PUT') {
        const e = cleanExpense(await readBody(req));
        if (e.error) return send(res, 400, { error: e.error });
        const r = await sql`UPDATE nck_expenses SET exp_date = ${e.date}, category = ${e.category}, description = ${e.description}, amount = ${e.amount}
          WHERE id = ${em[1]} RETURNING *`;
        return r[0] ? send(res, 200, rowToExpense(r[0])) : send(res, 404, { error: 'Expense not found' });
      }
      if (req.method === 'DELETE') {
        await sql`DELETE FROM nck_expenses WHERE id = ${em[1]}`;
        return send(res, 200, { ok: true });
      }
    }

    return send(res, 404, { error: 'Unknown API route' });
  } catch (e) {
    console.error(e);
    return send(res, e.status || (e instanceof SyntaxError ? 400 : 500), { error: e.status ? e.message : 'Server error — please try again' });
  }
}

module.exports = { handle, connect };
