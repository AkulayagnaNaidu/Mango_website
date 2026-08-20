function buildShippingPayload(form, deliveryLoc) {
  const data = new FormData(form);
  return {
    fullName: data.get("fullName"),
    email: data.get("email"),
    phone: normalizePhone(data.get("phone")),
    address: data.get("address"),
    city: data.get("city"),
    state: data.get("state"),
    country: data.get("country"),
    pincode: data.get("pincode"),
    deliveryLocation: deliveryLoc?.city || data.get("city"),
    estimatedDelivery: getEstimatedDelivery(),
  };
}

function saveLastOrder(orderPayload) {
  sessionStorage.setItem("last_order", JSON.stringify(orderPayload));
}

function finishOrder(orderPayload) {
  sessionStorage.removeItem("checkout_form");
  saveLastOrder(orderPayload);
  clearCart();
  window.location.href =
    typeof STORE_ROUTES !== "undefined" ? STORE_ROUTES.orderSuccess : "/order-success";
}

function openRazorpayCheckout({ keyId, razorpayOrderId, amount, orderId, shipping }) {
  return new Promise((resolve, reject) => {
    if (typeof Razorpay === "undefined") {
      reject(new Error("Razorpay checkout could not load. Check your connection."));
      return;
    }

    const options = {
      key: keyId,
      amount,
      currency: "INR",
      name: "Village Mangoes",
      description: "Farm-fresh mango order",
      order_id: razorpayOrderId,
      prefill: {
        name: shipping.fullName,
        email: shipping.email,
        contact: shipping.phone,
      },
      theme: { color: "#ffc107" },
      handler: async (response) => {
        try {
          await apiVerifyPayment({
            orderId,
            razorpay_order_id: response.razorpay_order_id,
            razorpay_payment_id: response.razorpay_payment_id,
            razorpay_signature: response.razorpay_signature,
          });
          resolve(response);
        } catch (err) {
          reject(err);
        }
      },
      modal: {
        ondismiss: () => reject(new Error("Payment cancelled")),
      },
    };

    const rzp = new Razorpay(options);
    rzp.on("payment.failed", (res) => {
      reject(new Error(res.error?.description || "Payment failed"));
    });
    rzp.open();
  });
}

function renderAuthNotice() {
  const notice = document.getElementById("auth-notice");
  const welcome = document.getElementById("checkout-welcome");
  if (!notice) return;

  if (isLoggedIn()) {
    notice.hidden = true;
    const user = getCurrentUser();
    if (welcome && user) {
      welcome.hidden = false;
      welcome.innerHTML = `Hi <strong>${user.name.split(" ")[0]}</strong> — review your details and place your order. Delivery by <strong>${getEstimatedDelivery()}</strong>.`;
    }
    return;
  }

  if (welcome) welcome.hidden = true;
  notice.hidden = false;
  notice.innerHTML = `
    <span><strong>Almost there!</strong> Please <a href="${typeof authPageUrl === "function" ? authPageUrl("login", "/checkout") : "/login?redirect=%2Fcheckout"}">login</a> or
    <a href="${typeof authPageUrl === "function" ? authPageUrl("signup", "/checkout") : "/signup?redirect=%2Fcheckout"}">sign up</a> to complete your booking. Your cart is saved.</span>
  `;
}

function renderCheckoutSummary() {
  const cart = getCart();
  const itemsEl = document.getElementById("checkout-items");
  const layout = document.querySelector(".checkout-layout");

  if (cart.length === 0) {
    layout.innerHTML = `
      <div class="checkout-empty">
        <p>Your cart is empty. Add items before checkout.</p>
        <a href="/#products" class="btn btn--yellow">Shop Mangoes</a>
      </div>
    `;
    return;
  }

  itemsEl.innerHTML = cart
    .map(
      (item) => `
    <div class="checkout-item">
      ${
        item.productId || item.image
          ? `<img src="${typeof getProductDisplayImage === "function" ? getProductDisplayImage(item.productId, item.image) : item.image}" alt="${item.name}" class="checkout-item__img" />`
          : `<div class="checkout-item__img checkout-item__img--placeholder">🥭</div>`
      }
      <div class="checkout-item__info">
        <strong>${item.name}</strong>
        <span>${item.weight} × ${item.quantity}</span>
      </div>
      <span class="checkout-item__price">${formatPrice(item.unitPrice * item.quantity)}</span>
    </div>
  `
    )
    .join("");

  const { subtotal, discount, shipping, total } = getCartTotals(cart);
  document.getElementById("co-subtotal").textContent = formatPrice(subtotal);
  document.getElementById("co-discount").textContent =
    discount > 0 ? `-${formatPrice(discount)}` : "-₹0";
  document.getElementById("co-shipping").textContent =
    shipping === 0 ? "FREE" : formatPrice(shipping);
  document.getElementById("co-total").textContent = formatPrice(total);
}

function getSelectedPaymentMethod() {
  return document.querySelector('input[name="payment"]:checked')?.value || "cod";
}

function initPaymentOptions() {
  const options = document.querySelectorAll(".payment-option");
  const secureNote = document.getElementById("payment-secure-note");
  const orderHint = document.querySelector(".btn-place-order__hint");
  const orderLabel = document.querySelector(".btn-place-order__label");

  function updatePaymentUI() {
    const method = getSelectedPaymentMethod();
    if (secureNote) {
      if (method === "cod") {
        secureNote.innerHTML =
          '<span class="payment-secure__badge payment-secure__badge--cod">COD</span> Pay cash when your order is delivered';
      } else if (method === "upi") {
        secureNote.innerHTML = `
          <span class="payment-secure__badge">UPI</span>
          Pay at <a href="https://razorpay.me/@akulayagna" target="_blank" rel="noopener noreferrer">razorpay.me/@akulayagna</a> after placing order
        `;
      } else {
        secureNote.innerHTML = `
          <span class="payment-secure__badge">Razorpay</span>
          Cards, UPI, netbanking &amp; wallets — encrypted checkout
        `;
      }
    }
    if (orderHint) {
      orderHint.textContent =
        method === "cod"
          ? "Confirm order — pay on delivery"
          : method === "upi"
            ? "Place order — pay via UPI link"
            : "Pay securely via Razorpay";
    }
    if (orderLabel) {
      orderLabel.textContent = method === "cod" ? "Place COD Order" : "Place Order";
    }
  }

  options.forEach((opt) => {
    const radio = opt.querySelector('input[type="radio"]');
    opt.addEventListener("click", () => {
      options.forEach((o) => o.classList.remove("is-selected"));
      opt.classList.add("is-selected");
      if (radio) radio.checked = true;
      updatePaymentUI();
    });
    radio?.addEventListener("change", updatePaymentUI);
  });

  updatePaymentUI();
}

function loadSavedForm() {
  try {
    const saved = JSON.parse(sessionStorage.getItem("checkout_form") || "{}");
    const form = document.getElementById("checkout-form");
    if (!form || !saved) return;
    Object.keys(saved).forEach((key) => {
      const field = form.elements[key];
      if (field) field.value = saved[key];
    });
  } catch (_) {}
}

function saveFormDraft(form) {
  const data = Object.fromEntries(new FormData(form));
  sessionStorage.setItem("checkout_form", JSON.stringify(data));
}

function buildOrderSuccessPayload({ orderId, shipping, total, paymentLabel, cart, status }) {
  const place =
    shipping.country && shipping.country !== "India"
      ? `${shipping.city}, ${shipping.country}`
      : `${shipping.city}, ${shipping.state}`;

  const displayOrderNumber =
    typeof formatOrderDisplayId === "function" ? formatOrderDisplayId(orderId) : orderId;

  return {
    orderId,
    displayOrderNumber,
    name: shipping.fullName,
    email: shipping.email,
    city: shipping.city,
    state: shipping.state,
    country: shipping.country,
    pincode: shipping.pincode,
    deliveryLocation: shipping.deliveryLocation,
    address: shipping.address,
    phone: shipping.phone,
    total: formatPrice(total),
    payment: paymentLabel,
    paymentStatus: status || "confirmed",
    items: getCartItemCount(cart),
    cartItems: cart.map((i) => ({
      name: i.name,
      weight: i.weight,
      quantity: i.quantity,
      unitPrice: i.unitPrice,
      lineTotal: i.unitPrice * i.quantity,
    })),
    estimatedDelivery: shipping.estimatedDelivery,
    detailLine: `${getCartItemCount(cart)} item(s) · ${paymentLabel} · ${place}`,
    placedAt: new Date().toISOString(),
  };
}

function persistPlacedOrder({ orderId, shipping, total, payment, paymentLabel, cart, status, userId }) {
  if (typeof saveLocalOrder === "function") {
    saveLocalOrder(
      buildStoredOrder({
        orderId,
        userId,
        shipping,
        cart,
        total,
        payment,
        status,
      })
    );
  }
  finishOrder(
    buildOrderSuccessPayload({
      orderId,
      shipping,
      total,
      paymentLabel,
      cart,
      status,
    })
  );
}

function ensureCheckoutUser(shipping) {
  const existing = getCurrentUser();
  if (existing?.id) return existing;
  if (typeof saveSession !== "function") return { id: null, name: shipping.fullName };
  return (
    saveSession({
      id: typeof generateLocalUserId === "function" ? generateLocalUserId() : `mango_local_${Date.now()}`,
      name: shipping.fullName,
      email: shipping.email,
      phone: shipping.phone,
    }) || { id: null, name: shipping.fullName, email: shipping.email, phone: shipping.phone }
  );
}

function initCheckoutForm() {
  const form = document.getElementById("checkout-form");
  if (!form) return;

  loadSavedForm();
  form.addEventListener("input", () => saveFormDraft(form));
  form.addEventListener("change", () => {
    saveFormDraft(form);
    clearFormErrors(form);
  });

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    clearFormErrors(form);

    if (!isLoggedIn()) {
      renderAuthNotice();
    }

    const cart = getCart();
    if (cart.length === 0) {
      showToast("Your cart is empty", "error");
      return;
    }

    const fullName = form.elements.fullName?.value?.trim();
    const phone = form.elements.phone?.value?.trim();
    const email = form.elements.email?.value?.trim();
    const pincode = form.elements.pincode?.value?.trim();
    const deliveryLoc = getDeliveryLocationById(form.elements.deliveryLocation?.value);
    let hasError = false;

    if (!deliveryLoc) {
      markFieldError(form.elements.deliveryLocation, "Please select a delivery location");
      hasError = true;
    }

    if (!fullName || fullName.length < 2) {
      markFieldError(form.elements.fullName, "Please enter your full name");
      hasError = true;
    }
    if (deliveryLoc?.region === "india") {
      if (!isValidIndianPhone(phone)) {
        markFieldError(form.elements.phone, "Enter a valid 10-digit mobile number");
        hasError = true;
      }
    } else if (String(phone || "").replace(/\D/g, "").length < 8) {
      markFieldError(form.elements.phone, "Enter a valid phone number");
      hasError = true;
    }
    if (!email || !form.elements.email.checkValidity()) {
      markFieldError(form.elements.email, "Please enter a valid email");
      hasError = true;
    }
    if (!isValidDeliveryPincode(pincode, deliveryLoc)) {
      const pinMsg =
        deliveryLoc?.region === "india"
          ? "Enter a valid 6-digit PIN code"
          : "Enter a valid ZIP / postcode";
      markFieldError(form.elements.pincode, pinMsg);
      hasError = true;
    }

    if (!form.checkValidity() || hasError) {
      form.reportValidity();
      scrollToFirstInvalid(form);
      showToast("Please fix the highlighted fields", "error");
      return;
    }

    const btn = document.getElementById("btn-place-order");
    setButtonLoading(btn, true);

    const payment = getSelectedPaymentMethod();
    const { total } = getCartTotals();
    const paymentLabel =
      payment === "cod" ? "Cash on Delivery" : payment === "upi" ? "UPI" : "Card / Online";

    const shipping = buildShippingPayload(form, deliveryLoc);
    const coupon = getAppliedCoupon();
    const user = ensureCheckoutUser(shipping);

    try {
      let orderRes = null;
      if (typeof apiCreateOrder === "function") {
        try {
          orderRes = await apiCreateOrder({
            cart,
            coupon,
            userId: user?.id || undefined,
            paymentMethod: payment,
            shipping,
          });
        } catch (apiErr) {
          console.warn("Order API unavailable, saving locally:", apiErr.message || apiErr);
        }
      }

      if (orderRes?.order?.userId && user && orderRes.order.userId !== user.id && typeof saveSession === "function") {
        saveSession({ ...user, id: orderRes.order.userId });
      }

      if (orderRes?.keyId && orderRes?.razorpayOrderId && orderRes?.order?.id) {
        await openRazorpayCheckout({
          keyId: orderRes.keyId,
          razorpayOrderId: orderRes.razorpayOrderId,
          amount: orderRes.amount,
          orderId: orderRes.order.id,
          shipping,
        });
        persistPlacedOrder({
          orderId: orderRes.order.id,
          shipping,
          total: orderRes.order?.amount ?? total,
          payment,
          paymentLabel,
          cart,
          status: "confirmed",
          userId: orderRes.order.userId || getCurrentUser()?.id || user?.id,
        });
        return;
      }

      if (orderRes?.order?.id) {
        if (orderRes.upi === true) {
          const upiLink =
            orderRes.upiLink ||
            getShippingSettings().upiLink ||
            window.MANGO_UPI_LINK ||
            "https://razorpay.me/@akulayagna";
          window.open(upiLink, "_blank", "noopener,noreferrer");
          showToast(
            `Order saved. Pay ${formatPrice(orderRes.order?.amount ?? total)} via UPI on the payment page.`,
            "success",
            6000
          );
        } else if (payment === "cod" || orderRes.cod === true) {
          showToast("Order placed! Pay on delivery.", "success");
        } else {
          showToast("Order placed. We'll confirm payment on delivery if needed.", "success");
        }
        persistPlacedOrder({
          orderId: orderRes.order.id,
          shipping,
          total: orderRes.order?.amount ?? total,
          payment,
          paymentLabel,
          cart,
          status: orderRes.order.status || "pending",
          userId: orderRes.order.userId || getCurrentUser()?.id || user?.id,
        });
        return;
      }

      const localId =
        typeof generateLocalOrderId === "function" ? generateLocalOrderId() : `VM-${Date.now()}`;
      if (payment === "upi") {
        const upiLink =
          getShippingSettings().upiLink ||
          window.MANGO_UPI_LINK ||
          "https://razorpay.me/@akulayagna";
        window.open(upiLink, "_blank", "noopener,noreferrer");
        showToast(`Order saved. Pay ${formatPrice(total)} via UPI.`, "success", 5000);
      } else if (payment === "cod") {
        showToast("Order placed! Pay on delivery.", "success");
      } else {
        showToast("Order placed locally. Online payment is not configured yet.", "success");
      }
      persistPlacedOrder({
        orderId: localId,
        shipping,
        total,
        payment,
        paymentLabel,
        cart,
        status: payment === "card" ? "pending" : "pending",
        userId: user?.id,
      });
    } catch (err) {
      const localId =
        typeof generateLocalOrderId === "function" ? generateLocalOrderId() : `VM-${Date.now()}`;
      console.warn("Place order fell back to local data:", err.message || err);
      showToast("Order saved on this device.", "success");
      persistPlacedOrder({
        orderId: localId,
        shipping,
        total,
        payment,
        paymentLabel,
        cart,
        status: "pending",
        userId: user?.id,
      });
    }
  });
}

async function setupCheckoutPage() {
  updateCartBadge();
  updateAuthHeader();

  if (typeof refreshSessionFromServer === "function") {
    await refreshSessionFromServer();
  }

  renderAuthNotice();
  renderCheckoutSummary();
  initPaymentOptions();
  initCheckoutDeliveryLocations();
  initCheckoutForm();
  prefillCheckoutFromUser();

  const placeBtn = document.getElementById("btn-place-order");
  if (placeBtn) {
    placeBtn.disabled = false;
    const label = placeBtn.querySelector(".btn-place-order__label");
    if (label && getSelectedPaymentMethod() === "cod") {
      label.textContent = "Place COD Order";
    }
  }
}

document.addEventListener("DOMContentLoaded", async () => {
  if (typeof initCatalog === "function") await initCatalog();

  setupCheckoutPage().catch((err) => {
    console.warn("Checkout setup:", err.message || err);
    renderCheckoutSummary();
    initPaymentOptions();
    initCheckoutDeliveryLocations();
    initCheckoutForm();
  });
  window.addEventListener("mango-catalog-ready", () => {
    initCheckoutDeliveryLocations();
    const saved = document.getElementById("delivery-location")?.value;
    if (saved) {
      const loc = getDeliveryLocationById(saved);
      if (loc) {
        const select = document.getElementById("delivery-location");
        if (select) select.value = saved;
      }
    }
  });
});
