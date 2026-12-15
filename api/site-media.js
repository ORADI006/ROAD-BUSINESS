const { json, db } = require('../lib/server-auth');

module.exports = async (req, res) => {
  if (req.method !== 'GET') return json(res, 405, { error: 'Méthode non autorisée.' });
  try {
    const rows = await db('site_media?select=slot,public_url,updated_at&slot=not.is.null&order=slot.asc');
    const media = (rows || []).filter(row => row.slot && row.public_url);
    const version = media.map(row => row.updated_at || row.public_url).join('|');
    res.setHeader('Access-Control-Allow-Origin', 'https://roadbusiness.net');
    return json(res, 200, { media, version });
  } catch (error) {
    return json(res, 500, { error: error.message || 'Chargement des photos publiques impossible.' });
  }
};
