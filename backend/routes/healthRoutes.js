const express = require('express');
const userStore = require('../db/userStore');

const router = express.Router();

router.get('/db', async (req, res) => {
  try {
    const mode = userStore.getMode();

    if (mode === 'file') {
      const prisma = require('../db/prisma');
      const users = JSON.parse(
        require('fs').readFileSync(userStore.FILE_PATH, 'utf8'),
      );
      return res.json({
        success: true,
        database: 'local file',
        table: 'data/dev-users.json',
        orm: 'file fallback (RDS unreachable)',
        pgAdminHint: 'Fix RDS with: npm run aws:check',
        userCount: users.length,
        recentUsers: users.slice(-10).map(({ password: _, ...u }) => u),
      });
    }

    const prisma = require('../db/prisma');
    const [{ db, server_time: serverTime }] =
      await prisma.$queryRaw`SELECT current_database()::text AS db, NOW() AS server_time`;

    const recentUsers = await prisma.user.findMany({
      orderBy: { id: 'desc' },
      take: 10,
      select: {
        id: true,
        name: true,
        mobile_number: true,
        created_at: true,
      },
    });

    res.json({
      success: true,
      database: db,
      table: 'public.users',
      orm: 'prisma',
      pgAdminHint: `Databases → ${db} → Schemas → public → Tables → users`,
      serverTime,
      userCount: recentUsers.length,
      recentUsers,
    });
  } catch (error) {
    console.error('Health check failed:', error.message);
    res.status(500).json({
      success: false,
      message: 'Database connection failed',
      detail: error.message,
    });
  }
});

module.exports = router;
