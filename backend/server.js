const express = require('express');
const path = require('path');
require('dotenv').config();

const { corsMiddleware } = require('./middleware/cors');

const authRoutes = require('./routes/authRoutes');
const healthRoutes = require('./routes/healthRoutes');
const paymentRoutes = require('./routes/paymentRoutes');
const catalogRoutes = require('./routes/catalogRoutes');
const adminRoutes = require('./routes/adminRoutes');
const { listUserOrders, linkOrdersToUser } = require('./controllers/paymentController');
const { verifyDatabase } = require('./db/init');
const prisma = require('./db/prisma');

const app = express();
const API_BASE = '/vptmago/v1';

const FRONTEND_DIR = path.join(__dirname, '..', 'frontend');
const MANGO_ADMIN_DIR = path.join(__dirname, '..', 'admin');

/** Extensionless storefront URLs (same behaviour as frontend/serve.json) */
const FRONTEND_CLEAN_HTML = [
  ['product', 'product.html'],
  ['cart', 'cart.html'],
  ['checkout', 'checkout.html'],
  ['login', 'login.html'],
  ['signup', 'signup.html'],
  ['corporate-gifting', 'corporate-gifting.html'],
  ['apartments-community', 'apartments-community.html'],
  ['housing', 'housing.html'],
  ['my-orders', 'my-orders.html'],
  ['order-success', 'order-success.html'],
  ['order-status', 'order-status.html'],
];

app.use(corsMiddleware);
app.options('*', corsMiddleware);
app.use(express.json());
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

app.use(`${API_BASE}/auth`, authRoutes);
app.use(`${API_BASE}/health`, healthRoutes);
app.use(`${API_BASE}/payments`, paymentRoutes);
/* My orders — registered here so it always loads (GET + POST) */
app.get(`${API_BASE}/my-orders`, listUserOrders);
app.post(`${API_BASE}/my-orders`, listUserOrders);
app.get(`${API_BASE}/auth/my-orders`, listUserOrders);
app.post(`${API_BASE}/auth/my-orders`, listUserOrders);
app.post(`${API_BASE}/auth/link-orders`, linkOrdersToUser);
app.use(`${API_BASE}/catalog`, catalogRoutes);
app.use(`${API_BASE}/admin`, adminRoutes);

/* --- Storefront + admin UI (admin/ is a separate folder, served at /mango/admin) --- */
for (const [slug, file] of FRONTEND_CLEAN_HTML) {
  app.get(`/${slug}`, (req, res) => {
    res.sendFile(path.join(FRONTEND_DIR, file));
  });
}

const serveAdminAssets = express.static(MANGO_ADMIN_DIR, {
  index: false,
  redirect: false,
});

function sendAdminIndex(_req, res) {
  res.sendFile(path.join(MANGO_ADMIN_DIR, 'index.html'));
}

app.get(['/mango/admin', '/mango/admin/'], sendAdminIndex);
app.use('/mango/admin', serveAdminAssets);

/* Legacy /admin → /mango/admin (GET only — never app.use('/admin') or it loops on /mango/admin/) */
app.get('/admin', (_req, res) => {
  res.redirect(301, '/mango/admin/');
});
app.get(/^\/admin(\/.*)?$/, (_req, res) => {
  res.redirect(301, '/mango/admin/');
});

app.use(
  express.static(FRONTEND_DIR, {
    index: 'index.html',
    redirect: false,
  }),
);

app.get(API_BASE, (req, res) => {
  res.json({
    success: true,
    message: 'Mango API v1',
    endpoints: {
      signup: `POST ${API_BASE}/auth/signup`,
      login: `POST ${API_BASE}/auth/login`,
      catalog: `GET ${API_BASE}/catalog/products`,
      admin: `GET ${API_BASE}/admin/dashboard (X-Admin-Key)`,
      createOrder: `POST ${API_BASE}/payments/create-order`,
      verifyPayment: `POST ${API_BASE}/payments/verify`,
      myOrders: `GET ${API_BASE}/my-orders?userId=&phone=`,
    },
    storefront: 'GET / (same server)',
    adminPanel: 'GET /mango/admin/',
  });
});

const PORT = process.env.PORT || 5000;

const server = app.listen(PORT, async () => {
  console.log(`Server running on http://localhost:${PORT}`);
  console.log(`Store:     http://localhost:${PORT}/`);
  console.log(`Admin:     http://localhost:${PORT}/mango/admin/  (or run admin/ on :3001)`);
  console.log(`Auth API: http://localhost:${PORT}${API_BASE}/auth`);
  console.log(`DB check:  http://localhost:${PORT}${API_BASE}/health/db`);

  try {
    const { database, userCount, mode } = await verifyDatabase();
    const modeLabel =
      mode === 'file'
        ? `File fallback → ${userCount} user(s) in data/dev-users.json`
        : `Prisma → "${database}", ${userCount} user(s) in public.users`;
    console.log(`Database OK — ${modeLabel}`);

    const adminCount = await prisma.admin.count().catch(() => null);
    if (adminCount === 0) {
      console.log('No admin users yet. Create one: npm run admin:create -- <username> <password> [name]');
    } else if (adminCount != null) {
      console.log(`Admin panel: ${adminCount} admin user(s) in database`);
    }
  } catch (err) {
    console.error('Database setup failed:', err.message);
    console.error('Fix DATABASE_URL in .env and ensure RDS is reachable.');
  }
});

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`Port ${PORT} is already in use. Change PORT in .env (e.g. 5001 or 3000).`);
    process.exit(1);
  }
  throw err;
});

process.on('SIGINT', async () => {
  const prisma = require('./db/prisma');
  await prisma.$disconnect();
  process.exit(0);
});
