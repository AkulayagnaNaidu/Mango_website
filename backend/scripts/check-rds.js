require('dotenv').config();
const net = require('net');
const { getDatabaseUrl } = require('../db/databaseUrl');

const http = require('../utils/httpClient');

async function getPublicIp() {
  try {
    const res = await http.get('https://api.ipify.org?format=json');
    const data = res.data;
    return data.ip;
  } catch {
    return '(could not detect — search "what is my ip" in browser)';
  }
}

function testPort(host, port, ms = 8000) {
  return new Promise((resolve) => {
    const socket = net.connect({ host, port });
    const timer = setTimeout(() => {
      socket.destroy();
      resolve(false);
    }, ms);

    socket.on('connect', () => {
      clearTimeout(timer);
      socket.end();
      resolve(true);
    });

    socket.on('error', () => {
      clearTimeout(timer);
      resolve(false);
    });
  });
}

async function main() {
  const raw = process.env.DATABASE_URL;
  if (!raw) {
    console.error('DATABASE_URL missing in .env');
    process.exit(1);
  }

  const url = new URL(raw);
  const ip = await getPublicIp();

  console.log('\n=== AWS RDS connection check ===\n');
  console.log('Host:    ', url.hostname);
  console.log('Database:', url.pathname.slice(1));
  console.log('Your IP: ', ip);
  console.log('');

  const reachable = await testPort(url.hostname, Number(url.port) || 5432);
  console.log(
    reachable
      ? '✅ Port 5432 is OPEN — RDS should work. Restart backend: npm start'
      : '❌ Port 5432 is BLOCKED — fix AWS security group (steps below)',
  );

  if (!reachable) {
    console.log(`
Fix in AWS Console (ap-southeast-2):

  1. RDS → Databases → database-1 → Status must be "Available"
  2. Connectivity → "Publicly accessible" = Yes
  3. Click the VPC security group link
  4. Inbound rules → Edit → Add rule:
       Type: PostgreSQL
       Port: 5432
       Source: ${ip}/32
     (Or "My IP" button — your IP changes on Wi‑Fi)
  5. Save rules, wait 30 seconds
  6. Run: npm run aws:check

Until RDS works, the app uses: data/dev-users.json (local fallback)
`);
  }

  console.log('');
}

main();
