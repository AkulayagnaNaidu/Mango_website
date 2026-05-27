require('dotenv').config();
const { getDatabaseUrl } = require('../db/databaseUrl');

async function main() {
  const url = new URL(getDatabaseUrl());
  console.log('Testing connection to:');
  console.log('  Host:', url.hostname);
  console.log('  Database:', url.pathname.slice(1));
  console.log('  SSL:', url.searchParams.get('sslmode') || 'off');

  const { PrismaClient } = require('@prisma/client');
  const prisma = new PrismaClient({
    datasources: { db: { url: getDatabaseUrl() } },
  });

  try {
    const count = await prisma.user.count();
    console.log('\nSuccess — connected via Prisma.');
    console.log(`Users in public.users: ${count}`);
  } catch (error) {
    console.error('\nConnection failed:', error.message);

    if (error.message.includes("Can't reach database server")) {
      console.error(`
AWS RDS checklist:
  1. RDS instance status is "Available" (not stopped)
  2. "Publicly accessible" = Yes (if connecting from your laptop)
  3. Security group inbound rule: PostgreSQL (5432) from your IP
     (Your IP changes on Wi‑Fi — update the rule if it worked before)
  4. .env DATABASE_URL ends with /Mango_user_data
  5. DB_SSL=true in .env
`);
    }

    process.exit(1);
  } finally {
    await prisma.$disconnect();
  }
}

main();
