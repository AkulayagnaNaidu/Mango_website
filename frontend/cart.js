function getFreeShippingMin() {
  return (typeof getShippingSettings === "function"
    ? getShippingSettings().freeShippingMin
    : null) ?? 1999;
}

function renderShippingBar(subtotal) {
  let bar = document.getElementById("shipping-bar");
  if (!bar) {
    const left = document.querySelector(".cart-left");
    if (!left) return;
    bar = document.createElement("div");
    bar.id = "shipping-bar";
    bar.className = "shipping-bar";
    left.insertBefore(bar, document.getElementById("cart-items-list"));
  }

  const FREE_SHIPPING_MIN = getFreeShippingMin();
  if (subtotal >= FREE_SHIPPING_MIN || subtotal === 0) {
    bar.innerHTML = `<p><strong>🎉 You qualify for FREE delivery!</strong></p>`;
    return;
  }

  const remaining = FREE_SHIPPING_MIN - subtotal;
  const pct = Math.min(100, (subtotal / FREE_SHIPPING_MIN) * 100);
  bar.innerHTML = `
    <p>Add <strong>${formatPrice(remaining)}</strong> more for <strong>FREE delivery</strong></p>
    <div class="shipping-bar__track"><div class="shipping-bar__fill" style="width:${pct}%"></div></div>
  `;
}

function renderCart() {
  const cart = getCart();
  const listEl = document.getElementById("cart-items-list");
  const emptyEl = document.getElementById("cart-empty");
  const couponWrap = document.getElementById("cart-coupon-wrap");
  const countEl = document.getElementById("cart-item-count");
  const checkoutBtn = document.getElementById("btn-checkout");

  const itemCount = getCartItemCount(cart);
  countEl.textContent =
    itemCount === 1 ? "1 item in your cart" : `${itemCount} items in your cart`;

  if (checkoutBtn) {
    checkoutBtn.disabled = cart.length === 0;
  }

  const deliveryEst = document.getElementById("cart-delivery-estimate");
  if (deliveryEst) deliveryEst.hidden = cart.length === 0;

  if (cart.length === 0) {
    listEl.innerHTML = "";
    emptyEl.hidden = false;
    couponWrap.hidden = true;
    const bar = document.getElementById("shipping-bar");
    if (bar) bar.remove();
    updateSummary();
    return;
  }

  emptyEl.hidden = true;
  couponWrap.hidden = false;

  listEl.innerHTML = cart
    .map(
      (item) => `
    <article class="cart-item" data-id="${item.id}">
      ${
        item.productId || item.image
          ? `<img src="${typeof getProductDisplayImage === "function" ? getProductDisplayImage(item.productId, item.image) : item.image}" alt="${item.name}" class="cart-item__img" />`
          : `<div class="cart-item__img cart-item__img--placeholder">🥭</div>`
      }
      <div class="cart-item__info">
        <h3><a href="${typeof productPageUrl === "function" ? productPageUrl(item.productId) : `/product?id=${encodeURIComponent(item.productId)}`}">${item.name}</a></h3>
        <p class="cart-item__weight">Weight: ${item.weight}</p>
        <p class="cart-item__unit">${formatPrice(item.unitPrice)} each</p>
      </div>
      <div class="cart-item__right">
        <p class="cart-item__total">${formatPrice(item.unitPrice * item.quantity)}</p>
        <div class="cart-item__controls">
          <div class="cart-item__qty">
            <button type="button" data-action="minus" aria-label="Decrease quantity">−</button>
            <span>${item.quantity}</span>
            <button type="button" data-action="plus" aria-label="Increase quantity">+</button>
          </div>
          <button type="button" class="cart-item__remove" data-action="remove" aria-label="Remove item">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
          </button>
        </div>
      </div>
    </article>
  `
    )
    .join("");

  listEl.querySelectorAll(".cart-item").forEach((row) => {
    const id = row.dataset.id;
    const item = cart.find((i) => i.id === id);

    row.querySelector('[data-action="minus"]').addEventListener("click", () => {
      updateCartItem(id, item.quantity - 1);
      renderCart();
    });

    row.querySelector('[data-action="plus"]').addEventListener("click", () => {
      updateCartItem(id, item.quantity + 1);
      renderCart();
    });

    row.querySelector('[data-action="remove"]').addEventListener("click", () => {
      removeFromCart(id);
      showToast(`${item.name} removed from cart`, "info");
      renderCart();
    });
  });

  const { subtotal } = getCartTotals(cart);
  renderShippingBar(subtotal);
  updateSummary();
}

function updateSummary() {
  const { subtotal, discount, shipping, total } = getCartTotals();

  document.getElementById("sum-subtotal").textContent = formatPrice(subtotal);
  document.getElementById("sum-discount").textContent =
    discount > 0 ? `-${formatPrice(discount)}` : "-₹0";
  document.getElementById("sum-shipping").textContent =
    shipping === 0 ? "FREE" : formatPrice(shipping);
  document.getElementById("sum-total").textContent = formatPrice(total);
}

function initCoupon() {
  const input = document.getElementById("coupon-input");
  const hint = document.getElementById("coupon-hint");
  const applied = getAppliedCoupon();
  if (applied) input.value = applied;

  document.getElementById("coupon-apply").addEventListener("click", () => {
    const code = input.value.trim().toUpperCase();
    if (!code) {
      hint.textContent = "Please enter a coupon code.";
      hint.className = "cart-coupon__hint is-error";
      return;
    }

    const subtotal = getCartTotals().subtotal;
    const applyResult = (ok, message) => {
      if (ok) {
        setAppliedCoupon(code);
        hint.textContent = message || `Coupon "${code}" applied!`;
        hint.className = "cart-coupon__hint is-success";
        showToast(`Coupon ${code} applied — you saved money!`, "success");
      } else {
        setAppliedCoupon("");
        hint.textContent = message || "Invalid coupon code";
        hint.className = "cart-coupon__hint is-error";
        showToast(message || "Invalid coupon code", "error");
      }
      updateSummary();
    };

    if (typeof apiValidateCoupon === "function") {
      apiValidateCoupon(code, subtotal)
        .then((res) => applyResult(res.valid, res.message))
        .catch(() => {
          const codes = window.MANGO_COUPON_CODES || ["FRESH150", "MANGO150", "FARM10"];
          applyResult(codes.includes(code), codes.includes(code) ? null : "Invalid coupon code");
        });
      return;
    }

    const codes = window.MANGO_COUPON_CODES || ["FRESH150", "MANGO150", "FARM10"];
    applyResult(codes.includes(code));
  });
}

function initCheckout() {
  document.getElementById("btn-checkout").addEventListener("click", () => {
    const cart = getCart();
    if (cart.length === 0) {
      showToast("Your cart is empty — add some mangoes first!", "error");
      return;
    }
    if (!isLoggedIn()) {
      showToast("Please log in to continue to checkout", "info", 3500);
      goToLoginForCheckout();
      return;
    }
    window.location.href =
      typeof STORE_ROUTES !== "undefined" ? STORE_ROUTES.checkout : "/checkout";
  });
}

document.addEventListener("DOMContentLoaded", async () => {
  if (typeof initCatalog === "function") await initCatalog();
  updateCartBadge();
  if (typeof updateAuthHeader === "function") updateAuthHeader();
  renderCart();
  initCoupon();
  initCheckout();
});
