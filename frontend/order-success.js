function formatStatusLabel(status) {
  const map = {
    pending: "Pending",
    cod_pending: "Pending",
    created: "Pending",
    confirmed: "Confirmed",
    paid: "Confirmed",
    packed: "Packed",
    out_for_delivery: "Out for delivery",
    delivered: "Delivered",
    cancelled: "Cancelled",
  };
  return map[status] || String(status || "").replace(/_/g, " ");
}

document.addEventListener("DOMContentLoaded", () => {
  if (!document.getElementById("success-content")) return;

  updateCartBadge();
  if (typeof updateAuthHeader === "function") updateAuthHeader();

  const emptyEl = document.getElementById("success-empty");
  const contentEl = document.getElementById("success-content");

  let order = {};
  try {
    order = JSON.parse(sessionStorage.getItem("last_order") || "{}");
  } catch (_) {}

  const rawId = order.orderId || order.id || "";
  const displayNumber =
    order.displayOrderNumber || (typeof formatOrderDisplayId === "function" ? formatOrderDisplayId(rawId) : rawId);

  if ((!displayNumber || displayNumber === "—") && !order.name) {
    if (emptyEl) emptyEl.hidden = false;
    if (contentEl) contentEl.hidden = true;
    return;
  }

  if (emptyEl) emptyEl.hidden = true;
  if (contentEl) contentEl.hidden = false;

  document.getElementById("success-title").textContent = "Order placed!";
  document.getElementById("success-msg").textContent = order.name
    ? `Thank you, ${order.name}! We've received your order.`
    : "Thank you! We've received your order.";

  document.getElementById("success-order-id").textContent = displayNumber || "—";

  const myOrdersLink = document.getElementById("success-my-orders-link");
  if (myOrdersLink && rawId) {
    const base = typeof STORE_ROUTES !== "undefined" ? STORE_ROUTES.myOrders : "/my-orders";
    myOrdersLink.href = `${base}?order=${encodeURIComponent(rawId)}`;
  }

  const statusEl = document.getElementById("success-payment-status");
  if (statusEl) {
    statusEl.hidden = false;
    if (order.paymentStatus === "paid" || order.paymentStatus === "confirmed") {
      statusEl.textContent = "Payment received";
      statusEl.className = "success-badge success-badge--paid";
    } else if (
      order.paymentStatus === "cod_pending" ||
      order.paymentStatus === "pending" ||
      order.payment === "Cash on Delivery"
    ) {
      statusEl.textContent = "Cash on Delivery — pay when your order arrives";
      statusEl.className = "success-badge success-badge--cod";
    } else {
      statusEl.textContent = formatStatusLabel(order.paymentStatus);
      statusEl.className = "success-badge success-badge--paid";
    }
  }
});
