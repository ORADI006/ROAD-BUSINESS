const { json, db, clearSessionCookie, requireOrigin, crypto } = require('../../lib/server-auth');
const { cookies } = require('../../lib/server-auth');
module.exports = async (req, res) => {
  if (req.method !== 'POST') return json(res, 405, { error: 'Méthode non autorisée.' });
  if (!requireOrigin(req, res)) return;
  try {
    const token = cookies(req).rb_admin_session;
    if (token) {
      const hash = crypto.createHash('sha256').update(token).digest('hex');
      await db('rb_admin_sessions?token_hash=eq.' + hash, { method: 'DELETE' });
    }
    clearSessionCookie(res); return json(res, 200, { ok: true });
  } catch (error) { clearSessionCookie(res); return json(res, 200, { ok: true }); }
};
