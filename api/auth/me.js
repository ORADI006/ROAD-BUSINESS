const { json, requireAdmin } = require('../../lib/server-auth');
module.exports = async (req, res) => {
  try {
    if (req.method !== 'GET') return json(res, 405, { error: 'Méthode non autorisée.' });
    const admin = await requireAdmin(req, res);
    if (admin) return json(res, 200, { admin: { id: admin.id, email: admin.email, role: admin.role, permissions: admin.permissions || [] } });
  } catch (error) { return json(res, 500, { error: error.message || 'Session indisponible.' }); }
};
