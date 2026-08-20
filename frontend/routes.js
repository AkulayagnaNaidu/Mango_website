/**
 * Storefront URL helpers — use clean paths (see serve.json).
 * Admin is a separate app (local: http://localhost:3001/).
 */
const MANGO_ADMIN_URL =
  (typeof window !== "undefined" && window.MANGO_ADMIN_URL) ||
  "http://localhost:3001/";

const STORE_ROUTES = {
  home: "/",
  products: "/#products",
  features: "/#features",
  locations: "/#locations",
  contact: "/#contact",
  cart: "/cart",
  checkout: "/checkout",
  login: "/login",
  signup: "/signup",
  corporateGifting: "/corporate-gifting",
  housing: "/housing",
  apartmentsCommunity: "/apartments-community",
  myOrders: "/my-orders",
  orderStatus: "/order-status",
  orderSuccess: "/order-success",
  admin: MANGO_ADMIN_URL,
};

const DEFAULT_PRODUCT_ID = "alphonso";

function productPageUrl(productId) {
  const id = String(productId || DEFAULT_PRODUCT_ID).trim() || DEFAULT_PRODUCT_ID;
  return `/product?id=${encodeURIComponent(id)}`;
}

function parseProductIdFromLocation() {
  const params = new URLSearchParams(window.location.search);
  const fromQuery = (params.get("id") || "").trim();
  if (fromQuery) return fromQuery;

  const path = window.location.pathname.replace(/\/+$/, "");
  const pretty = path.match(/\/product\/([^/]+)$/i);
  if (pretty) return decodeURIComponent(pretty[1]);

  return "";
}

function ensureDefaultProductInUrl() {
  const existing = parseProductIdFromLocation();
  if (existing) return existing;

  const url = new URL(window.location.href);
  url.searchParams.set("id", DEFAULT_PRODUCT_ID);
  window.history.replaceState({}, "", `${url.pathname}${url.search}`);
  return DEFAULT_PRODUCT_ID;
}

function authPageUrl(page, redirectPath) {
  const base = page === "signup" ? STORE_ROUTES.signup : STORE_ROUTES.login;
  if (!redirectPath) return base;
  const sep = base.includes("?") ? "&" : "?";
  return `${base}${sep}redirect=${encodeURIComponent(redirectPath)}`;
}
