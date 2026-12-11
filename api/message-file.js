const { json, db, requireAdmin } = require('../lib/server-auth');
const BUCKET = 'rb-admin-messages';
const SUPABASE_URL = process.env.SUPABASE_URL;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

module.exports = async (req, res) => {
  try {
    if (req.method !== 'GET') return json(res, 405, { error: 'Méthode non autorisée.' });
    const actor = await requireAdmin(req, res);
    if (!actor) return;
    const id = String(req.query?.id || '');
    if (!id) return json(res, 400, { error: 'Pièce jointe introuvable.' });
    const rows = await db('rb_admin_messages?select=id,sender_id,recipient_id,attachment_path&id=eq.' + encodeURIComponent(id) + '&limit=1');
    const item = rows && rows[0];
    if (!item || !item.attachment_path) return json(res, 404, { error: 'Pièce jointe introuvable.' });
    if (item.sender_id !== actor.id && item.recipient_id !== actor.id) return json(res, 403, { error: 'Accès à cette pièce jointe refusé.' });
    const encodedPath = item.attachment_path.split('/').map(encodeURIComponent).join('/');
    const response = await fetch(SUPABASE_URL + '/storage/v1/object/sign/' + BUCKET + '/' + encodedPath, {
      method: 'POST',
      headers: { apikey: SERVICE_KEY, Authorization: 'Bearer ' + SERVICE_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ expiresIn: 900 })
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) return json(res, 502, { error: data.message || 'Ouverture de la pièce jointe impossible.' });
    const signed = data.signedURL || data.signedUrl || data.url;
    if (!signed) return json(res, 502, { error: 'Lien sécurisé indisponible.' });
    const destination = signed.startsWith('http') ? signed : SUPABASE_URL + '/storage/v1' + (signed.startsWith('/') ? signed : '/' + signed);
    res.statusCode = 302;
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Location', destination);
    return res.end();
  } catch (error) { return json(res, 500, { error: error.message || 'Ouverture du fichier impossible.' }); }
};
