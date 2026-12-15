const { json, readBody, db, requireAdmin, requirePermission, requireOrigin, crypto } = require('../lib/server-auth');
const BUCKET = 'road-business-media';
const SUPABASE_URL = process.env.SUPABASE_URL;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

async function ensureDefaultSiteMedia() {
  const defaults = [
    { slot: 'hero', file: 'RB.jpg', label: 'Accueil — image principale' },
    { slot: 'about', file: 'AP.jpg', label: 'À propos — présentation' },
    { slot: 'material_sand', file: 'sable.jpg', label: 'Matériaux — Sable' },
    { slot: 'material_gravel', file: 'gravier.jpg', label: 'Matériaux — Gravier' },
    { slot: 'material_stone', file: 'moellon.jpg', label: 'Matériaux — Moellon' },
    { slot: 'vehicle_1', file: 'car1.jpeg', label: 'Véhicules — Photo 1' },
    { slot: 'vehicle_2', file: 'car2.jpeg', label: 'Véhicules — Photo 2' },
    { slot: 'vehicle_3', file: 'car3.jpeg', label: 'Véhicules — Photo 3' }
  ];
  const current = await db('site_media?select=slot&slot=not.is.null');
  const present = new Set((current || []).map(row => row.slot));
  let added = 0;
  for (const item of defaults) {
    if (present.has(item.slot)) continue;
    const source = await fetch('https://roadbusiness.net/images/' + item.file, { cache: 'no-store' });
    if (!source.ok) continue;
    const mime = (source.headers.get('content-type') || 'image/jpeg').split(';')[0];
    if (!mime.startsWith('image/')) continue;
    const buffer = await source.arrayBuffer();
    if (!buffer.byteLength || buffer.byteLength > 15 * 1024 * 1024) continue;
    const path = 'site-initial/' + item.slot + '-' + item.file;
    const upload = await fetch(SUPABASE_URL + '/storage/v1/object/' + BUCKET + '/' + path, {
      method: 'POST',
      headers: { apikey: SERVICE_KEY, Authorization: 'Bearer ' + SERVICE_KEY, 'Content-Type': mime, 'x-upsert': 'true' },
      body: buffer
    });
    if (!upload.ok) continue;
    const publicUrl = SUPABASE_URL + '/storage/v1/object/public/' + BUCKET + '/' + path;
    await db('site_media', {
      method: 'POST',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify({ slot: item.slot, storage_path: path, public_url: publicUrl, file_name: item.label, mime_type: mime, file_size: buffer.byteLength })
    });
    added++;
  }
  return added;
}

module.exports = async (req, res) => {
  try {
    // Public site read: expose only assigned image URLs and slot names.
    // This reuses the existing function to stay within Vercel Hobby limits.
    const publicRequest = req.method === 'GET' &&
      new URL(req.url, 'https://roadbusiness.net').searchParams.get('public') === '1';
    if (publicRequest) {
      const rows = await db('site_media?select=slot,public_url,created_at&slot=not.is.null&order=slot.asc');
      const media = (rows || []).filter(row => row.slot && row.public_url);
      const version = media.map(row => (row.created_at || '') + ':' + row.public_url).join('|');
      return json(res, 200, { media, version });
    }

    const admin = await requireAdmin(req, res); if (!admin) return;
    if (!(await requirePermission(req, res, admin, 'media.manage'))) return;
    if (req.method === 'GET') {
      await ensureDefaultSiteMedia();
      const rows = await db('site_media?select=*&order=created_at.desc');
      return json(res, 200, { media: rows || [] });
    }
    if (!requireOrigin(req, res)) return;
    if (req.method === 'POST') {
      const body = await readBody(req);
      if (body.action === 'import_existing') {
        const sources = [
          { slot: 'hero', file: 'RB.jpg', label: 'Accueil — image principale' },
          { slot: 'about', file: 'AP.jpg', label: 'À propos — présentation' },
          { slot: 'material_sand', file: 'sable.jpg', label: 'Matériaux — Sable' },
          { slot: 'material_gravel', file: 'gravier.jpg', label: 'Matériaux — Gravier' },
          { slot: 'material_stone', file: 'moellon.jpg', label: 'Matériaux — Moellon' },
          { slot: 'vehicle_1', file: 'car1.jpeg', label: 'Véhicules — Toyota Vellfire' },
          { slot: 'vehicle_2', file: 'car2.jpeg', label: 'Véhicules — Mazda CX-5' },
          { slot: 'vehicle_3', file: 'car3.jpeg', label: 'Véhicules — Toyota Raum' }
        ];
        const imported = [];
        for (const item of sources) {
          const source = await fetch('https://roadbusiness.net/images/' + item.file, { cache: 'no-store' });
          if (!source.ok) throw new Error('Image source inaccessible : ' + item.file);
          const mime = source.headers.get('content-type') || (item.file.endsWith('.png') ? 'image/png' : 'image/jpeg');
          if (!mime.startsWith('image/')) throw new Error('Format image invalide : ' + item.file);
          const buffer = await source.arrayBuffer();
          if (!buffer.byteLength || buffer.byteLength > 15 * 1024 * 1024) throw new Error('Taille invalide : ' + item.file);
          const path = 'site-initial/' + item.slot + '-' + item.file;
          const upload = await fetch(SUPABASE_URL + '/storage/v1/object/' + BUCKET + '/' + path, {
            method: 'POST',
            headers: { apikey: SERVICE_KEY, Authorization: 'Bearer ' + SERVICE_KEY, 'Content-Type': mime, 'x-upsert': 'true' },
            body: buffer
          });
          if (!upload.ok) {
            const details = await upload.json().catch(() => ({}));
            throw new Error(details.message || 'Échec du stockage de ' + item.file);
          }
          await db('site_media?slot=eq.' + encodeURIComponent(item.slot), { method: 'DELETE' });
          const publicUrl = SUPABASE_URL + '/storage/v1/object/public/' + BUCKET + '/' + path;
          const rows = await db('site_media', {
            method: 'POST',
            headers: { Prefer: 'return=representation' },
            body: JSON.stringify({ slot: item.slot, storage_path: path, public_url: publicUrl, file_name: item.label, mime_type: mime, file_size: buffer.byteLength })
          });
          imported.push(rows[0]);
        }
        return json(res, 200, { imported: imported.length, media: imported });
      }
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
      const allowedSlots = ['hero','about','material_sand','material_gravel','material_stone','vehicle_1','vehicle_2','vehicle_3'];
      if (slot && !allowedSlots.includes(slot)) return json(res, 400, { error: 'Emplacement invalide.' });
      if (!id) return json(res, 400, { error: 'Identifiant du média manquant.' });

      const rows = await db('site_media?select=id,mime_type,slot&id=eq.' + encodeURIComponent(id) + '&limit=1');
      if (!rows.length) return json(res, 404, { error: 'Média introuvable.' });
      const selected = rows[0];
      if (slot && !String(selected.mime_type || '').startsWith('image/')) {
        return json(res, 400, { error: 'Une vidéo ne peut pas occuper un emplacement photo.' });
      }

      // Each public site location is unique. Move the previous image back to
      // the library before assigning the new image to that location.
      let previous = null;
      if (slot) {
        const occupied = await db('site_media?select=id,slot&slot=eq.' + encodeURIComponent(slot) + '&limit=1');
        previous = occupied.find(item => item.id !== id) || null;
      }

      if (previous) {
        await db('site_media?id=eq.' + encodeURIComponent(previous.id), {
          method: 'PATCH',
          headers: { Prefer: 'return=minimal' },
          body: JSON.stringify({ slot: null })
        });
      }

      try {
        const data = await db('site_media?id=eq.' + encodeURIComponent(id), {
          method: 'PATCH',
          headers: { Prefer: 'return=representation' },
          body: JSON.stringify({ slot: slot || null })
        });
        if (!data || !data.length) throw new Error('Le média n’a pas pu être affecté à cet emplacement.');
        return json(res, 200, { media: data[0], replaced: !!previous });
      } catch (error) {
        // Restore the former assignment if the new assignment fails.
        if (previous) {
          await db('site_media?id=eq.' + encodeURIComponent(previous.id), {
            method: 'PATCH',
            headers: { Prefer: 'return=minimal' },
            body: JSON.stringify({ slot: previous.slot })
          }).catch(() => {});
        }
        throw error;
      }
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
