const { json, readBody, db, requireAdmin, requireOrigin, crypto } = require('../lib/server-auth');
const BUCKET = 'rb-admin-messages';
const SUPABASE_URL = process.env.SUPABASE_URL;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const MAX_FILE_SIZE = 25 * 1024 * 1024;
const ALLOWED_MIME = new Set([
  'application/pdf','application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint','application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/zip','application/x-zip-compressed','text/plain','text/csv','image/jpeg','image/png','image/webp','image/gif',
  'audio/webm','audio/mp4','audio/ogg','audio/mpeg','audio/wav','audio/x-m4a'
]);
const storageHeaders = () => ({ apikey: SERVICE_KEY, Authorization: 'Bearer ' + SERVICE_KEY, 'Content-Type': 'application/json' });
async function removeStoredFile(path) {
  if (!path) return;
  const response = await fetch(SUPABASE_URL + '/storage/v1/object/' + BUCKET, {
    method: 'DELETE', headers: storageHeaders(), body: JSON.stringify({ prefixes: [path] })
  });
  if (!response.ok) throw new Error('La pièce jointe n’a pas pu être supprimée du stockage.');
}
function safeName(value) {
  return String(value || 'fichier').normalize('NFKD').replace(/[^a-zA-Z0-9._-]/g, '-').slice(-90) || 'fichier';
}
module.exports = async (req, res) => {
  try {
    const actor = await requireAdmin(req, res);
    if (!actor) return;
    if (req.method === 'GET') {
      const fileId = String(req.query?.file || '');
      if (fileId) {
        const rows = await db('rb_admin_messages?select=id,sender_id,recipient_id,attachment_path&id=eq.' + encodeURIComponent(fileId) + '&limit=1');
        const item = rows && rows[0];
        if (!item || !item.attachment_path) return json(res, 404, { error: 'Pièce jointe introuvable.' });
        if (item.sender_id !== actor.id && item.recipient_id !== actor.id) return json(res, 403, { error: 'Accès à cette pièce jointe refusé.' });
        const encodedPath = item.attachment_path.split('/').map(encodeURIComponent).join('/');
        const signedResponse = await fetch(SUPABASE_URL + '/storage/v1/object/sign/' + BUCKET + '/' + encodedPath, {
          method: 'POST', headers: storageHeaders(), body: JSON.stringify({ expiresIn: 900 })
        });
        const signedData = await signedResponse.json().catch(() => ({}));
        if (!signedResponse.ok) return json(res, 502, { error: signedData.message || 'Ouverture de la pièce jointe impossible.' });
        const signed = signedData.signedURL || signedData.signedUrl || signedData.url;
        if (!signed) return json(res, 502, { error: 'Lien sécurisé indisponible.' });
        const destination = signed.startsWith('http') ? signed : SUPABASE_URL + '/storage/v1' + (signed.startsWith('/') ? signed : '/' + signed);
        res.statusCode = 302; res.setHeader('Cache-Control', 'no-store'); res.setHeader('Location', destination);
        return res.end();
      }
      const contacts = await db('rb_admins?select=id,email,role&is_active=eq.true&order=email.asc');
      const others = (contacts || []).filter(item => item.id !== actor.id);
      const withId = String(req.query?.with || '');
      let messages = [];
      if (withId) {
        if (!others.some(item => item.id === withId)) return json(res, 404, { error: 'Administrateur introuvable.' });
        const filter = 'or=(and(sender_id.eq.' + actor.id + ',recipient_id.eq.' + withId + '),and(sender_id.eq.' + withId + ',recipient_id.eq.' + actor.id + '))';
        messages = await db('rb_admin_messages?select=id,sender_id,recipient_id,body,created_at,read_at,message_type,attachment_path,attachment_name,attachment_mime,attachment_size&' + filter + '&order=created_at.asc&limit=150');
        await db('rb_admin_messages?recipient_id=eq.' + actor.id + '&sender_id=eq.' + withId + '&read_at=is.null', {
          method: 'PATCH', body: JSON.stringify({ read_at: new Date().toISOString() })
        });
      }
      const unreadRows = await db('rb_admin_messages?select=sender_id&recipient_id=eq.' + actor.id + '&read_at=is.null');
      const unread = {};
      for (const row of unreadRows || []) unread[row.sender_id] = (unread[row.sender_id] || 0) + 1;
      return json(res, 200, { contacts: others, messages: messages || [], unread });
    }
    if (!requireOrigin(req, res)) return;
    if (req.method === 'POST') {
      const body = await readBody(req);
      if (body.action === 'sign-upload') {
        const recipientId = String(body.recipientId || '');
        const mime = String(body.mimeType || '').toLowerCase();
        const size = Number(body.fileSize);
        const type = body.messageType === 'voice' ? 'voice' : 'file';
        const recipients = await db('rb_admins?select=id,is_active&id=eq.' + encodeURIComponent(recipientId) + '&limit=1');
        if (!recipients.length || !recipients[0].is_active || recipientId === actor.id) return json(res, 404, { error: 'Destinataire indisponible.' });
        if (!ALLOWED_MIME.has(mime) || !Number.isFinite(size) || size < 1 || size > MAX_FILE_SIZE) {
          return json(res, 400, { error: 'Format non autorisé ou fichier supérieur à 25 Mo.' });
        }
        if (type === 'voice' && !mime.startsWith('audio/')) return json(res, 400, { error: 'Format vocal invalide.' });
        if (type === 'file' && mime.startsWith('audio/')) return json(res, 400, { error: 'Utilisez le bouton vocal pour envoyer un enregistrement audio.' });
        const name = safeName(body.fileName);
        const path = actor.id + '/' + recipientId + '/' + crypto.randomUUID() + '-' + name;
        const response = await fetch(SUPABASE_URL + '/storage/v1/object/upload/sign/' + BUCKET + '/' + path.split('/').map(encodeURIComponent).join('/'), {
          method: 'POST', headers: storageHeaders(), body: JSON.stringify({ upsert: false })
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) return json(res, 502, { error: data.message || 'Création du dépôt sécurisé impossible.' });
        return json(res, 200, { path, signedURL: data.signedURL || data.signedUrl || data.url, token: data.token });
      }
      if (body.action === 'delete-upload') {
        const path = String(body.path || '');
        if (!path.startsWith(actor.id + '/')) return json(res, 403, { error: 'Suppression non autorisée.' });
        await removeStoredFile(path);
        return json(res, 200, { ok: true });
      }
      const recipientId = String(body.recipientId || '');
      const content = typeof body.body === 'string' ? body.body.trim() : '';
      const type = body.messageType || 'text';
      if (!recipientId || recipientId === actor.id) return json(res, 400, { error: 'Choisissez un autre administrateur.' });
      const recipients = await db('rb_admins?select=id,email,is_active&id=eq.' + encodeURIComponent(recipientId) + '&limit=1');
      if (!recipients.length || !recipients[0].is_active) return json(res, 404, { error: 'Destinataire indisponible.' });
      let payload = { sender_id: actor.id, recipient_id: recipientId, body: content, message_type: 'text' };
      if (type === 'text') {
        if (!content || content.length > 4000) return json(res, 400, { error: 'Le message doit contenir entre 1 et 4 000 caractères.' });
      } else if (type === 'file' || type === 'voice') {
        const path = String(body.attachmentPath || '');
        const mime = String(body.attachmentMime || '').toLowerCase();
        const size = Number(body.attachmentSize);
        const name = safeName(body.attachmentName);
        if (!path.startsWith(actor.id + '/' + recipientId + '/') || !ALLOWED_MIME.has(mime) || !Number.isFinite(size) || size < 1 || size > MAX_FILE_SIZE) {
          return json(res, 400, { error: 'Pièce jointe invalide ou non autorisée.' });
        }
        if (type === 'voice' && !mime.startsWith('audio/')) return json(res, 400, { error: 'Enregistrement vocal invalide.' });
        if (type === 'file' && mime.startsWith('audio/')) return json(res, 400, { error: 'Type de pièce jointe invalide.' });
        payload = {
          ...payload, body: '', message_type: type, attachment_path: path,
          attachment_name: name, attachment_mime: mime, attachment_size: size
        };
      } else return json(res, 400, { error: 'Type de message inconnu.' });
      const created = await db('rb_admin_messages', {
        method: 'POST', headers: { Prefer: 'return=representation' }, body: JSON.stringify(payload)
      });
      let pushSent = 0;
      const pushConfigured = !!(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY);
      if (pushConfigured) {
        try {
          const webpush = require('web-push');
          webpush.setVapidDetails('mailto:roadbusiness@gmail.com', process.env.VAPID_PUBLIC_KEY, process.env.VAPID_PRIVATE_KEY);
          const subscriptions = await db('rb_admin_push_subscriptions?select=id,endpoint,subscription&admin_id=eq.' + encodeURIComponent(recipientId));
          const notice = type === 'voice' ? 'vous a envoyé un message vocal.' : type === 'file' ? 'vous a envoyé une pièce jointe.' : content.slice(0, 140);
          const payloadPush = JSON.stringify({ title: 'Road Business Admin', body: actor.email + ' : ' + notice, url: '/admin.html', tag: 'rb-message-' + created[0].id });
          await Promise.all((subscriptions || []).map(async item => {
            try { await webpush.sendNotification(item.subscription, payloadPush); pushSent++; }
            catch (error) {
              if (error.statusCode === 404 || error.statusCode === 410) await db('rb_admin_push_subscriptions?id=eq.' + encodeURIComponent(item.id), { method: 'DELETE' }).catch(() => {});
            }
          }));
        } catch (error) { console.error('Road Business push delivery error:', error.message); }
      }
      return json(res, 201, { message: created[0], pushSent, pushConfigured });
    }
    if (req.method === 'DELETE') {
      const { id } = await readBody(req);
      if (!id) return json(res, 400, { error: 'Message introuvable.' });
      const rows = await db('rb_admin_messages?select=id,sender_id,attachment_path&id=eq.' + encodeURIComponent(id) + '&limit=1');
      if (!rows.length) return json(res, 404, { error: 'Message introuvable.' });
      if (rows[0].sender_id !== actor.id) return json(res, 403, { error: 'Vous pouvez uniquement supprimer vos propres messages.' });
      if (rows[0].attachment_path) await removeStoredFile(rows[0].attachment_path);
      await db('rb_admin_messages?id=eq.' + encodeURIComponent(id), { method: 'DELETE' });
      return json(res, 200, { ok: true });
    }
    return json(res, 405, { error: 'Méthode non autorisée.' });
  } catch (error) { return json(res, 500, { error: error.message || 'Messagerie indisponible.' }); }
};
