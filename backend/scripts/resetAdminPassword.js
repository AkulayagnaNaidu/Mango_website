/**
 * Reset an admin user's password.
 *
 * Usage:
 *   npm run admin:reset-password -- <username> <newPassword>
 */
require('dotenv').config();
const bcrypt = require('bcrypt');
const prisma = require('../db/prisma');

async function main() {
  const username = String(process.argv[2] || '').trim().toLowerCase();
  const password = String(process.argv[3] || '');

  if (!username || !password) {
    console.error('Usage: npm run admin:reset-password -- <username> <newPassword>');
    process.exit(1);
  }

  if (password.length < 6) {
    console.error('Password must be at least 6 characters.');
    process.exit(1);
  }

  const admin = await prisma.admin.findUnique({ where: { username } });
  if (!admin) {
    console.error(`No admin user "${username}" found.`);
    process.exit(1);
  }

  const hash = await bcrypt.hash(password, 10);
  await prisma.admin.update({
    where: { id: admin.id },
    data: { password: hash },
  });

  console.log(`Password updated for admin "${username}".`);
}

main()
  .catch((e) => {
    console.error(e.message || e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
