function formatStatus(status) {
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

function statusClass(status) {
  const s = String(status || "").toLowerCase();
  if (s === "delivered") return "order-history-card__status--delivered";
  if (s === "cancelled") return "order-history-card__status--cancelled";
  if (s === "packed" || s === "out_for_delivery") return "order-history-card__status--shipping";
  return "order-history-card__status--pending";
}

function renderOrderItems(items) {
  if (!Array.isArray(items) || !items.length) {
    return "<p class=\"order-history-card__meta\">—</p>";
  }
  return `<ul class="order-history-card__items">
    ${items
      .map(
        (i) =>
          `<li><strong>${escapeHtml(i.name || "Mango")}</strong> — ${escapeHtml(i.weight || "")} × ${i.quantity || 1} box${(i.quantity || 1) !== 1 ? "es" : ""}</li>`
      )
      .join("")}
  </ul>`;
}

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function renderOrderCard(order, highlight) {
  const ship = order.shipping || {};
  const date = order.created_at
    ? new Date(order.created_at).toLocaleString("en-IN", {
        dateStyle: "medium",
        timeStyle: "short",
      })
    : "—";

  const displayId =
    order.displayOrderNumber ||
    (typeof formatOrderDisplayId === "function" ? formatOrderDisplayId(order.id) : order.id);

  return `<article class="order-history-card${highlight ? " order-history-card--highlight" : ""}" data-order-id="${escapeHtml(order.id)}">
    <p class="order-history-card__label">Order number</p>
    <div class="order-history-card__order-id">${escapeHtml(displayId)}</div>
    <div class="order-history-card__head">
      <p class="order-history-card__meta">${date} · ${escapeHtml(order.amountFormatted || "")}</p>
      <span class="order-history-card__status ${statusClass(order.status)}">${formatStatus(order.status)}</span>
    </div>
    ${renderOrderItems(order.items)}
    <p class="order-history-card__meta"><strong>Payment:</strong> ${order.payment_method === "cod" ? "Cash on Delivery" : escapeHtml(order.payment_method || "—")}</p>
    <p class="order-history-card__meta"><strong>Delivery:</strong> ${escapeHtml(ship.deliveryLocation || ship.city || "—")}</p>
    ${ship.address ? `<p class="order-history-card__meta">${escapeHtml(ship.address)}</p>` : ""}
    <div class="order-history-card__actions">
      <button type="button" class="btn btn--outline btn--sm btn-refresh-order" data-order-id="${escapeHtml(order.id)}">Refresh status</button>
    </div>
  </article>`;
}

function mergeOrders(apiOrders, extraOrders) {
  const seen = new Set();
  const merged = [];
  for (const o of [...(apiOrders || []), ...(extraOrders || [])]) {
    const id = o.id || o.orderId;
    if (!id || seen.has(id)) continue;
    seen.add(id);
    merged.push({ ...o, id });
  }
  merged.sort((a, b) => {
    const ta = a.created_at ? new Date(a.created_at) : 0;
    const tb = b.created_at ? new Date(b.created_at) : 0;
    return tb - ta;
  });
  return merged;
}

function orderFromLastSession() {
  try {
    const last = JSON.parse(sessionStorage.getItem("last_order") || "{}");
    if (!last.orderId || String(last.orderId).startsWith("mango_user_")) return null;
    return {
      id: last.orderId,
      displayOrderNumber: last.displayOrderNumber,
      status: last.paymentStatus || "pending",
      payment_method: last.payment === "Cash on Delivery" ? "cod" : last.payment,
      amountFormatted: last.total,
      items: last.cartItems || [],
      shipping: {
        fullName: last.name,
        phone: last.phone,
        email: last.email,
        address: last.address,
        city: last.city,
        state: last.state,
        pincode: last.pincode,
        deliveryLocation: last.deliveryLocation,
      },
      created_at: last.placedAt || new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

async function loadMyOrders() {
  let user =
    typeof refreshSessionFromServer === "function"
      ? await refreshSessionFromServer()
      : getCurrentUser();

  if (!user?.id) {
    const localOnly =
      typeof getLocalOrders === "function" ? getLocalOrders() : [];
    if (!localOnly.length) {
      throw new Error("Please log in to view your orders.");
    }
  }

  if (typeof syncAccountOrders === "function") {
    await syncAccountOrders(user);
  }

  const loading = document.getElementById("my-orders-loading");
  const empty = document.getElementById("my-orders-empty");
  const list = document.getElementById("my-orders-list");

  loading.hidden = false;
  loading.textContent = "Loading your orders…";
  empty.hidden = true;
  list.innerHTML = "";

  const params = new URLSearchParams(window.location.search);
  const highlightId = params.get("order");

  let apiOrders = [];
  if (typeof apiGetUserOrders === "function" && (user?.id || user?.phone || user?.email || user?.mobile_number)) {
    try {
      const data = await apiGetUserOrders(
        user?.id,
        user?.phone || user?.mobile_number,
        user?.email
      );
      apiOrders = data.orders || [];
    } catch (err) {
      console.warn("Could not load server orders:", err.message || err);
    }
  }

  const localOrders =
    typeof getLocalOrdersForUser === "function"
      ? getLocalOrdersForUser(user)
      : typeof getLocalOrders === "function"
        ? getLocalOrders()
        : [];
  let orders = mergeOrders(apiOrders, localOrders);

  const lastSession = orderFromLastSession();
  if (lastSession) {
    orders = mergeOrders(orders, [lastSession]);
  }

  if (highlightId && !orders.some((o) => o.id === highlightId)) {
    try {
      const one = await apiGetOrder(highlightId);
      if (one.order) orders = mergeOrders(orders, [one.order]);
    } catch (_) {}
  }

  loading.hidden = true;

  if (!orders.length) {
    empty.hidden = false;
    return;
  }

  list.innerHTML = orders
    .map((o) => renderOrderCard(o, highlightId && o.id === highlightId))
    .join("");

  if (highlightId) {
    const el = list.querySelector(`[data-order-id="${highlightId}"]`);
    el?.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  list.querySelectorAll(".btn-refresh-order").forEach((btn) => {
    btn.addEventListener("click", async () => {
      btn.disabled = true;
      try {
        const res = await apiGetOrder(btn.dataset.orderId);
        const card = list.querySelector(`[data-order-id="${btn.dataset.orderId}"]`);
        const statusEl = card?.querySelector(".order-history-card__status");
        if (statusEl && res.order) {
          statusEl.textContent = formatStatus(res.order.status);
          statusEl.className = `order-history-card__status ${statusClass(res.order.status)}`;
          showToast("Status updated", "success");
        }
      } catch (err) {
        showToast(err.message, "error");
      } finally {
        btn.disabled = false;
      }
    });
  });
}

document.addEventListener("DOMContentLoaded", async () => {
  updateCartBadge();
  if (typeof updateAuthHeader === "function") updateAuthHeader();

  if (!isLoggedIn() && !(typeof getLocalOrders === "function" && getLocalOrders().length)) {
    const dest =
      (typeof STORE_ROUTES !== "undefined" ? STORE_ROUTES.myOrders : "/my-orders") +
      window.location.search;
    setAuthRedirect(dest);
    window.location.href =
      typeof authPageUrl === "function"
        ? authPageUrl("login", dest)
        : `/login?redirect=${encodeURIComponent(dest)}`;
    return;
  }

  const user = typeof refreshSessionFromServer === "function" ? await refreshSessionFromServer() : getCurrentUser();
  if (!user && !(typeof getLocalOrders === "function" && getLocalOrders().length)) {
    const dest = typeof STORE_ROUTES !== "undefined" ? STORE_ROUTES.myOrders : "/my-orders";
    window.location.href =
      typeof authPageUrl === "function"
        ? authPageUrl("login", dest)
        : `/login?redirect=${encodeURIComponent(dest)}`;
    return;
  }

  const refreshBtn = document.getElementById("btn-refresh-orders");
  refreshBtn?.addEventListener("click", () => loadMyOrders().catch(onError));

  function onError(err) {
    if (
      err?.status === 401 ||
      /log in again|account not found|please sign in/i.test(String(err.message || ""))
    ) {
      if (typeof logoutUser === "function") logoutUser();
      const dest = typeof STORE_ROUTES !== "undefined" ? STORE_ROUTES.myOrders : "/my-orders";
    window.location.href =
      typeof authPageUrl === "function"
        ? authPageUrl("login", dest)
        : `/login?redirect=${encodeURIComponent(dest)}`;
      return;
    }
    const loading = document.getElementById("my-orders-loading");
    loading.hidden = false;
    const hint =
      err.status === 404
        ? "Orders API not found. Restart backend: cd backend && npm start"
        : err.message || "Could not load orders.";
    loading.textContent = hint;
    showToast(hint, "error");
  }

  try {
    await loadMyOrders();
  } catch (err) {
    onError(err);
  }

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && isLoggedIn()) {
      loadMyOrders().catch(() => {});
    }
  });
});
