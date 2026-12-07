const crypto = require('node:crypto');
const { promisify } = require('node:util');
const scrypt = promisify(crypto.scrypt);
const SUPABASE_URL = process.env.SUPABASE_URL;
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const COOKIE = 'rb_admin_session';

function json(res, status, data) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(data));
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', chunk => { body += chunk; if (body.length > 100000) reject(new Error('Payload too large')); });
    req.on('end', () => { try { resolve(body ? JSON.parse(body) : {}); } catch { reject(new Error('Invalid JSON')); } });
    req.on('error', reject);
  });
}
function cookies(req) {
  return Object.fromEntries((req.headers.cookie || '').split(';').map(v => v.trim()).filter(Boolean).map(v => {
    const i = v.indexOf('='); return [v.slice(0, i), decodeURIComponent(v.slice(i + 1))];
  }));
}
function setSessionCookie(res, token, maxAge) {
  res.setHeader('Set-Cookie', COOKIE + '=' + encodeURIComponent(token) + '; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=' + maxAge);
}
function clearSessionCookie(res) {
  res.setHeader('Set-Cookie', COOKIE + '=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0');
}
function sameOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return false;
  const host = req.headers.host;
  try { return new globalThis.URL(origin).host === host; } catch { return false; }
}
async function db(path, options = {}) {
  if (!SUPABASE_URL || !KEY) throw new Error('Configuration serveur incomplète.');
  const response = await fetch(SUPABASE_URL + '/rest/v1/' + path, {
    ...options,
    headers: { apikey: KEY, Authorization: 'Bearer ' + KEY, 'Content-Type': 'application/json', ...(options.headers || {}) }
  });
  const text = await response.text();
  let data = null; try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  if (!response.ok) throw new Error((data && data.message) || 'Erreur base de données.');
  return data;
}
async function hashPassword(password, salt) {
  const actualSalt = salt || crypto.randomBytes(16).toString('hex');
  const derived = await scrypt(password, actualSalt, 64);
  return { salt: actualSalt, hash: derived.toString('hex') };
}
async function verifyPassword(password, salt, expected) {
  const actual = await hashPassword(password, salt);
  const a = Buffer.from(actual.hash, 'hex'), b = Buffer.from(expected, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
async function requireAdmin(req, res) {
  const token = cookies(req)[COOKIE];
  if (!token) { json(res, 401, { error: 'Session expirée. Reconnectez-vous.' }); return null; }
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  const rows = await db('rb_admin_sessions?select=token_hash,admin_id,expires_at,rb_admins(id,email,role,is_active,permissions)&token_hash=eq.' + tokenHash + '&limit=1');
  const row = rows && rows[0];
  if (!row || new Date(row.expires_at) <= new Date() || !row.rb_admins || !row.rb_admins.is_active) {
    json(res, 401, { error: 'Session invalide. Reconnectez-vous.' }); return null;
  }
  return { ...row.rb_admins, permissions: Array.isArray(row.rb_admins.permissions) ? row.rb_admins.permissions : [] };
}
async function requirePermission(req, res, admin, permission) {
  if (!admin) return false;
  if (admin.role === 'super_admin') return true;
  if (!Array.isArray(admin.permissions) || !admin.permissions.includes(permission)) {
    json(res, 403, { error: 'Vous ne disposez pas de l’autorisation nécessaire. Contactez le Super Admin.' });
    return false;
  }
  return true;
}
function requireOrigin(req, res) {
  if (!sameOrigin(req)) { json(res, 403, { error: 'Origine non autorisée.' }); return false; }
  return true;
}
module.exports = { crypto, json, readBody, db, hashPassword, verifyPassword, requireAdmin, requirePermission, setSessionCookie, clearSessionCookie, requireOrigin, cookies };
