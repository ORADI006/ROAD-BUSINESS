const { json, readBody, db, requireAdmin, requireOrigin } = require('../lib/server-auth');

const DAYS = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'];
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

function validateHours(value) {
  if (!Array.isArray(value) || value.length !== 7) return null;
  const normalized = [];
  for (let i = 0; i < DAYS.length; i++) {
    const item = value[i];
    if (!item || item.day !== DAYS[i] || typeof item.closed !== 'boolean') return null;
    if (typeof item.open !== 'string' || !TIME.test(item.open)) return null;
    if (typeof item.close !== 'string' || !TIME.test(item.close)) return null;
    if (!item.closed && item.open >= item.close) return null;
    normalized.push({ day: DAYS[i], closed: item.closed, open: item.open, close: item.close });
  }
  return normalized;
}

module.exports = async (req, res) => {
  try {
    if (req.method === 'GET') {
      const rows = await db('site_settings?select=value&key=eq.opening_hours&limit=1');
      return json(res, 200, { hours: rows?.[0]?.value || [] });
    }

    if (req.method !== 'PUT') return json(res, 405, { error: 'Méthode non autorisée.' });
    const admin = await requireAdmin(req, res);
    if (!admin) return;
    if (admin.role !== 'super_admin') return json(res, 403, { error: 'Seul le Super Admin peut modifier les coordonnées et horaires publics.' });
    if (!requireOrigin(req, res)) return;

    const body = await readBody(req);
    const hours = validateHours(body.hours);
    if (!hours) return json(res, 400, { error: 'Vérifiez les jours et les heures. L’heure de fermeture doit être après l’ouverture.' });

    const rows = await db('site_settings?key=eq.opening_hours', {
      method: 'PATCH',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify({ value: hours, updated_at: new Date().toISOString() })
    });
    if (!rows?.length) return json(res, 404, { error: 'Configuration des horaires introuvable.' });
    return json(res, 200, { hours: rows[0].value, ok: true });
  } catch (error) {
    return json(res, 500, { error: error.message || 'Enregistrement des horaires impossible.' });
  }
};
