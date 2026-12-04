// Sai Clicks photos. Login, sessions and photo storage come from nck-api.js, which passes them in as `kit`.
// "portfolio" and "work" are galleries: photos can be added, moved and deleted.
// "hero", "service" and "combo" are fixed places on the page: their photo can only be changed.
const crypto = require('crypto');
const SEED = require('./sai-photos.json');
const GALLERIES = ['portfolio', 'work'];

let ready;
function init({ sql, kvGet, kvSet }) {
  ready ??= (async () => {
    if (await kvGet('sai-schema')) return;
    await sql`CREATE TABLE IF NOT EXISTS sai_photos (
      id text PRIMARY KEY, section text NOT NULL, position integer NOT NULL DEFAULT 0, image text NOT NULL,
      alt text NOT NULL DEFAULT '', caption text NOT NULL DEFAULT '', width integer NOT NULL, height integer NOT NULL)`;
    // first run only: start with the photos that were on the page
    await sql`INSERT INTO sai_photos (id, section, position, image, alt, caption, width, height)
      SELECT p->>'id', p->>'section', n, p->>'image', p->>'alt', p->>'caption', (p->>'width')::int, (p->>'height')::int
      FROM jsonb_array_elements(${JSON.stringify(SEED)}::jsonb) WITH ORDINALITY AS s(p, n) ON CONFLICT (id) DO NOTHING`;
    await kvSet('sai-schema', 1);
  })().catch(e => { ready = null; throw e; });
  return ready;
}
const photos = ({ sql }) => sql`SELECT id, section, image, alt, caption, width, height FROM sai_photos ORDER BY position, id`;

const side = v => Math.min(10000, Math.max(1, Math.round(Number(v)) || 1));
async function admin({ sql, readBody, clean, saveImage, removeImage }, req, path) {
  const route = `${req.method} ${path}`;
  if (route === 'POST /api/photos') {
    const b = await readBody(req);
    if (!GALLERIES.includes(b.section)) return { error: 'Unknown gallery' };
    const image = await saveImage(b.imageData, 'sai');
    if (!image) return { error: 'Could not read that photo' };
    const id = 's' + Date.now().toString(36) + crypto.randomBytes(4).toString('hex'), caption = clean(b.caption, 80);
    const r = await sql`INSERT INTO sai_photos (id, section, position, image, alt, caption, width, height)
      SELECT ${id}, ${b.section}, COALESCE(MIN(position), 0) - 1, ${image}, ${caption}, ${caption}, ${side(b.width)}::int, ${side(b.height)}::int
      FROM sai_photos WHERE section = ${b.section} RETURNING id, section, image, alt, caption, width, height`;
    return r[0];
  }
  if (route === 'PUT /api/photos-order') {
    const b = await readBody(req), ids = (Array.isArray(b.ids) ? b.ids : []).map(String);
    if (ids.length) await sql`UPDATE sai_photos p SET position = o.ord FROM unnest(${ids}::text[]) WITH ORDINALITY AS o(id, ord) WHERE p.id = o.id`;
    return { ok: true };
  }
  const m = /^\/api\/photos\/([\w-]+)$/.exec(path);
  const old = m && (await sql`SELECT * FROM sai_photos WHERE id = ${m[1]}`)[0];
  if (!old) return null;
  if (req.method === 'PUT') {
    const b = await readBody(req);
    const p = { image: old.image, alt: old.alt, caption: old.caption, width: old.width, height: old.height };
    if (b.caption !== undefined) p.caption = p.alt = clean(b.caption, 80);
    if (b.imageData) {
      p.image = await saveImage(b.imageData, 'sai');
      if (!p.image) return { error: 'Could not read that photo' };
      Object.assign(p, { width: side(b.width), height: side(b.height), alt: p.caption });
    }
    const r = await sql`UPDATE sai_photos SET image = ${p.image}, alt = ${p.alt}, caption = ${p.caption}, width = ${p.width}, height = ${p.height}
      WHERE id = ${old.id} RETURNING id, section, image, alt, caption, width, height`;
    if (p.image !== old.image) await removeImage(old.image);
    return r[0];
  }
  if (req.method === 'DELETE') {
    if (!GALLERIES.includes(old.section)) return { error: 'This photo can be changed, but not deleted' };
    await sql`DELETE FROM sai_photos WHERE id = ${old.id}`;
    await removeImage(old.image);
    return { ok: true };
  }
  return null;
}

module.exports = { init, photos, admin };
