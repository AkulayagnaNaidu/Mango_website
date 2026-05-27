const crypto = require('crypto');
const jwt = require('jsonwebtoken');

const DEV_FALLBACK_SECRET = 'mango-admin-dev-secret';
const JWT_ALG = 'HS256';

function getSigningSecret() {
  return process.env.ADMIN_JWT_SECRET || process.env.ADMIN_API_KEY || DEV_FALLBACK_SECRET;
}

/** Accept tokens signed with current or previous secrets (e.g. after .env secret change). */
function getVerifySecrets() {
  const secrets = [];
  for (const s of [process.env.ADMIN_JWT_SECRET, process.env.ADMIN_API_KEY, DEV_FALLBACK_SECRET]) {
    if (s && !secrets.includes(s)) secrets.push(s);
  }
  return secrets;
}

function signAdminToken(admin) {
  return jwt.sign(
    {
      sub: admin.id,
      username: admin.username,
      name: admin.name,
    },
    getSigningSecret(),
    { algorithm: JWT_ALG, expiresIn: '7d' }
  );
}

function normalizePayload(payload) {
  if (!payload?.sub) return null;
  return {
    sub: payload.sub,
    username: payload.username,
    name: payload.name,
    exp: payload.exp,
  };
}

/** Legacy custom token: base64url(json).hmac_sig */
function verifyLegacyToken(token) {
  const raw = String(token || '').trim();
  const dot = raw.indexOf('.');
  if (dot <= 0) return null;
  const data = raw.slice(0, dot);
  const sig = raw.slice(dot + 1);
  if (!data || !sig) return null;

  const decodeBase64Url = (str) => {
    const normalized = String(str).replace(/-/g, '+').replace(/_/g, '/');
    const pad = normalized.length % 4 === 0 ? '' : '='.repeat(4 - (normalized.length % 4));
    return Buffer.from(normalized + pad, 'base64');
  };

  const timingSafeEqualBase64Url = (a, b) => {
    if (a === b) return true;
    try {
      const bufA = Buffer.from(String(a), 'base64url');
      const bufB = Buffer.from(String(b), 'base64url');
      if (!bufA.length || !bufB.length || bufA.length !== bufB.length) return false;
      return crypto.timingSafeEqual(bufA, bufB);
    } catch {
      return false;
    }
  };

  const sigOk = getVerifySecrets().some((secret) => {
    const expected = crypto.createHmac('sha256', secret).update(data).digest('base64url');
    return timingSafeEqualBase64Url(sig, expected);
  });
  if (!sigOk) return null;

  try {
    const payload = JSON.parse(decodeBase64Url(data).toString('utf8'));
    const expMs = payload.exp < 1e12 ? payload.exp * 1000 : payload.exp;
    if (!expMs || expMs < Date.now()) return null;
    return normalizePayload({ ...payload, exp: expMs });
  } catch {
    return null;
  }
}

function verifyAdminToken(token) {
  const raw = String(token || '').trim();
  if (!raw) return null;

  // Reject admin IDs or other non-JWT strings mistaken for tokens
  if (raw.startsWith('mango_admin_') && raw.split('.').length < 2) {
    return null;
  }

  for (const secret of getVerifySecrets()) {
    try {
      const payload = jwt.verify(raw, secret, { algorithms: [JWT_ALG] });
      return normalizePayload(payload);
    } catch {
      /* try next secret */
    }
  }

  return verifyLegacyToken(raw);
}

module.exports = { signAdminToken, verifyAdminToken };
