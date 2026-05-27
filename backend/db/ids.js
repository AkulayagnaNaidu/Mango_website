const crypto = require('crypto');

function generateMangoUserId() {
  return `mango_user_${crypto.randomUUID()}`;
}

/** Customer-facing order number, e.g. VM-250519-A3F2C1 */
function generateMangoOrderId() {
  const d = new Date();
  const yy = String(d.getFullYear()).slice(-2);
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const suffix = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `VM-${yy}${mm}${dd}-${suffix}`;
}

module.exports = { generateMangoUserId, generateMangoOrderId };
