// Vercel function for the Sai Clicks photos: every /api/sai/* request is rewritten here (see vercel.json)
const { neon } = require('@neondatabase/serverless');
const { handle, connect } = require('./_lib/nck-api');

if (process.env.DATABASE_URL) connect(neon(process.env.DATABASE_URL));
module.exports = (req, res) => handle(req, res, 'sai');
