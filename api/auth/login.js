const { json, readBody, db, verifyPassword, setSessionCookie, requireOrigin, crypto } = require('../../lib/server-auth');
module.exports = async (req, res) => {
  if (req.method !== 'POST') return json(res, 405, { error: 'Méthode non autorisée.' });
  if (!requireOrigin(req, res)) return;
  try {
    const { email, password } = await readBody(req);
    if (typeof email !== 'string' || typeof password !== 'string' || password.length > 200) return json(res, 400, { error: 'Identifiants invalides.' });
    const rows = await db('rb_admins?select=id,email,password_hash,password_salt,role,is_active&email=eq.' + encodeURIComponent(email.trim().toLowerCase()) + '&limit=1');
    const admin = rows && rows[0];
    if (!admin || !admin.is_active || !(await verifyPassword(password, admin.password_salt, admin.password_hash))) return json(res, 401, { error: 'E-mail ou mot de passe incorrect.' });
    const token = crypto.randomBytes(32).toString('base64url');
    const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
    const expires = new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString();
    await db('rb_admin_sessions', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ token_hash: tokenHash, admin_id: admin.id, expires_at: expires }) });
    setSessionCookie(res, token, 8 * 60 * 60);
    return json(res, 200, { admin: { id: admin.id, email: admin.email, role: admin.role } });
  } catch (error) { return json(res, 500, { error: error.message || 'Connexion impossible.' }); }
};
