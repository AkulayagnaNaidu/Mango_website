/**
 * Builds DATABASE_URL for Prisma / pg with SSL params required by AWS RDS.
 */
function getDatabaseUrl() {
  const raw = process.env.DATABASE_URL;
  if (!raw) {
    throw new Error('DATABASE_URL is not set in .env');
  }

  const url = new URL(raw);

  if (process.env.DB_SSL === 'true') {
    url.searchParams.set('sslmode', 'require');
  }

  if (!url.searchParams.has('connect_timeout')) {
    url.searchParams.set('connect_timeout', '60');
  }

  if (!url.searchParams.has('pool_timeout')) {
    url.searchParams.set('pool_timeout', '60');
  }

  return url.toString();
}

module.exports = { getDatabaseUrl };
