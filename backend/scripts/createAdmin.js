/**
 * Create an admin user in the database (no default account on server start).
 *
 * Usage:
 *   node scripts/createAdmin.js <username> <password> [displayName] [email]
 *
 * Example:
 *   npm run admin:create -- yagna MySecurePass123 "Yagna Admin" yagna@example.com
 */
require('dotenv').config();
const bcrypt = require('bcrypt');
const prisma = require('../db/prisma');
const { generateMangoUserId } = require('../db/ids');

function adminId() {
  return generateMangoUserId().replace('mango_user_', 'mango_admin_');
}

async function main() {
  const username = String(process.argv[2] || '').trim().toLowerCase();
  const password = String(process.argv[3] || '');
  const name = String(process.argv[4] || '').trim() || username;
  const email = process.argv[5] ? String(process.argv[5]).trim().toLowerCase() : null;

  if (!username || username.length < 2) {
    console.error('Usage: npm run admin:create -- <username> <password> [displayName] [email]');
    process.exit(1);
  }
  if (!password || password.length < 6) {
    console.error('Password is required (min 6 characters).');
    process.exit(1);
  }

  const existing = await prisma.admin.findUnique({ where: { username } });
  if (existing) {
    console.error(`Admin "${username}" already exists.`);
    process.exit(1);
  }

  if (email) {
    const emailTaken = await prisma.admin.findUnique({ where: { email } });
    if (emailTaken) {
      console.error(`Email "${email}" is already in use.`);
      process.exit(1);
    }
  }

  const hash = await bcrypt.hash(password, 10);
  const admin = await prisma.admin.create({
    data: {
      id: adminId(),
      username,
      name,
      email,
      password: hash,
    },
  });

  console.log(`Admin created: ${admin.username} (${admin.name})`);
  console.log('Sign in at http://localhost:3001 with that username and password.');
}

main()
  .catch((err) => {
    console.error(err.message || err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
