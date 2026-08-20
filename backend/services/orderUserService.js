const prisma = require('../db/prisma');
const userStore = require('../db/userStore');

function normalizeOrderPhone(phone) {
  return String(phone || '').replace(/\D/g, '').slice(-10);
}

function normalizeEmail(email) {
  return email ? String(email).trim().toLowerCase() : '';
}

function orderMatchesContact(order, phone, email) {
  const ship = order.shipping_json || {};
  const shipPhone = normalizeOrderPhone(ship.phone);
  const shipEmail = normalizeEmail(ship.email);
  if (phone && shipPhone && shipPhone === phone) return true;
  if (email && shipEmail && shipEmail === email) return true;
  return false;
}

async function findUserRecord(userId) {
  if (!userId) return null;
  let user = await userStore.findById(userId);
  if (!user) {
    user = await prisma.user.findUnique({ where: { id: userId } });
  }
  return user;
}

/** Resolve DB user id from session id and/or checkout contact details */
async function resolveUserIdForOrder(userId, shipping = {}) {
  const fromId = await findUserRecord(userId);
  if (fromId) return fromId.id;

  const phone = normalizeOrderPhone(shipping.phone);
  if (phone) {
    const byPhone = await userStore.findByMobile(phone);
    if (byPhone) return byPhone.id;
  }

  const email = normalizeEmail(shipping.email);
  if (email) {
    const byEmail = await userStore.findByEmail(email);
    if (byEmail) return byEmail.id;
  }

  return null;
}

/** Attach past guest orders (same phone/email) to this user account */
async function linkOrphanOrdersToUser(userId, phoneInput, emailInput) {
  if (!userId) return 0;

  const user = await findUserRecord(userId);
  if (!user) return 0;

  let phone = phoneInput ? normalizeOrderPhone(phoneInput) : null;
  let email = normalizeEmail(emailInput);
  if (!phone && user.mobile_number) phone = normalizeOrderPhone(user.mobile_number);
  if (!email && user.email) email = normalizeEmail(user.email);

  if (!phone && !email) return 0;

  const orphans = await prisma.order.findMany({
    where: { user_id: null },
    orderBy: { created_at: 'desc' },
    take: 200,
  });

  let linked = 0;
  for (const order of orphans) {
    if (!orderMatchesContact(order, phone, email)) continue;
    await prisma.order.update({
      where: { id: order.id },
      data: { user_id: user.id },
    });
    linked += 1;
  }

  return linked;
}

async function fetchOrdersByUserId(userId) {
  if (!userId) return [];
  return prisma.order.findMany({
    where: { user_id: userId },
    orderBy: { created_at: 'desc' },
    take: 50,
  });
}

async function fetchOrdersByContact(phoneInput, emailInput) {
  const phone = phoneInput ? normalizeOrderPhone(phoneInput) : '';
  const email = normalizeEmail(emailInput);
  if (!phone && !email) return [];

  const rows = await prisma.order.findMany({
    orderBy: { created_at: 'desc' },
    take: 80,
  });
  return rows.filter((order) => orderMatchesContact(order, phone, email));
}

module.exports = {
  normalizeOrderPhone,
  normalizeEmail,
  findUserRecord,
  resolveUserIdForOrder,
  linkOrphanOrdersToUser,
  fetchOrdersByUserId,
  fetchOrdersByContact,
};
