// Admin at /mango/admin/ — API on same host (proxied or backend unified server).
(function initAdminConfig() {
  const loc = window.location;
  const path = (loc.pathname || "").replace(/\/+$/, "") || "/";
  const isMangoAdmin =
    path === "/mango/admin" || path.startsWith("/mango/admin/");

  if (isMangoAdmin) {
    window.MANGO_API_BASE = window.MANGO_API_BASE || `${loc.origin}/vptmago/v1`;
    window.MANGO_API_ORIGIN = window.MANGO_API_ORIGIN || loc.origin;
    window.MANGO_STORE_URL = window.MANGO_STORE_URL || loc.origin;
  } else {
    window.MANGO_API_BASE =
      window.MANGO_API_BASE || `${loc.origin}/vptmago/v1`;
    window.MANGO_API_ORIGIN = window.MANGO_API_ORIGIN || loc.origin;
    window.MANGO_STORE_URL = window.MANGO_STORE_URL || loc.origin;
  }

  document.querySelectorAll("[data-store-home]").forEach((a) => {
    a.setAttribute("href", window.MANGO_STORE_URL);
  });
})();
