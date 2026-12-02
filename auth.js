const crypto = require('crypto');
const { promisify } = require('util');

const scrypt = promisify(crypto.scrypt);

// Sessiya kaliti: SESSION_SECRET berilmasa, BOT_TOKEN dan hosil qilinadi
const SECRET =
  process.env.SESSION_SECRET ||
  crypto
    .createHash('sha256')
    .update('davomat:' + (process.env.BOT_TOKEN || process.env.ADMIN_PASSWORD || 'dev-secret'))
    .digest('hex');

async function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const key = await scrypt(password, salt, 64);
  return `${salt}:${key.toString('hex')}`;
}

async function verifyPassword(password, stored) {
  const [salt, hash] = String(stored || '').split(':');
  if (!salt || !hash) return false;
  const key = await scrypt(password, salt, 64);
  const expected = Buffer.from(hash, 'hex');
  return expected.length === key.length && crypto.timingSafeEqual(expected, key);
}

const sign = (data) => crypto.createHmac('sha256', SECRET).update(data).digest('base64url');

function signToken(userId, days = 30) {
  const payload = Buffer.from(JSON.stringify({ u: userId, e: Date.now() + days * 86400000 })).toString('base64url');
  return `${payload}.${sign(payload)}`;
}

// To'g'ri bo'lsa foydalanuvchi ID sini, aks holda null qaytaradi
function verifyToken(token) {
  const [payload, sig] = String(token || '').split('.');
  if (!payload || !sig) return null;
  const expected = sign(payload);
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString());
    if (!data.u || data.e < Date.now()) return null;
    return data.u;
  } catch (e) {
    return null;
  }
}

module.exports = { hashPassword, verifyPassword, signToken, verifyToken };
