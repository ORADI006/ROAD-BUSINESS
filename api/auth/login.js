const { json, readBody, db, verifyPassword, setSessionCookie, requireOrigin, crypto } = require('../../lib/server-auth');
module.exports = async (req, res) => {
  if (req.method !== 'POST') return json(res, 405, { error: 'Méthode non autorisée.' });
  if (!requireOrigin(req, res)) return;
  try {
    const { email, password } = await readBody(req);
    if (typeof email !== 'string' || typeof password !== 'string' || password.length > 200) return json(res, 400, { error: 'Identifiants invalides.' });
    const normalizedEmail = email.trim().toLowerCase();
    const ip = String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'unknown').split(',')[0].trim();
    const identifier = crypto.createHash('sha256').update(normalizedEmail + '|' + ip).digest('hex');
    const since = encodeURIComponent(new Date(Date.now() - 15 * 60 * 1000).toISOString());
    const attempts = await db('rb_auth_attempts?select=id&identifier=eq.' + identifier + '&created_at=gte.' + since);
    if ((attempts || []).length >= 8) return json(res, 429, { error: 'Trop de tentatives. Réessayez dans 15 minutes.' });
    const rows = await db('rb_admins?select=id,email,password_hash,password_salt,role,is_active,permissions&email=eq.' + encodeURIComponent(normalizedEmail) + '&limit=1');
    const admin = rows && rows[0];
    if (!admin || !admin.is_active || !(await verifyPassword(password, admin.password_salt, admin.password_hash))) {
      await db('rb_auth_attempts', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ identifier }) });
      return json(res, 401, { error: 'E-mail ou mot de passe incorrect.' });
    }
    await db('rb_auth_attempts?identifier=eq.' + identifier, { method: 'DELETE' });
    const token = crypto.randomBytes(32).toString('base64url');
    const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
    const expires = new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString();
    await db('rb_admin_sessions', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ token_hash: tokenHash, admin_id: admin.id, expires_at: expires }) });
    setSessionCookie(res, token, 8 * 60 * 60);
    return json(res, 200, { admin: { id: admin.id, email: admin.email, role: admin.role, permissions: admin.permissions || [] } });
  } catch (error) { return json(res, 500, { error: error.message || 'Connexion impossible.' }); }
};
