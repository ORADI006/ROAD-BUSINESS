const { json, db } = require('../../lib/server-auth');
module.exports = async (req, res) => {
  if (req.method !== 'GET') return json(res, 405, { error: 'Méthode non autorisée.' });
  try {
    const rows = await db('rb_admins?select=id&limit=1');
    return json(res, 200, { setupRequired: !rows || rows.length === 0 });
  } catch (error) { return json(res, 503, { error: 'Le service de configuration est momentanément indisponible.' }); }
};
