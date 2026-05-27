const fs = require('fs');
const path = require('path');
const bcrypt = require('bcrypt');
const prisma = require('./prisma');
const { generateMangoUserId } = require('./ids');

const FILE_PATH = path.join(__dirname, '..', 'data', 'dev-users.json');
const USE_RDS_ONLY = process.env.USE_RDS_ONLY !== 'false';

let mode = 'prisma';

function readFileUsers() {
  if (!fs.existsSync(FILE_PATH)) return [];
  try {
    return JSON.parse(fs.readFileSync(FILE_PATH, 'utf8'));
  } catch {
    return [];
  }
}

async function detectMode() {
  if (process.env.FORCE_FILE_DB === 'true') {
    mode = 'file';
    console.warn('FORCE_FILE_DB=true — using local file only');
    return mode;
  }

  try {
    await Promise.race([
      prisma.$queryRaw`SELECT 1`,
      new Promise((_, reject) =>
        setTimeout(() => reject(new Error('timeout')), 15000),
      ),
    ]);
    mode = 'prisma';
    console.log('Connected to AWS RDS (Mango_user_data) — signups save to pgAdmin users table');
  } catch (err) {
    if (USE_RDS_ONLY) {
      mode = 'prisma';
      console.error('');
      console.error('❌ AWS RDS required but not reachable:', err.message);
      console.error('   Run: npm run aws:check');
      console.error('');
      throw err;
    }

    mode = 'file';
    console.warn('');
    console.warn('⚠️  AWS RDS not reachable — using local file DB: data/dev-users.json');
    console.warn('   Run: npm run aws:check  then restart backend');
    console.warn('');
  }

  return mode;
}

function getMode() {
  return mode;
}

function normalizeEmail(email) {
  return email ? String(email).trim().toLowerCase() : null;
}

async function findByMobile(mobile_number) {
  if (mode === 'prisma') {
    return prisma.user.findUnique({ where: { mobile_number } });
  }

  return readFileUsers().find((u) => u.mobile_number === mobile_number) ?? null;
}

async function findByEmail(email) {
  const normalized = normalizeEmail(email);
  if (!normalized) return null;

  if (mode === 'prisma') {
    return prisma.user.findUnique({ where: { email: normalized } });
  }

  return readFileUsers().find((u) => u.email === normalized) ?? null;
}

async function findById(id) {
  if (mode === 'prisma') {
    return prisma.user.findUnique({ where: { id } });
  }

  return readFileUsers().find((u) => u.id === id) ?? null;
}

async function createUser({ name, mobile_number, password, email }) {
  const hashedPassword = await bcrypt.hash(password, 10);
  const id = generateMangoUserId();
  const normalizedEmail = normalizeEmail(email);

  const data = {
    id,
    name,
    mobile_number,
    password: hashedPassword,
    email: normalizedEmail,
  };

  if (mode === 'prisma') {
    return prisma.user.create({ data });
  }

  const users = readFileUsers();
  const user = {
    ...data,
    created_at: new Date().toISOString(),
  };
  users.push(user);
  fs.mkdirSync(path.dirname(FILE_PATH), { recursive: true });
  fs.writeFileSync(FILE_PATH, JSON.stringify(users, null, 2));
  return user;
}

async function updatePassword(id, hashedPassword) {
  if (mode === 'prisma') {
    return prisma.user.update({ where: { id }, data: { password: hashedPassword } });
  }

  const users = readFileUsers();
  const idx = users.findIndex((u) => u.id === id);
  if (idx >= 0) {
    users[idx].password = hashedPassword;
    fs.writeFileSync(FILE_PATH, JSON.stringify(users, null, 2));
  }
}

async function countUsers() {
  if (mode === 'prisma') {
    return prisma.user.count();
  }
  return readFileUsers().length;
}

module.exports = {
  detectMode,
  getMode,
  findByMobile,
  findByEmail,
  findById,
  createUser,
  updatePassword,
  countUsers,
  FILE_PATH,
};
