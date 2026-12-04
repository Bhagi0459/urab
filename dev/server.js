// Local test server: the whole site plus the Naa Cheti Kala admin, with a throwaway in-memory database.
// Run: cd dev && npm install && npm start  →  http://localhost:3000/naa-cheti-kala  (admin: /naa-cheti-kala/admin)
// It never connects to the live database. Everything resets when you stop it.
const http = require('http');
const fs = require('fs');
const path = require('path');
const { PGlite } = require('@electric-sql/pglite');

process.env.NCK_ADMIN_PASSWORD = 'local-test-only';
const { handle, connect } = require('../api/_lib/nck-api');
const db = new PGlite();
// --no-db shows what customers see when the database is down
if (!process.argv.includes('--no-db')) connect(async (strings, ...values) => (await db.sql(strings, ...values)).rows);

const ROOT = path.join(__dirname, '..');
const PORT = process.env.PORT || 3000;
const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml'
};

http.createServer((req, res) => {
  const { pathname } = new URL(req.url, 'http://x');
  const api = /^\/api\/(nck|sai|gk)\b/.exec(pathname);
  if (api) return handle(req, res, api[1]);
  const find = (root, url) => {
    const p = path.normalize(path.join(root, decodeURIComponent(url)));
    return [p, p + '.html', path.join(p, 'index.html')].find(f => f.startsWith(root + path.sep) && fs.existsSync(f) && fs.statSync(f).isFile());
  };
  // GK Signature is its own project; it shows here when its folder is next to this one
  const file = find(ROOT, pathname) || (pathname.startsWith('/gk-signature/') && find(path.join(ROOT, '..', 'gk-signature-website'), pathname.slice(13)));
  if (!file) { res.writeHead(404); return res.end('Not found'); }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
  fs.createReadStream(file).pipe(res);
}).listen(PORT, '127.0.0.1', () => console.log(`http://localhost:${PORT}/naa-cheti-kala`));
