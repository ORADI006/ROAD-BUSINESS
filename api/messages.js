const { json, readBody, db, requireAdmin, requireOrigin } = require('../lib/server-auth');

module.exports = async (req, res) => {
  try {
    const actor = await requireAdmin(req, res);
    if (!actor) return;
    if (req.method === 'GET') {
      const contacts = await db('rb_admins?select=id,email,role&is_active=eq.true&order=email.asc');
      const others = (contacts || []).filter(item => item.id !== actor.id);
      const withId = String(req.query?.with || '');
      let messages = [];
      if (withId) {
        if (!others.some(item => item.id === withId)) return json(res, 404, { error: 'Administrateur introuvable.' });
        const filter = 'or=(and(sender_id.eq.' + actor.id + ',recipient_id.eq.' + withId + '),and(sender_id.eq.' + withId + ',recipient_id.eq.' + actor.id + '))';
        messages = await db('rb_admin_messages?select=id,sender_id,recipient_id,body,created_at,read_at&' + filter + '&order=created_at.asc&limit=150');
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
      const { recipientId, body } = await readBody(req);
      const content = typeof body === 'string' ? body.trim() : '';
      if (!recipientId || recipientId === actor.id) return json(res, 400, { error: 'Choisissez un autre administrateur.' });
      if (!content || content.length > 4000) return json(res, 400, { error: 'Le message doit contenir entre 1 et 4 000 caractères.' });
      const recipients = await db('rb_admins?select=id,email,is_active&id=eq.' + encodeURIComponent(recipientId) + '&limit=1');
      if (!recipients.length || !recipients[0].is_active) return json(res, 404, { error: 'Destinataire indisponible.' });
      const created = await db('rb_admin_messages', {
        method: 'POST', headers: { Prefer: 'return=representation' },
        body: JSON.stringify({ sender_id: actor.id, recipient_id: recipientId, body: content })
      });
      let pushSent = 0;
      let pushConfigured = !!(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY);
      if (pushConfigured) {
        try {
          const webpush = require('web-push');
          webpush.setVapidDetails('mailto:roadbusiness@gmail.com', process.env.VAPID_PUBLIC_KEY, process.env.VAPID_PRIVATE_KEY);
          const subscriptions = await db('rb_admin_push_subscriptions?select=id,endpoint,subscription&admin_id=eq.' + encodeURIComponent(recipientId));
          const payload = JSON.stringify({ title: 'Road Business Admin', body: actor.email + ' : ' + content.slice(0, 140), url: '/admin.html', tag: 'rb-message-' + created[0].id });
          const results = await Promise.all((subscriptions || []).map(async item => {
            try { await webpush.sendNotification(item.subscription, payload); pushSent++; }
            catch (error) {
              if (error.statusCode === 404 || error.statusCode === 410) {
                await db('rb_admin_push_subscriptions?id=eq.' + encodeURIComponent(item.id), { method: 'DELETE' }).catch(() => {});
              }
            }
          }));
        } catch (error) { console.error('Road Business push delivery error:', error.message); }
      }
      return json(res, 201, { message: created[0], pushSent, pushConfigured });
    }
    return json(res, 405, { error: 'Méthode non autorisée.' });
  } catch (error) { return json(res, 500, { error: error.message || 'Messagerie indisponible.' }); }
};
