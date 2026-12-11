const { json, readBody, db, requireAdmin, requireOrigin } = require('../lib/server-auth');

module.exports = async (req, res) => {
  try {
    const actor = await requireAdmin(req, res);
    if (!actor) return;
    if (req.method === 'GET') return json(res, 200, { publicKey: process.env.VAPID_PUBLIC_KEY || null });
    if (!requireOrigin(req, res)) return;
    if (req.method === 'POST') {
      const { subscription } = await readBody(req);
      if (!subscription || typeof subscription.endpoint !== 'string' || !subscription.endpoint.startsWith('https://') || !subscription.keys?.p256dh || !subscription.keys?.auth) {
        return json(res, 400, { error: 'Abonnement de notification invalide.' });
      }
      await db('rb_admin_push_subscriptions?on_conflict=endpoint', {
        method: 'POST',
        headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
        body: JSON.stringify({ admin_id: actor.id, endpoint: subscription.endpoint, subscription, updated_at: new Date().toISOString() })
      });
      return json(res, 200, { ok: true, configured: !!process.env.VAPID_PUBLIC_KEY });
    }
    if (req.method === 'DELETE') {
      const { endpoint } = await readBody(req);
      if (typeof endpoint !== 'string') return json(res, 400, { error: 'Abonnement invalide.' });
      await db('rb_admin_push_subscriptions?admin_id=eq.' + encodeURIComponent(actor.id) + '&endpoint=eq.' + encodeURIComponent(endpoint), { method: 'DELETE' });
      return json(res, 200, { ok: true });
    }
    return json(res, 405, { error: 'Méthode non autorisée.' });
  } catch (error) { return json(res, 500, { error: error.message || 'Notifications indisponibles.' }); }
};
