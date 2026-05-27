const userStore = require('./userStore');

async function verifyDatabase() {
  if (!process.env.DATABASE_URL) {
    throw new Error('DATABASE_URL is missing in .env');
  }

  const storeMode = await userStore.detectMode();

  if (storeMode === 'file') {
    const count = await userStore.countUsers();
    return {
      database: 'local file (data/dev-users.json)',
      userCount: count,
      mode: 'file',
    };
  }

  const prisma = require('./prisma');
  const [{ db }] = await prisma.$queryRaw`SELECT current_database()::text AS db`;
  const userCount = await prisma.user.count();

  console.log(
    `pgAdmin: Databases → ${db} → Schemas → public → Tables → users`,
  );

  return { database: db, userCount, mode: 'prisma' };
}

module.exports = { verifyDatabase };
