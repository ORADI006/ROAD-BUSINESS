const { json, readBody, db, hashPassword, requireAdmin, requireOrigin, crypto } = require('../lib/server-auth');
module.exports = async (req, res) => {
  try {
    const actor = await requireAdmin(req, res); if (!actor) return;
    if (req.method === 'GET') {
      if (actor.role !== 'super_admin') return json(res, 403, { error: 'Réservé au Super Admin.' });
      const rows = await db('rb_admins?select=id,email,role,is_active,permissions,created_at&order=created_at.desc');
      return json(res, 200, { admins: rows || [] });
    }
    if (!requireOrigin(req, res)) return;
    if (actor.role !== 'super_admin') return json(res, 403, { error: 'Seul le Super Admin peut gérer les comptes.' });
    if (req.method === 'POST') {
      const { email } = await readBody(req);
      if (typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return json(res, 400, { error: 'Adresse e-mail invalide.' });
      const temporaryPassword = crypto.randomBytes(12).toString('base64url');
      const credentials = await hashPassword(temporaryPassword);
      const created = await db('rb_admins', { method: 'POST', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ email: email.trim().toLowerCase(), password_hash: credentials.hash, password_salt: credentials.salt, role: 'admin', is_active: true, permissions: [] }) });
      return json(res, 201, { admin: { id: created[0].id, email: created[0].email, role: created[0].role }, temporaryPassword });
    }
    if (req.method === 'PATCH') {
      const { id, permissions } = await readBody(req);
      const allowed = ['media.manage'];
      if (!Array.isArray(permissions) || permissions.some(value => !allowed.includes(value)) || new Set(permissions).size !== permissions.length) return json(res, 400, { error: 'Liste de permissions invalide.' });
      const target = await db('rb_admins?select=id,role&id=eq.' + encodeURIComponent(id) + '&limit=1');
      if (!target.length) return json(res, 404, { error: 'Administrateur introuvable.' });
      if (target[0].role === 'super_admin') return json(res, 403, { error: 'Les permissions du Super Admin ne peuvent pas être modifiées.' });
      const updated = await db('rb_admins?id=eq.' + encodeURIComponent(id), { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ permissions }) });
      return json(res, 200, { admin: updated[0] });
    }
    if (req.method === 'DELETE') {
      const { id } = await readBody(req);
      const rows = await db('rb_admins?select=id,role&id=eq.' + encodeURIComponent(id) + '&limit=1');
      if (!rows.length) return json(res, 404, { error: 'Administrateur introuvable.' });
      if (rows[0].role === 'super_admin' || rows[0].id === actor.id) return json(res, 403, { error: 'Le compte Super Admin ne peut pas être supprimé.' });
      await db('rb_admin_sessions?admin_id=eq.' + encodeURIComponent(id), { method: 'DELETE' });
      await db('rb_admins?id=eq.' + encodeURIComponent(id), { method: 'DELETE' });
      return json(res, 200, { ok: true });
    }
    return json(res, 405, { error: 'Méthode non autorisée.' });
  } catch (error) { return json(res, 500, { error: error.message || 'Opération impossible.' }); }
};
