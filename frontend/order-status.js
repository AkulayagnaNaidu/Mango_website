const TRACK_TIMELINE = [
  { label: "Order placed", statuses: ["pending", "created", "cod_pending", "paid", "confirmed", "packed", "out_for_delivery", "delivered"] },
  { label: "Order confirmed", statuses: ["paid", "confirmed", "packed", "out_for_delivery", "delivered"] },
  { label: "Packed at farm", statuses: ["packed", "out_for_delivery", "delivered"] },
  { label: "Out for delivery", statuses: ["out_for_delivery", "delivered"] },
  { label: "Delivered", statuses: ["delivered"] },
];

function renderTrackTimeline(status) {
  const el = document.getElementById("track-timeline");
  if (!el) return;
  const s = String(status || "").toLowerCase();
  if (s === "cancelled") {
    el.innerHTML = `<li class="is-current" style="color:#c62828">Order cancelled</li>`;
    return;
  }
  let currentFound = false;
  el.innerHTML = TRACK_TIMELINE.map((step) => {
    const isDone = step.statuses.includes(s);
    const isCurrent = !currentFound && isDone;
    if (isCurrent) currentFound = true;
    return `<li class="${isCurrent ? "is-current" : isDone ? "is-done" : ""}">${step.label}</li>`;
  }).join("");
}

function statusPillClass(status) {
  const s = String(status || "").toLowerCase();
  if (["delivered", "paid", "confirmed"].includes(s)) return "track-status-pill track-status-pill--delivered";
  if (["packed", "out_for_delivery"].includes(s)) return "track-status-pill track-status-pill--packed";
  if (s === "cancelled") return "track-status-pill track-status-pill--cancelled";
  return "track-status-pill track-status-pill--cod_pending";
}

async function lookupOrder(orderId) {
  const loading = document.getElementById("track-loading");
  const result = document.getElementById("track-result");
  const errEl = document.getElementById("track-error");
  const btn = document.getElementById("track-btn");

  errEl.hidden = true;
  result.hidden = true;
  loading.hidden = false;
  btn.disabled = true;

  try {
    const data = await apiGetOrder(orderId.trim());
    const o = data.order;
    loading.hidden = true;
    result.hidden = false;

    document.getElementById("track-order-display").textContent =
      typeof formatOrderDisplayId === "function" ? formatOrderDisplayId(o.id) : o.id;
    const pill = document.getElementById("track-status-pill");
    pill.textContent = String(o.status || "").replace(/_/g, " ");
    pill.className = statusPillClass(o.status);

    const ship = o.shipping || {};
    document.getElementById("track-shipping").innerHTML = `
      <div><dt>Name</dt><dd>${ship.fullName || "—"}</dd></div>
      <div><dt>Phone</dt><dd>${ship.phone || "—"}</dd></div>
      <div><dt>Address</dt><dd class="success-address">${ship.address || "—"}<br>${[ship.city, ship.state, ship.pincode].filter(Boolean).join(", ")}</dd></div>
      <div><dt>Location</dt><dd>${ship.deliveryLocation || ship.city || "—"}</dd></div>
    `;

    const items = Array.isArray(o.items) ? o.items : [];
    const itemsEl = document.getElementById("track-items");
    itemsEl.innerHTML =
      items.length === 0
        ? "<li><span>Items</span><span>—</span></li>"
        : items
            .map(
              (i) => `<li><span><strong>${i.name}</strong><br><span class="success-items__meta">× ${i.quantity || 1}</span></span><span></span></li>`
            )
            .join("");

    document.getElementById("track-total").textContent = o.amountFormatted || "—";
    renderTrackTimeline(o.status);

    history.replaceState(null, "", `?order=${encodeURIComponent(o.id)}`);
  } catch (err) {
    loading.hidden = true;
    errEl.textContent = err.message || "Order not found. Check your order ID.";
    errEl.hidden = false;
  } finally {
    btn.disabled = false;
  }
}

document.addEventListener("DOMContentLoaded", () => {
  updateCartBadge();
  if (typeof updateAuthHeader === "function") updateAuthHeader();

  const form = document.getElementById("track-form");
  const input = document.getElementById("track-order-id");
  const params = new URLSearchParams(window.location.search);
  const preset = params.get("order");
  if (preset) {
    input.value = preset;
    lookupOrder(preset);
  }

  form?.addEventListener("submit", (e) => {
    e.preventDefault();
    const id = input.value.trim();
    if (!id) return;
    lookupOrder(id);
  });
});
