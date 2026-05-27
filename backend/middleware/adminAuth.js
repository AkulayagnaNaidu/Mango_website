const { verifyAdminToken } = require('../utils/adminToken');

function adminAuth(req, res, next) {
  const authHeader = req.headers.authorization || '';
  const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
  const legacyKey = req.headers['x-admin-key'] || req.body?.adminKey;
  const expectedKey = process.env.ADMIN_API_KEY;

  if (bearer) {
    const payload = verifyAdminToken(bearer);
    if (!payload) {
      const looksLikeToken = bearer.includes('.') && bearer.length > 40;
      const message = looksLikeToken
        ? 'Session expired or invalid — please sign in again'
        : 'Invalid authorization token — please sign in again';
      return res.status(401).json({ success: false, message });
    }
    req.admin = {
      id: payload.sub,
      username: payload.username,
      name: payload.name,
    };
    return next();
  }

  if (legacyKey && expectedKey && legacyKey === expectedKey) {
    req.admin = { id: 'legacy', username: 'api-key', name: 'API Admin' };
    return next();
  }

  return res.status(401).json({ success: false, message: 'Please sign in to continue' });
}

module.exports = { adminAuth };
