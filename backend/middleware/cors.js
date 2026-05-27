const cors = require('cors');

function isPrivateLanHost(hostname) {
  if (!hostname) return false;
  if (hostname === 'localhost' || hostname === '127.0.0.1') return true;
  // `serve` also shows http://192.168.x.x:3000 — allow LAN dev origins
  if (/^192\.168\.\d{1,3}\.\d{1,3}$/.test(hostname)) return true;
  if (/^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(hostname)) return true;
  if (/^172\.(1[6-9]|2\d|3[0-1])\.\d{1,3}\.\d{1,3}$/.test(hostname)) return true;
  return false;
}

function isLocalDevOrigin(origin) {
  if (!origin) return true;
  try {
    const { hostname } = new URL(origin);
    return isPrivateLanHost(hostname);
  } catch {
    return false;
  }
}

const extraOrigins = (process.env.CORS_ORIGINS || '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

const isDev = process.env.NODE_ENV !== 'production';

const corsOptions = {
  origin(origin, callback) {
    if (!origin) {
      callback(null, true);
      return;
    }
    if (isLocalDevOrigin(origin) || extraOrigins.includes(origin)) {
      callback(null, origin);
      return;
    }
    // Development: allow any browser origin to avoid admin/store CORS blocks
    if (isDev) {
      callback(null, origin);
      return;
    }
    // Never throw — Express error responses omit CORS headers and look like "CORS error" in DevTools
    callback(null, false);
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
  allowedHeaders: [
    'Content-Type',
    'Authorization',
    'X-Admin-Key',
    'Cache-Control',
    'Pragma',
  ],
  optionsSuccessStatus: 204,
};

const corsMiddleware = cors(corsOptions);

module.exports = { corsMiddleware, corsOptions };
