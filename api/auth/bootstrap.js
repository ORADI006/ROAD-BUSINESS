const { json, readBody, db, hashPassword, setSessionCookie, requireOrigin, crypto } = require('../../lib/server-auth');
module.exports = async (req, res) => {
  if (req.method !== 'POST') return json(res, 405, { error: 'Méthode non autorisée.' });
  if (!requireOrigin(req, res)) return;
  try {
    const { email, password, setupKey } = await readBody(req);
    const secret = process.env.RB_BOOTSTRAP_SECRET || '';
    if (!secret || typeof setupKey !== 'string' || setupKey.length !== secret.length || !crypto.timingSafeEqual(Buffer.from(setupKey), Buffer.from(secret))) return json(res, 403, { error: 'Clé de première configuration incorrecte.' });
    if (typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || typeof password !== 'string' || password.length < 12 || password.length > 200) return json(res, 400, { error: 'Adresse e-mail invalide ou mot de passe trop court (12 caractères minimum).' });
    const existing = await db('rb_admins?select=id&limit=1');
    if (existing && existing.length) return json(res, 409, { error: 'Le compte Super Admin existe déjà. Utilisez la connexion.' });
    const credentials = await hashPassword(password);
    const created = await db('rb_admins', { method: 'POST', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ email: email.trim().toLowerCase(), password_hash: credentials.hash, password_salt: credentials.salt, role: 'super_admin', is_active: true }) });
    const admin = created[0];
    const token = crypto.randomBytes(32).toString('base64url');
    const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
    const expires = new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString();
    await db('rb_admin_sessions', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ token_hash: tokenHash, admin_id: admin.id, expires_at: expires }) });
    setSessionCookie(res, token, 8 * 60 * 60);
    return json(res, 201, { admin: { id: admin.id, email: admin.email, role: admin.role } });
  } catch (error) { return json(res, 500, { error: error.message || 'Initialisation impossible.' }); }
};
