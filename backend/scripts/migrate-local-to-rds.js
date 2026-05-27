/**
 * Copies users from data/dev-users.json into AWS RDS (Mango_user_data.users).
 */
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const prisma = require('../db/prisma');

const FILE_PATH = path.join(__dirname, '..', 'data', 'dev-users.json');

async function main() {
  if (!fs.existsSync(FILE_PATH)) {
    console.log('No local file to migrate.');
    process.exit(0);
  }

  const localUsers = JSON.parse(fs.readFileSync(FILE_PATH, 'utf8'));
  if (!localUsers.length) {
    console.log('Local file is empty.');
    process.exit(0);
  }

  let imported = 0;
  let skipped = 0;

  for (const u of localUsers) {
    const exists = await prisma.user.findUnique({
      where: { mobile_number: u.mobile_number },
    });

    if (exists) {
      console.log(`Skip (exists): ${u.mobile_number} — ${u.name}`);
      skipped++;
      continue;
    }

    await prisma.user.create({
      data: {
        name: u.name,
        mobile_number: u.mobile_number,
        password: u.password,
        created_at: u.created_at ? new Date(u.created_at) : undefined,
      },
    });
    console.log(`Imported: ${u.mobile_number} — ${u.name}`);
    imported++;
  }

  const total = await prisma.user.count();
  console.log(`\nDone. Imported: ${imported}, skipped: ${skipped}, total in RDS: ${total}`);
  await prisma.$disconnect();
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
