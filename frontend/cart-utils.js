const CART_KEY = "mangoharvest_cart";
const COUPON_KEY = "mangoharvest_coupon";

function getCart() {
  try {
    return JSON.parse(localStorage.getItem(CART_KEY)) || [];
  } catch {
    return [];
  }
}

function saveCart(cart) {
  localStorage.setItem(CART_KEY, JSON.stringify(cart));
}

function getCartItemCount(cart = getCart()) {
  return cart.reduce((sum, item) => sum + item.quantity, 0);
}

function getCartLineId(productId, weightLabel) {
  return `${productId}__${weightLabel}`;
}

function updateCartItem(lineId, quantity) {
  const cart = getCart();
  const item = cart.find((i) => i.id === lineId);
  if (!item) return cart;

  if (quantity <= 0) {
    return removeFromCart(lineId);
  }

  item.quantity = quantity;
  saveCart(cart);
  updateCartBadge(true);
  return cart;
}

function removeFromCart(lineId) {
  const cart = getCart().filter((i) => i.id !== lineId);
  saveCart(cart);
  updateCartBadge();
  return cart;
}

function clearCart() {
  saveCart([]);
  localStorage.removeItem(COUPON_KEY);
  updateCartBadge();
}

function getAppliedCoupon() {
  return localStorage.getItem(COUPON_KEY) || "";
}

function setAppliedCoupon(code) {
  if (code) localStorage.setItem(COUPON_KEY, code);
  else localStorage.removeItem(COUPON_KEY);
}

function formatPrice(n) {
  return "₹" + n.toLocaleString("en-IN");
}

function getCartTotals(cart = getCart()) {
  const subtotal = cart.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);
  const coupon = getAppliedCoupon();
  const settings = typeof getShippingSettings === "function"
    ? getShippingSettings()
    : { freeShippingMin: 1999, shippingFee: 99 };
  const discount = typeof computeCouponDiscount === "function"
    ? computeCouponDiscount(coupon, subtotal)
    : 0;
  const freeMin = settings.freeShippingMin ?? 1999;
  const fee = settings.shippingFee ?? 99;
  const shipping = subtotal >= freeMin || subtotal === 0 ? 0 : fee;
  const total = Math.max(0, subtotal - discount + shipping);

  return { subtotal, discount, shipping, total, coupon, freeShippingMin: freeMin };
}

function updateCartBadge(animate = false) {
  const count = getCartItemCount();
  document.querySelectorAll(".cart-badge").forEach((el) => {
    el.textContent = count;
    if (animate) {
      el.classList.remove("pulse");
      void el.offsetWidth;
      el.classList.add("pulse");
    }
  });
}

function addToCart(item) {
  const cart = getCart();
  const lineId = getCartLineId(item.productId, item.weight);
  const existing = cart.find((i) => i.id === lineId);

  if (existing) {
    existing.quantity += item.quantity;
  } else {
    cart.push({
      id: lineId,
      productId: item.productId,
      name: item.name,
      weight: item.weight,
      unitPrice: item.unitPrice,
      quantity: item.quantity,
      image: item.image,
    });
  }

  saveCart(cart);
  updateCartBadge(true);
  return cart;
}
