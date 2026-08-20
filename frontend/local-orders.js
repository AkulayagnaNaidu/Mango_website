const LOCAL_ORDERS_KEY = "mangoharvest_orders";

function generateLocalOrderId() {
  const d = new Date();
  const yy = String(d.getFullYear()).slice(-2);
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  const suffix = Math.random().toString(16).slice(2, 8).toUpperCase().padEnd(6, "A");
  return `VM-${yy}${mm}${dd}-${suffix}`;
}

function isLocalUserId(id) {
  return String(id || "").startsWith("mango_local_");
}

function generateLocalUserId() {
  return `mango_local_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

function getLocalOrders() {
  try {
    const rows = JSON.parse(localStorage.getItem(LOCAL_ORDERS_KEY) || "[]");
    return Array.isArray(rows) ? rows : [];
  } catch {
    return [];
  }
}

function writeLocalOrders(orders) {
  localStorage.setItem(LOCAL_ORDERS_KEY, JSON.stringify(orders.slice(0, 80)));
}

function saveLocalOrder(order) {
  if (!order?.id) return null;
  const orders = getLocalOrders().filter((o) => o.id !== order.id);
  orders.unshift(order);
  writeLocalOrders(orders);
  return order;
}

function orderMatchesUser(order, user) {
  if (!user) return true;
  if (order.userId && user.id && String(order.userId) === String(user.id)) return true;
  const ship = order.shipping || {};
  const phone = String(user.phone || user.mobile_number || "").replace(/\D/g, "").slice(-10);
  const shipPhone = String(ship.phone || "").replace(/\D/g, "").slice(-10);
  if (phone && shipPhone && phone === shipPhone) return true;
  const email = String(user.email || "").trim().toLowerCase();
  const shipEmail = String(ship.email || "").trim().toLowerCase();
  if (email && shipEmail && email === shipEmail) return true;
  return false;
}

function getLocalOrdersForUser(user) {
  const all = getLocalOrders();
  if (!user?.id && !user?.phone && !user?.email) return all;
  return all.filter((o) => orderMatchesUser(o, user));
}

function buildStoredOrder({
  orderId,
  userId,
  shipping,
  cart,
  total,
  payment,
  status,
}) {
  const amount = Number(total) || 0;
  return {
    id: orderId,
    userId: userId || null,
    status: status || "pending",
    payment_method: payment,
    amountFormatted: typeof formatPrice === "function" ? formatPrice(amount) : `₹${amount}`,
    items: (cart || []).map((i) => ({
      name: i.name,
      weight: i.weight,
      quantity: i.quantity,
      unitPrice: i.unitPrice,
    })),
    shipping: shipping || {},
    created_at: new Date().toISOString(),
    local: true,
  };
}
