const { json, readBody, db, requireAdmin, requireOrigin, crypto } = require('../lib/server-auth');
const BUCKET = 'road-business-media';
const SUPABASE_URL = process.env.SUPABASE_URL;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
module.exports = async (req, res) => {
  try {
    const admin = await requireAdmin(req, res); if (!admin) return;
    if (req.method === 'GET') {
      const rows = await db('site_media?select=*&order=created_at.desc');
      return json(res, 200, { media: rows || [] });
    }
    if (!requireOrigin(req, res)) return;
    if (req.method === 'POST') {
      const body = await readBody(req);
      if (body.action === 'sign') {
        const mime = String(body.mimeType || '');
        const allowed = ['image/jpeg','image/png','image/webp','image/gif','image/svg+xml','video/mp4','video/webm'];
        if (!allowed.includes(mime) || Number(body.fileSize) > 15 * 1024 * 1024) return json(res, 400, { error: 'Format ou taille de fichier non autorisé.' });
        const safe = String(body.fileName || 'media').normalize('NFKD').replace(/[^a-zA-Z0-9._-]/g, '-').slice(-80);
        const path = Date.now() + '-' + crypto.randomUUID() + '-' + safe;
        const response = await fetch(SUPABASE_URL + '/storage/v1/object/upload/sign/' + BUCKET + '/' + encodeURIComponent(path), {
          method: 'POST', headers: { apikey: SERVICE_KEY, Authorization: 'Bearer ' + SERVICE_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ upsert: false })
        });
        const data = await response.json();
        if (!response.ok) return json(res, 502, { error: data.message || 'Création du lien de dépôt impossible.' });
        return json(res, 200, { path, signedURL: data.signedURL || data.signedUrl || data.url, token: data.token });
      }
      if (body.action === 'save') {
        const mime = String(body.mimeType || ''), slot = body.slot || null;
        if (slot && !mime.startsWith('image/')) return json(res, 400, { error: 'Une vidéo ne peut pas occuper un emplacement photo.' });
        const allowedSlots = ['hero','about','material_sand','material_gravel','material_stone','vehicle_1','vehicle_2','vehicle_3'];
        if (slot && !allowedSlots.includes(slot)) return json(res, 400, { error: 'Emplacement invalide.' });
        const publicUrl = SUPABASE_URL + '/storage/v1/object/public/' + BUCKET + '/' + body.path;
        if (slot) await db('site_media?slot=eq.' + encodeURIComponent(slot), { method: 'DELETE' });
        const rows = await db('site_media', { method: 'POST', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ slot, storage_path: body.path, public_url: publicUrl, file_name: String(body.label || body.fileName || 'Média').slice(0,120), mime_type: mime, file_size: Number(body.fileSize) || 0 }) });
        return json(res, 201, { media: rows[0] });
      }
      return json(res, 400, { error: 'Action inconnue.' });
    }
    if (req.method === 'PATCH') {
      const { id, slot } = await readBody(req);
      const rows = await db('site_media?select=id,mime_type&id=eq.' + encodeURIComponent(id) + '&limit=1');
      if (!rows.length) return json(res, 404, { error: 'Média introuvable.' });
      if (slot && !rows[0].mime_type.startsWith('image/')) return json(res, 400, { error: 'Une vidéo ne peut pas occuper un emplacement photo.' });
      const data = await db('site_media?id=eq.' + encodeURIComponent(id), { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ slot: slot || null }) });
      return json(res, 200, { media: data[0] });
    }
    if (req.method === 'DELETE') {
      const { id } = await readBody(req);
      const rows = await db('site_media?select=id,storage_path&id=eq.' + encodeURIComponent(id) + '&limit=1');
      if (!rows.length) return json(res, 404, { error: 'Média introuvable.' });
      const response = await fetch(SUPABASE_URL + '/storage/v1/object/' + BUCKET, { method: 'DELETE', headers: { apikey: SERVICE_KEY, Authorization: 'Bearer ' + SERVICE_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ prefixes: [rows[0].storage_path] }) });
      if (!response.ok) return json(res, 502, { error: 'Suppression du fichier impossible.' });
      await db('site_media?id=eq.' + encodeURIComponent(id), { method: 'DELETE' });
      return json(res, 200, { ok: true });
    }
    return json(res, 405, { error: 'Méthode non autorisée.' });
  } catch (error) { return json(res, 500, { error: error.message || 'Gestion média impossible.' }); }
};
