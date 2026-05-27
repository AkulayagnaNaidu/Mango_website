/**
 * Store + API URLs. Same host when using backend (:5002) or frontend dev server (:3000 proxy).
 * Override in production if API is on another domain (see config.example.js).
 */
(function initStoreConfig() {
  if (window.MANGO_API_BASE) return;

  const loc = window.location;
  const origin = loc.origin;

  window.MANGO_API_BASE = `${origin}/vptmago/v1`;
  window.MANGO_API_ORIGIN = origin;

  window.MANGO_UPI_LINK =
    window.MANGO_UPI_LINK || "https://razorpay.me/@akulayagna";
})();
