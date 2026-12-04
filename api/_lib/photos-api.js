// Photos for Sai Clicks (sai) and GK Signature (gk). Login, sessions and photo storage come from nck-api.js,
// which passes them in as `kit`. Both brands share the sai_photos table; every query is limited to one site.
// In GALLERIES, photos can be added, moved and deleted. Other sections are fixed places: their photo can only be changed.
const crypto = require('crypto');
const SEED = { sai: require('./sai-photos.json'), gk: require('./gk-photos.json') };
const GALLERIES = { sai: ['portfolio', 'work'], gk: ['gallery'] };

const ready = {};
function init({ sql, kvGet, kvSet, site }) {
  ready[site] ??= (async () => {
    const version = await kvGet(site + '-schema');
    if (version === 2) return;
    await sql`CREATE TABLE IF NOT EXISTS sai_photos (
      id text PRIMARY KEY, section text NOT NULL, position integer NOT NULL DEFAULT 0, image text NOT NULL,
      alt text NOT NULL DEFAULT '', caption text NOT NULL DEFAULT '', width integer NOT NULL, height integer NOT NULL)`;
    await sql`ALTER TABLE sai_photos ADD COLUMN IF NOT EXISTS site text NOT NULL DEFAULT 'sai'`;
    // first run only: start with the photos that were on the page
    if (!version) await sql`INSERT INTO sai_photos (site, id, section, position, image, alt, caption, width, height)
      SELECT ${site}, p->>'id', p->>'section', n, p->>'image', p->>'alt', p->>'caption', (p->>'width')::int, (p->>'height')::int
      FROM jsonb_array_elements(${JSON.stringify(SEED[site])}::jsonb) WITH ORDINALITY AS s(p, n) ON CONFLICT (id) DO NOTHING`;
    await kvSet(site + '-schema', 2);
  })().catch(e => { ready[site] = null; throw e; });
  return ready[site];
}
const photos = ({ sql, site }) => sql`SELECT id, section, image, alt, caption, width, height FROM sai_photos WHERE site = ${site} ORDER BY position, id`;

const side = v => Math.min(10000, Math.max(1, Math.round(Number(v)) || 1));
async function admin({ site, sql, readBody, clean, saveImage, removeImage }, req, path) {
  const route = `${req.method} ${path}`;
  if (route === 'POST /api/photos') {
    const b = await readBody(req);
    if (!GALLERIES[site].includes(b.section)) return { error: 'Unknown gallery' };
    const image = await saveImage(b.imageData, site);
    if (!image) return { error: 'Could not read that photo' };
    const id = 's' + Date.now().toString(36) + crypto.randomBytes(4).toString('hex'), caption = clean(b.caption, 80);
    const r = await sql`INSERT INTO sai_photos (site, id, section, position, image, alt, caption, width, height)
      SELECT ${site}, ${id}, ${b.section}, COALESCE(MIN(position), 0) - 1, ${image}, ${caption}, ${caption}, ${side(b.width)}::int, ${side(b.height)}::int
      FROM sai_photos WHERE site = ${site} AND section = ${b.section} RETURNING id, section, image, alt, caption, width, height`;
    return r[0];
  }
  if (route === 'PUT /api/photos-order') {
    const b = await readBody(req), ids = (Array.isArray(b.ids) ? b.ids : []).map(String);
    if (ids.length) await sql`UPDATE sai_photos p SET position = o.ord FROM unnest(${ids}::text[]) WITH ORDINALITY AS o(id, ord) WHERE p.id = o.id AND p.site = ${site}`;
    return { ok: true };
  }
  const m = /^\/api\/photos\/([\w-]+)$/.exec(path);
  const old = m && (await sql`SELECT * FROM sai_photos WHERE id = ${m[1]} AND site = ${site}`)[0];
  if (!old) return null;
  if (req.method === 'PUT') {
    const b = await readBody(req);
    const p = { image: old.image, alt: old.alt, caption: old.caption, width: old.width, height: old.height };
    if (b.caption !== undefined) p.caption = p.alt = clean(b.caption, 80);
    if (b.imageData) {
      p.image = await saveImage(b.imageData, site);
      if (!p.image) return { error: 'Could not read that photo' };
      Object.assign(p, { width: side(b.width), height: side(b.height), alt: p.caption });
    }
    const r = await sql`UPDATE sai_photos SET image = ${p.image}, alt = ${p.alt}, caption = ${p.caption}, width = ${p.width}, height = ${p.height}
      WHERE id = ${old.id} RETURNING id, section, image, alt, caption, width, height`;
    if (p.image !== old.image) await removeImage(old.image);
    return r[0];
  }
  if (req.method === 'DELETE') {
    if (!GALLERIES[site].includes(old.section)) return { error: 'This photo can be changed, but not deleted' };
    await sql`DELETE FROM sai_photos WHERE id = ${old.id}`;
    await removeImage(old.image);
    return { ok: true };
  }
  return null;
}

module.exports = { init, photos, admin };
