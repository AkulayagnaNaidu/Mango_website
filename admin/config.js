// Standalone admin (port 3001) or same-host /mango/admin/ when backend serves the UI.
(function initAdminConfig() {
  const loc = window.location;
  const origin = loc.origin;
  const path = (loc.pathname || "").replace(/\/+$/, "") || "/";
  const isMangoAdminPath =
    path === "/mango/admin" || path.startsWith("/mango/admin/");
  const isStandalone =
    !isMangoAdminPath && (loc.port === "3001" || /^admin\./i.test(loc.hostname));

  window.MANGO_API_BASE = window.MANGO_API_BASE || `${origin}/vptmago/v1`;
  window.MANGO_API_ORIGIN = window.MANGO_API_ORIGIN || origin;

  if (isStandalone) {
    window.MANGO_STORE_URL =
      window.MANGO_STORE_URL || `${loc.protocol}//${loc.hostname}:3000`;
  } else {
    window.MANGO_STORE_URL = window.MANGO_STORE_URL || origin;
  }

  document.querySelectorAll("[data-store-home]").forEach((a) => {
    a.setAttribute("href", window.MANGO_STORE_URL);
  });
})();
