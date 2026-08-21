const API_BASE =
  window.MANGO_API_BASE || `${window.location.origin}/vptmago/v1`;
const STORE_URL = window.MANGO_STORE_URL || window.location.origin;
const API_ORIGIN = API_BASE.replace(/\/vptmago\/v1\/?$/, "");
const TOKEN_KEY = "mango_admin_token";
const USER_KEY = "mango_admin_user";
/** localStorage event works across tabs (sessionStorage does not) */
const LOGOUT_BROADCAST_KEY = "mango_admin_logout_at";
/** Refresh token when less than this many ms remain before expiry */
const TOKEN_REFRESH_WINDOW_MS = 24 * 60 * 60 * 1000;

const storeLink = document.getElementById("link-view-store");
if (storeLink) storeLink.href = STORE_URL;

const LOCATION_GROUPS = [
  "Andhra Pradesh & Telangana",
  "International",
  "North India",
  "South India",
  "Other",
];

const INDIAN_CITIES = [
  { id: "hyderabad", city: "Hyderabad", state: "Telangana", group: "Andhra Pradesh & Telangana" },
  { id: "visakhapatnam", city: "Visakhapatnam", state: "Andhra Pradesh", group: "Andhra Pradesh & Telangana" },
  { id: "tirupati", city: "Tirupati", state: "Andhra Pradesh", group: "Andhra Pradesh & Telangana" },
  { id: "vijayawada", city: "Vijayawada", state: "Andhra Pradesh", group: "Andhra Pradesh & Telangana" },
  { id: "guntur", city: "Guntur", state: "Andhra Pradesh", group: "Andhra Pradesh & Telangana" },
  { id: "machilipatnam", city: "Machilipatnam", state: "Andhra Pradesh", group: "Andhra Pradesh & Telangana" },
];

let state = { products: [], coupons: [], locations: [], heroSlides: [], corpSlides: [], housingSlides: [], apartmentsSlides: [], giftPackages: [], giftAudiences: [], quotes: [], admin: null };
/** In-memory token avoids sessionStorage races right after login */
let cachedToken = "";
/** Bumped on login/logout so stale bootstrap requests cannot clear a new session */
let authEpoch = 0;
let loginInFlight = false;
/** While true, 401 responses do not force logout (used during login hydrate) */
let suppressAuthLogout = false;
/** When user signs in, in-flight bootstrap work is ignored */
let bootstrapController = null;
function abortBootstrap() {
  if (bootstrapController) bootstrapController.aborted = true;
}

function normalizeLoginUsername(value) {
  return String(value || "")
    .trim()
    .replace(/[\u200B-\u200D\uFEFF]/g, "")
    .toLowerCase();
}

function normalizeLoginPassword(value) {
  return String(value ?? "")
    .replace(/[\u200B-\u200D\uFEFF]/g, "")
    .replace(/\r/g, "");
}

function sanitizeToken(raw) {
  let token = String(raw || "").trim();
  if (!token) return "";
  if (token.toLowerCase().startsWith("bearer ")) token = token.slice(7).trim();
  if (token.startsWith('"') && token.endsWith('"')) {
    try {
      token = JSON.parse(token);
    } catch {
      /* keep as-is */
    }
  }
  return String(token).trim();
}

function getTokenExpMs(payload) {
  if (!payload?.exp) return null;
  const exp = Number(payload.exp);
  return exp < 1e12 ? exp * 1000 : exp;
}

function isValidTokenFormat(token) {
  const t = sanitizeToken(token);
  if (!t || t.length < 40 || /\s/.test(t)) return false;
  // Old bug stored admin.id (mango_admin_xxx) instead of the signed token
  if (t.startsWith("mango_admin_") && t.split(".").length < 2) return false;
  const parts = t.split(".");
  return parts.length >= 2 && parts.every((p) => p.length > 0);
}

function purgeBadStoredTokens() {
  const keys = [TOKEN_KEY, USER_KEY];
  for (const store of [sessionStorage, localStorage]) {
    try {
      const raw = sanitizeToken(store.getItem(TOKEN_KEY) || "");
      if (raw && !isValidTokenFormat(raw)) {
        keys.forEach((k) => store.removeItem(k));
      }
    } catch {
      /* ignore */
    }
  }
  if (cachedToken && !isValidTokenFormat(cachedToken)) {
    cachedToken = "";
  }
}

function wipeStoredAuth() {
  cachedToken = "";
  try {
    sessionStorage.removeItem(TOKEN_KEY);
    sessionStorage.removeItem(USER_KEY);
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
  } catch {
    /* ignore */
  }
  state.admin = null;
}

function getLocationGroups() {
  const fromDb = [...new Set(state.locations.map((l) => l.group).filter(Boolean))];
  return [...new Set([...LOCATION_GROUPS, ...fromDb])];
}

function buildGroupOptions(selected) {
  return getLocationGroups()
    .map(
      (g) =>
        `<option value="${escapeAttr(g)}" ${g === selected ? "selected" : ""}>${escapeHtml(g)}</option>`
    )
    .join("");
}

function buildCityPresetOptions(selectedId) {
  let html = '<option value="">— Custom city (type below) —</option>';
  INDIAN_CITIES.forEach((c) => {
    html += `<option value="${c.id}" ${c.id === selectedId ? "selected" : ""}>${escapeHtml(c.city)}, ${escapeHtml(c.state)}</option>`;
  });
  return html;
}

function decodeBase64Url(str) {
  const b64 = String(str).replace(/-/g, "+").replace(/_/g, "/");
  const pad = b64.length % 4 === 0 ? "" : "=".repeat(4 - (b64.length % 4));
  return atob(b64 + pad);
}

function parseTokenPayload(token) {
  try {
    const raw = String(token || "").trim();
    const parts = raw.split(".");
    if (parts.length < 2) return null;
    // Standard JWT: header.payload.signature — legacy token: payload.signature
    const dataPart = parts.length >= 3 ? parts[1] : parts[0];
    return JSON.parse(decodeBase64Url(dataPart));
  } catch {
    return null;
  }
}

function isTokenExpired(token) {
  const payload = parseTokenPayload(token);
  const expMs = getTokenExpMs(payload);
  if (!expMs) return false;
  return expMs <= Date.now();
}

function isTokenNearExpiry(token) {
  const payload = parseTokenPayload(token);
  const expMs = getTokenExpMs(payload);
  if (!expMs) return false;
  return expMs - Date.now() < TOKEN_REFRESH_WINDOW_MS;
}

function broadcastLogout() {
  try {
    localStorage.setItem(LOGOUT_BROADCAST_KEY, String(Date.now()));
  } catch {
    /* ignore */
  }
}

let refreshInFlight = null;
let adminEventsBound = false;

const ADMIN_FETCH_INIT = {
  cache: "no-store",
  credentials: "omit",
};

/** Update token in storage without aborting in-flight API calls. */
function rotateSessionToken(token, admin) {
  const next = sanitizeToken(token);
  if (!next || !isValidTokenFormat(next)) {
    clearSession();
    return "";
  }
  cachedToken = next;
  sessionStorage.setItem(TOKEN_KEY, cachedToken);
  if (admin) {
    state.admin = admin;
    sessionStorage.setItem(USER_KEY, JSON.stringify(admin));
  }
  return next;
}

async function refreshAdminTokenIfNeeded(options = {}) {
  const token = sanitizeToken(options.token || getToken());
  if (!token || !isValidTokenFormat(token) || isTokenExpired(token)) return null;
  if (!options.force && !isTokenNearExpiry(token)) return token;

  if (refreshInFlight) return refreshInFlight;

  refreshInFlight = (async () => {
    try {
      const data = await adminRequest("/auth/refresh", {
        method: "POST",
        token,
        skipRefresh: true,
        silent401: true,
      });
      const next = sanitizeToken(data.token);
      if (!next) return null;
      return rotateSessionToken(next, data.admin || getAdmin());
    } catch (err) {
      if (err?.status === 401 || err?.code === "SESSION_INVALID") return null;
      console.warn("[admin] token refresh:", err.message || err);
      return token;
    } finally {
      refreshInFlight = null;
    }
  })();

  return refreshInFlight;
}

function migrateLegacyToken() {
  if (sessionStorage.getItem(TOKEN_KEY)) return;
  const legacy = sanitizeToken(localStorage.getItem(TOKEN_KEY) || "");
  if (!legacy || !isValidTokenFormat(legacy)) {
    try {
      localStorage.removeItem(TOKEN_KEY);
    } catch {
      /* ignore */
    }
    return;
  }
  sessionStorage.setItem(TOKEN_KEY, legacy);
  localStorage.removeItem(TOKEN_KEY);
}

function getToken() {
  migrateLegacyToken();
  // Prefer in-memory token (set immediately on login) over sessionStorage (can be stale).
  const stored = sanitizeToken(cachedToken || sessionStorage.getItem(TOKEN_KEY) || "");
  if (stored) {
    if (!isValidTokenFormat(stored)) {
      wipeStoredAuth();
      return "";
    }
    cachedToken = stored;
    if (sessionStorage.getItem(TOKEN_KEY) !== stored) {
      sessionStorage.setItem(TOKEN_KEY, stored);
    }
    return stored;
  }
  wipeStoredAuth();
  return "";
}

function getAdmin() {
  try {
    return JSON.parse(sessionStorage.getItem(USER_KEY) || "null");
  } catch {
    return null;
  }
}

function bumpAuthEpoch() {
  authEpoch += 1;
  return authEpoch;
}

function applySession(token, admin) {
  const next = sanitizeToken(token);
  if (!next || !isValidTokenFormat(next)) return false;
  cachedToken = next;
  sessionStorage.setItem(TOKEN_KEY, cachedToken);
  sessionStorage.setItem(USER_KEY, JSON.stringify(admin || null));
  state.admin = admin || null;
  return true;
}

function setSession(token, admin) {
  if (!applySession(token, admin)) {
    clearSession();
    return false;
  }
  bumpAuthEpoch();
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
  try {
    localStorage.removeItem(LOGOUT_BROADCAST_KEY);
  } catch {
    /* ignore */
  }
  return true;
}

/** Save session after /auth/me succeeded — skip client expiry check (server already validated). */
function establishSession(token, admin) {
  const next = sanitizeToken(token);
  if (!next || !isValidTokenFormat(next)) {
    throw new Error("Invalid login token. Hard-refresh and sign in again.");
  }
  cachedToken = next;
  sessionStorage.setItem(TOKEN_KEY, cachedToken);
  sessionStorage.setItem(USER_KEY, JSON.stringify(admin || null));
  state.admin = admin || null;
  bumpAuthEpoch();
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
  try {
    localStorage.removeItem(LOGOUT_BROADCAST_KEY);
  } catch {
    /* ignore */
  }
}

function clearSession(options = {}) {
  const shouldBroadcast = options.broadcast !== false;
  bumpAuthEpoch();
  wipeStoredAuth();
  if (shouldBroadcast) broadcastLogout();
}

function friendlyLoginError(message, context = "login") {
  const m = String(message || "");
  if (context === "post-login") {
    return m || "Could not load your dashboard. Please sign in again.";
  }
  if (/session expired|invalid session|please sign in|signed out/i.test(m)) {
    return "Invalid username or password. Please try again.";
  }
  return m || "Login failed. Please try again.";
}

function setLoginError(message, context = "login") {
  const errEl = document.getElementById("login-error");
  if (!errEl) return;
  if (!message) {
    errEl.textContent = "";
    errEl.classList.remove("is-visible");
    return;
  }
  errEl.textContent = friendlyLoginError(message, context);
  errEl.classList.add("is-visible");
}

function setLoginLoading(isLoading) {
  const btn = document.getElementById("login-btn");
  const form = document.getElementById("login-form");
  if (btn) {
    btn.disabled = isLoading;
    btn.textContent = isLoading ? "Signing in…" : "Login";
  }
  if (form) form.setAttribute("aria-busy", isLoading ? "true" : "false");
}

function handleUnauthorized(message, options = {}) {
  if (options.silent) return;
  const wasLoggedIn = document.getElementById("app")?.classList.contains("is-active");
  clearSession();
  showApp(false);
  if (!wasLoggedIn) return;
  setLoginError(
    message ||
      "Your session expired. Hard-refresh (Cmd+Shift+R), then sign in again.",
    "post-login"
  );
  showToast(
    message ||
      "Session expired — hard-refresh (Cmd+Shift+R) and sign in again.",
    "error"
  );
}

async function isSessionAlive(token) {
  const authToken = sanitizeToken(token);
  if (!authToken) return false;
  try {
    const res = await getAdminHttp().get(`${API_BASE}/admin/auth/me`, {
      headers: { Authorization: `Bearer ${authToken}` },
    });
    return res.status === 200;
  } catch {
    return false;
  }
}

async function verifyAdminSession(token) {
  const authToken = sanitizeToken(token);
  if (!authToken) {
    const err = new Error("Invalid session");
    err.code = "SESSION_INVALID";
    throw err;
  }
  let res;
  let data = {};
  try {
    res = await getAdminHttp().get(`${API_BASE}/admin/auth/me`, {
      headers: { Authorization: `Bearer ${authToken}` },
    });
    data = res.data ?? {};
  } catch (err) {
    if (err.response) {
      res = err.response;
      data = res.data ?? {};
    } else {
      throw new Error(
        `Cannot reach the API at ${API_BASE}. Is the backend running on port 5002?`
      );
    }
  }
  if (res.status === 401) {
    wipeStoredAuth();
    const err = new Error(data.message || "Invalid session");
    err.code = "SESSION_INVALID";
    err.status = 401;
    throw err;
  }
  if (res.status < 200 || res.status >= 300) {
    throw new Error(data.message || `Request failed (${res.status})`);
  }
  return data;
}

function resolveImageUrl(path) {
  if (!path) return "";
  const value = String(path).trim();
  if (!value) return "";
  if (/^https?:\/\//i.test(value)) return value;
  if (value.includes("res.cloudinary.com")) {
    return value.startsWith("http") ? value : `https://${value.replace(/^\/+/, "")}`;
  }
  if (value.startsWith("/uploads") || value.startsWith("uploads/")) {
    const p = value.startsWith("/") ? value : `/${value}`;
    return `${API_ORIGIN}${p}`;
  }
  if (value.startsWith("assets/") || value.startsWith("/assets/")) {
    return `${STORE_URL}/${value.replace(/^\//, "")}`;
  }
  return `${STORE_URL}/${value.replace(/^\//, "")}`;
}

function getAdminHttp() {
  if (window.mangoAdminHttp) return window.mangoAdminHttp;
  throw new Error("HTTP client not ready. Hard-refresh the page (Cmd+Shift+R).");
}

function getApiBase() {
  return window.MANGO_API_BASE || API_BASE;
}

async function fetchAdminHealth() {
  const url = `${getApiBase()}/admin/health`;
  try {
    const res = await fetch(url, {
      method: "GET",
      cache: "no-store",
      mode: "cors",
      credentials: "omit",
    });
    if (res.ok) return true;
  } catch (fetchErr) {
    console.warn("[admin] fetch health failed:", fetchErr.message || fetchErr);
  }

  if (window.mangoAdminHttp) {
    try {
      const res = await window.mangoAdminHttp.get(url, {
        timeout: 8000,
        withCredentials: false,
      });
      return res.status >= 200 && res.status < 300;
    } catch (axiosErr) {
      console.warn("[admin] axios health failed:", axiosErr.message || axiosErr);
    }
  }

  return false;
}

async function checkAdminApiReachable() {
  try {
    return await fetchAdminHealth();
  } catch (err) {
    console.warn("[admin] API health check failed:", err.message || err);
    return false;
  }
}

function apiReachabilityHint() {
  const base = getApiBase();
  return (
    `Cannot reach the API at ${base}. ` +
    `In a terminal run: cd backend && npm start ` +
    `(must show "Server running on http://localhost:5002"). ` +
    `Then open http://localhost:3001/ (or http://localhost:5002/mango/admin/) and hard-refresh (Cmd+Shift+R).`
  );
}

async function updateLoginApiStatus() {
  const errEl = document.getElementById("login-error");
  const ok = await checkAdminApiReachable();
  if (ok) {
    if (errEl && errEl.classList.contains("is-visible") && /cannot reach the api/i.test(errEl.textContent)) {
      setLoginError("");
    }
    return true;
  }
  setLoginError(apiReachabilityHint(), "login");
  return false;
}

async function adminRequest(path, options = {}) {
  const { token: explicitToken, skipRefresh, silent401, ...fetchOptions } = options;
  const requestEpoch = authEpoch;
  const authToken = sanitizeToken(explicitToken || getToken());
  if (!authToken || !isValidTokenFormat(authToken)) {
    throw new Error("Please sign in to continue");
  }

  const doFetch = async (token) => {
    const headers = { ...(fetchOptions.headers || {}) };
    const body = fetchOptions.body;
    const isForm = body instanceof FormData;
    if (!isForm) headers["Content-Type"] = headers["Content-Type"] || "application/json";
    headers.Authorization = `Bearer ${token}`;

    const method = (fetchOptions.method || "GET").toUpperCase();
    const config = { url: `${getApiBase()}/admin${path}`, method, headers };
    if (body != null && method !== "GET" && method !== "HEAD") {
      config.data = body;
      if (isForm) delete config.headers["Content-Type"];
    }

    try {
      if (window.mangoAdminHttp) {
        const res = await window.mangoAdminHttp.request(config);
        return { res, data: res.data ?? {} };
      }
      const fetchRes = await fetch(config.url, {
        method: config.method,
        headers: config.headers,
        body: config.data,
        cache: "no-store",
        credentials: "omit",
      });
      let data = {};
      try {
        data = await fetchRes.json();
      } catch {
        data = {};
      }
      return {
        res: { status: fetchRes.status, data },
        data,
      };
    } catch (err) {
      if (err.response) return { res: err.response, data: err.response.data ?? {} };
      throw new Error(apiReachabilityHint());
    }
  };

  let { res, data } = await doFetch(authToken);

  if (res.status === 401) {
    const retryToken = getToken();
    if (retryToken && retryToken !== authToken && authEpoch === requestEpoch) {
      ({ res, data } = await doFetch(retryToken));
    }
  }

  if (res.status === 401) {
    if (authEpoch !== requestEpoch) {
      const stale = new Error("Session was refreshed");
      stale.code = "AUTH_STALE";
      throw stale;
    }
    const msg =
      data.message ||
      "Session expired — please sign in again.";
    if (!silent401 && !suppressAuthLogout) {
      handleUnauthorized(msg);
    } else if (silent401) {
      wipeStoredAuth();
    }
    const err = new Error(msg);
    err.status = 401;
    err.code = "SESSION_INVALID";
    throw err;
  }

  if (res.status < 200 || res.status >= 300) {
    throw new Error(data.message || `Request failed (${res.status})`);
  }
  return data;
}

async function fetchPublicAdminApi(path, options = {}) {
  const method = (options.method || "GET").toUpperCase();
  const url = `${getApiBase()}/admin${path}`;
  const headers = { "Content-Type": "application/json", ...(options.headers || {}) };
  const init = {
    method,
    headers,
    cache: "no-store",
    credentials: "omit",
    mode: "cors",
  };
  if (options.body != null && method !== "GET" && method !== "HEAD") {
    init.body =
      typeof options.body === "string" ? options.body : JSON.stringify(options.body);
  }

  try {
    const fetchRes = await fetch(url, init);
    const data = await fetchRes.json().catch(() => ({}));
    if (!fetchRes.ok) {
      throw new Error(data.message || `Request failed (${fetchRes.status})`);
    }
    return data;
  } catch (err) {
    if (err.message && !/failed|fetch|network|reach/i.test(err.message)) throw err;
  }

  if (window.mangoAdminHttp) {
    try {
      const config = { url, method, headers };
      if (init.body != null) {
        config.data =
          typeof options.body === "string" ? JSON.parse(options.body) : options.body;
      }
      const res = await window.mangoAdminHttp.request(config);
      return res.data ?? {};
    } catch (axiosErr) {
      if (axiosErr.response) {
        const data = axiosErr.response.data ?? {};
        throw new Error(data.message || `Request failed (${axiosErr.response.status})`);
      }
    }
  }

  throw new Error(apiReachabilityHint());
}

async function loginRequest(username, password) {
  const data = await fetchPublicAdminApi("/auth/login", {
    method: "POST",
    body: { username, password },
  });
  data.token = sanitizeToken(data.token);
  if (!data.token) throw new Error("Login response missing token. Check backend logs.");
  return data;
}

async function uploadImageFile(file) {
  const fd = new FormData();
  fd.append("image", file);
  const data = await adminRequest("/upload", { method: "POST", body: fd, ...authOpts() });
  return data.url || data.path;
}

function showToast(msg, type = "") {
  const el = document.getElementById("toast");
  el.textContent = msg;
  el.className = `toast is-visible${type ? ` toast--${type}` : ""}`;
  setTimeout(() => el.classList.remove("is-visible"), 3500);
}

function showApp(loggedIn) {
  const loginScreen = document.getElementById("login-screen");
  const app = document.getElementById("app");
  document.body.classList.toggle("admin-app-active", loggedIn);
  if (loginScreen) {
    loginScreen.hidden = loggedIn;
    loginScreen.style.display = loggedIn ? "none" : "";
  }
  if (app) app.classList.toggle("is-active", loggedIn);
  if (!loggedIn) closeOrderDetail();
  if (loggedIn) updateUserUI();
}

function setDashboardLoading(isLoading) {
  const el = document.getElementById("dashboard-stats");
  if (!el) return;
  if (isLoading) {
    el.innerHTML = `<p class="dashboard-loading">Loading dashboard…</p>`;
  }
}

function updateUserUI() {
  const admin = state.admin || getAdmin();
  if (!admin) return;
  const name = admin.name || admin.username;
  const sidebarUser = document.getElementById("sidebar-user");
  const welcomeTitle = document.getElementById("welcome-title");
  if (sidebarUser) sidebarUser.textContent = name;
  if (welcomeTitle) welcomeTitle.textContent = `Welcome back, ${name.split(" ")[0]}`;
}

/** Send the pinned token (login) or the latest from getToken(). */
function authOpts(explicitToken) {
  const token = sanitizeToken(explicitToken || cachedToken || getToken());
  return token ? { token } : {};
}

function switchPanel(name, options = {}) {
  const reload = options.reload !== false;
  closeModal();
  closeOrderDetail();

  document.querySelectorAll(".nav-item").forEach((b) => {
    b.classList.toggle("is-active", b.dataset.panel === name);
  });
  document.querySelectorAll(".panel").forEach((p) => {
    p.classList.toggle("is-active", p.id === `panel-${name}`);
  });
  const titles = {
    dashboard: "Home",
    products: "Products",
    coupons: "Coupons",
    locations: "Delivery",
    settings: "Shipping & Ads",
    banners: "Home banners",
    "corp-banners": "Corporate page",
    "housing-banners": "Housing page",
    "apartments-banners": "Apartments page",
    audiences: "Audience tiles",
    packages: "Gift packages",
    orders: "Orders",
    quotes: "Quote requests",
    admins: "Admin users",
  };
  const panelTitle = document.getElementById("panel-title");
  if (panelTitle) panelTitle.textContent = titles[name] || name;

  if (!reload) {
    document.querySelector(".content")?.scrollTo?.({ top: 0, behavior: "smooth" });
    return;
  }

  if (name === "dashboard") loadDashboard();
  else if (name === "orders") loadOrders();
  else if (name === "quotes") loadQuotes();
  else if (name === "products") loadProducts();
  else if (name === "coupons") loadCoupons();
  else if (name === "locations") loadLocations();
  else if (name === "banners") loadHeroSlides();
  else if (name === "corp-banners") loadCorpBanners();
  else if (name === "housing-banners") loadHousingBanners();
  else if (name === "apartments-banners") loadApartmentsBanners();
  else if (name === "audiences") loadGiftAudiences();
  else if (name === "packages") loadGiftPackages();
  else if (name === "admins") loadAdminUsers();

  document.querySelector(".content")?.scrollTo?.({ top: 0, behavior: "smooth" });
}

function openModal(title, html, onSubmit, wide = false) {
  const backdrop = document.getElementById("modal-backdrop");
  if (backdrop) {
    backdrop.hidden = false;
    backdrop.removeAttribute("hidden");
  }
  document.getElementById("modal-title").textContent = title;
  document.getElementById("modal").classList.toggle("modal--wide", wide);
  const form = document.getElementById("modal-form");
  form.innerHTML =
    html +
    `<div class="modal__actions">
      <button type="button" class="btn btn--ghost" id="modal-cancel">Cancel</button>
      <button type="submit" class="btn btn--primary">Save changes</button>
    </div>`;
  document.getElementById("modal-backdrop").classList.add("is-open");
  document.getElementById("modal-cancel").onclick = closeModal;
  form.onsubmit = async (e) => {
    e.preventDefault();
    const btn = form.querySelector('[type="submit"]');
    btn.disabled = true;
    try {
      await onSubmit(new FormData(form), form);
      closeModal();
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      btn.disabled = false;
    }
  };
}

function closeModal() {
  const backdrop = document.getElementById("modal-backdrop");
  if (backdrop) {
    backdrop.classList.remove("is-open");
    backdrop.hidden = true;
    backdrop.setAttribute("hidden", "");
  }
}

function escapeAttr(s) {
  return String(s ?? "").replace(/"/g, "&quot;");
}

/** Safe for use inside CSS attribute selectors (Safari / older browsers). */
function cssEscape(value) {
  const s = String(value ?? "");
  if (typeof CSS !== "undefined" && typeof CSS.escape === "function") {
    return CSS.escape(s);
  }
  return s.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
}

function escapeHtml(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

/** Form field markup — matches frontend login.html `.field` pattern */
function field(label, innerHtml, options = {}) {
  const cls = ["field", options.full && "field--full", options.password && "field--password"]
    .filter(Boolean)
    .join(" ");
  return `<label class="${cls}"><span>${escapeHtml(label)}</span>${innerHtml}</label>`;
}

function buildWeightRowsHtml(weights = []) {
  const rows = weights.length ? weights : [{ label: "5 kg", price: 1999 }];
  return rows
    .map(
      (w, i) => `
    <div class="weight-row" data-i="${i}">
      <input type="text" name="wlabel_${i}" value="${escapeAttr(w.label)}" placeholder="e.g. 5 kg" required />
      <input type="number" name="wprice_${i}" value="${w.price ?? ""}" min="0" placeholder="Price ₹" required />
      <button type="button" class="btn btn--ghost btn--sm btn-rm-weight" data-i="${i}" title="Remove">×</button>
    </div>`
    )
    .join("");
}

function collectWeightsFromForm(form) {
  const weights = [];
  form.querySelectorAll(".weight-row").forEach((row) => {
    const i = row.dataset.i;
    const label = form.elements[`wlabel_${i}`]?.value?.trim();
    const price = Number(form.elements[`wprice_${i}`]?.value);
    if (label && !Number.isNaN(price)) {
      const bulk = /bulk|society/i.test(label);
      weights.push(bulk ? { label, price, bulk: true } : { label, price });
    }
  });
  return weights;
}

const GALLERY_SLOT_COUNT = 4;

function buildGallerySlotsHtml(gallery = [], mainImage = "") {
  const slots = Array.isArray(gallery) ? gallery.slice(0, GALLERY_SLOT_COUNT) : [];
  while (slots.length < GALLERY_SLOT_COUNT) {
    slots.push(slots.length === 0 ? mainImage : "");
  }
  return slots
    .map(
      (url, i) => `
    <div class="gallery-slot" data-slot="${i}">
      <div class="gallery-slot__preview" id="gallery-preview-${i}">…</div>
      <div class="gallery-slot__fields">
        <label>Thumbnail ${i + 1}</label>
        <input type="text" name="gallery_${i}" value="${escapeAttr(url)}" placeholder="Paste URL or upload below" />
        <input type="file" id="gallery-file-${i}" accept="image/jpeg,image/png,image/webp" />
        <p class="field-hint">Image size: <strong>800 × 800 px</strong> (square). JPG / PNG / WebP, max 5 MB.</p>
      </div>
    </div>`
    )
    .join("");
}

function collectGalleryFromForm(form) {
  const urls = [];
  for (let i = 0; i < GALLERY_SLOT_COUNT; i += 1) {
    const val = form.elements[`gallery_${i}`]?.value?.trim();
    if (val) urls.push(val);
  }
  return urls;
}

function wireGallerySlots(form) {
  for (let i = 0; i < GALLERY_SLOT_COUNT; i += 1) {
    const preview = document.getElementById(`gallery-preview-${i}`);
    const fileInput = document.getElementById(`gallery-file-${i}`);
    const urlInput = form.elements[`gallery_${i}`];
    if (!preview || !urlInput) continue;

    const updatePreview = () => {
      const url = resolveImageUrl(urlInput.value);
      preview.innerHTML = url
        ? `<img src="${url}" alt="" onerror="this.parentElement.textContent='Invalid'" />`
        : `${i + 1}`;
    };

    urlInput.addEventListener("input", updatePreview);

    fileInput?.addEventListener("change", async () => {
      const file = fileInput.files?.[0];
      if (!file) return;
      try {
        showToast(`Uploading thumbnail ${i + 1}…`);
        const url = await uploadImageFile(file);
        urlInput.value = url;
        updatePreview();
        showToast(`Thumbnail ${i + 1} uploaded`, "success");
      } catch (err) {
        showToast(err.message, "error");
      }
    });

    updatePreview();
  }

  const mainInput = form.elements.image;
  mainInput?.addEventListener("input", () => {
    const first = form.elements.gallery_0;
    if (first && !String(first.value || "").trim()) {
      first.value = mainInput.value;
      first.dispatchEvent(new Event("input"));
    }
  });
}

function wireImageUpload(form, previewId, inputId, urlInputName) {
  const preview = document.getElementById(previewId);
  const fileInput = document.getElementById(inputId);
  const urlInput = form.elements[urlInputName];

  const updatePreview = () => {
    const url = resolveImageUrl(urlInput.value);
    preview.innerHTML = url
      ? `<img src="${url}" alt="" onerror="this.parentElement.textContent='Invalid image'" />`
      : "No image";
  };

  urlInput.addEventListener("input", updatePreview);

  fileInput?.addEventListener("change", async () => {
    const file = fileInput.files?.[0];
    if (!file) return;
    try {
      showToast("Uploading image…");
      const url = await uploadImageFile(file);
      urlInput.value = url;
      updatePreview();
      showToast("Image uploaded", "success");
    } catch (err) {
      showToast(err.message, "error");
    }
  });

  updatePreview();
}

function wireWeightRows(form) {
  const container = form.querySelector("#weight-rows");
  form.querySelector("#btn-add-weight")?.addEventListener("click", () => {
    const i = container.querySelectorAll(".weight-row").length;
    const div = document.createElement("div");
    div.className = "weight-row";
    div.dataset.i = i;
    div.innerHTML = `
      <input type="text" name="wlabel_${i}" placeholder="e.g. 10 kg" required />
      <input type="number" name="wprice_${i}" min="0" placeholder="Price ₹" required />
      <button type="button" class="btn btn--ghost btn--sm btn-rm-weight">×</button>`;
    container.appendChild(div);
    div.querySelector(".btn-rm-weight").onclick = () => div.remove();
  });
  container.querySelectorAll(".btn-rm-weight").forEach((btn) => {
    btn.onclick = () => btn.closest(".weight-row")?.remove();
  });
}

async function loadDashboard(sessionToken) {
  const data = await adminRequest("/dashboard", authOpts(sessionToken));
  const s = data.stats || {};
  const settings = data.settings || {};
  if (data.admin) {
    state.admin = data.admin;
    sessionStorage.setItem(USER_KEY, JSON.stringify(data.admin));
  }
  const statsEl = document.getElementById("dashboard-stats");
  if (statsEl) {
    statsEl.innerHTML = `
    <button type="button" class="stat-card stat-card--link stat-card--highlight" data-goto="orders">
      <strong>${s.todayOrderCount ?? 0}</strong><span>Today's bookings</span>
    </button>
    <div class="stat-card stat-card--highlight"><strong>${s.todayRevenueFormatted ?? "₹0"}</strong><span>Today's revenue</span></div>
    <button type="button" class="stat-card stat-card--link" data-goto="orders">
      <strong>${s.orderCount ?? 0}</strong><span>Orders</span>
    </button>
    <div class="stat-card"><strong>${s.totalRevenueFormatted ?? "₹0"}</strong><span>Total earnings</span></div>
    <button type="button" class="stat-card stat-card--link" data-goto="orders">
      <strong>${s.pendingOrderCount ?? 0}</strong><span>Pending / active</span>
    </button>
    <button type="button" class="stat-card stat-card--link" data-goto="quotes">
      <strong>${s.newQuoteCount ?? 0}</strong><span>New quote requests</span>
    </button>
    <button type="button" class="stat-card stat-card--link" data-goto="products">
      <strong>${s.productCount ?? 0}</strong><span>Products in catalog</span>
    </button>`;
  }
  const freeShip = document.getElementById("set-free-shipping");
  const shipFee = document.getElementById("set-shipping-fee");
  const banner = document.getElementById("set-top-banner");
  if (freeShip) freeShip.value = settings.freeShippingMin ?? "";
  if (shipFee) shipFee.value = settings.shippingFee ?? "";
  if (banner) banner.value = settings.topBanner || "";
  updateUserUI();
}

async function loadProducts() {
  const data = await adminRequest("/products", authOpts());
  state.products = data.products || [];
  const grid = document.getElementById("product-grid");
  if (!grid) return;
  if (!state.products.length) {
    grid.innerHTML = `<p style="color:var(--muted)">No products yet. Click “Add product”.</p>`;
    return;
  }
  grid.innerHTML = state.products
    .map((p) => {
      const price = p.weights?.[p.defaultWeight ?? 0]?.price ?? p.price ?? 0;
      const img = resolveImageUrl(p.image);
      const imageBadge =
        p.imageType === "cloudinary"
          ? '<span class="badge badge--cloud">Cloudinary</span>'
          : p.imageType === "upload"
            ? '<span class="badge badge--upload">Uploaded</span>'
            : '<span class="badge badge--local">Local asset</span>';
      return `
      <article class="product-card">
        <div class="product-card__img">
          <img src="${img}" alt="${escapeAttr(p.name)}" loading="lazy" onerror="this.src=''" />
        </div>
        <div class="product-card__body">
          <h3>${escapeHtml(p.name)}</h3>
          <p class="product-card__meta">${p.category ? `${escapeHtml(p.category)} · ` : ""}${p.tag || "—"} · <code>${escapeHtml(p.id)}</code> ${imageBadge}</p>
          <p class="product-card__price">From ₹${Number(price).toLocaleString("en-IN")}</p>
          <span class="badge ${p.active !== false ? "badge--on" : "badge--off"}">${p.active !== false ? "Live" : "Hidden"}</span>
          <div class="product-card__actions">
            <button type="button" class="btn btn--primary btn--sm" data-edit-product="${p.id}">Edit</button>
            <button type="button" class="btn btn--danger btn--sm" data-del-product="${p.id}">Delete</button>
          </div>
        </div>
      </article>`;
    })
    .join("");

  grid.querySelectorAll("[data-edit-product]").forEach((btn) => {
    btn.addEventListener("click", () => editProduct(btn.dataset.editProduct));
  });
  grid.querySelectorAll("[data-del-product]").forEach((btn) => {
    btn.addEventListener("click", () => deleteProduct(btn.dataset.delProduct));
  });
}

function editProduct(id) {
  const isNew = !id;
  const p = state.products.find((x) => x.id === id) || {
    id: "",
    name: "",
    category: "",
    tag: "",
    image: "assets/alphonso-mango.webp",
    gallery: [],
    weights: [{ label: "5 kg", price: 1999 }],
    defaultWeight: 0,
    rating: 4.5,
    reviews: 0,
    description: "",
    originalPrice: null,
    discount: null,
    origin: "",
    season: "",
    piecesNote: "",
    active: true,
    sortOrder: 0,
  };

  const storedImage = p.imageStored ?? p.image ?? "";
  const storedGallery = p.galleryStored ?? p.gallery ?? [];
  const galleryList = Array.isArray(storedGallery) ? storedGallery : [];

  openModal(
    isNew ? "Add new product" : `Edit: ${p.name}`,
    `<div class="form-grid">
      ${field(
        "Product ID (slug)",
        `<input name="id" id="product-id-input" value="${escapeAttr(p.id)}" ${isNew ? "" : "readonly"} required pattern="[a-z0-9]+(-[a-z0-9]+)*" placeholder="chinna-rasalu" />
         <p class="field-hint">Lowercase letters, numbers, and hyphens only. Used in product URLs.</p>`
      )}
      ${field(
        "Product name",
        `<input name="name" id="product-name-input" value="${escapeAttr(p.name)}" required placeholder="Chinna Rasalu Mango" />`
      )}
      ${field(
        "Category",
        `<input name="category" value="${escapeAttr(p.category || "")}" placeholder="Chinna Rasalu, Alphonso…" />
         <p class="field-hint">Group products on the store (e.g. Chinna Rasalu). Optional.</p>`
      )}
      ${field(
        "Tag / badge",
        `<input name="tag" value="${escapeAttr(p.tag || "")}" placeholder="Premium, Organic…" />`
      )}
      ${field("Sort order", `<input name="sortOrder" type="number" value="${p.sortOrder ?? 0}" />`)}

      <div class="full image-field image-field--product">
        <div class="image-preview image-preview--product" id="img-preview-main">…</div>
        <div>
          <label>Main product image</label>
          <input name="image" id="product-image-url" value="${escapeAttr(storedImage)}" required placeholder="Paste URL or upload below" />
          <p class="field-hint size-guide">Image size: <strong>800 × 800 px</strong> (square). Same size as homepage and Housing product photos. JPG / PNG / WebP, max 5 MB.</p>
          <label>Upload image (800 × 800 px)</label>
          <input type="file" id="product-image-file" accept="image/jpeg,image/png,image/webp" />
        </div>
      </div>

      <div class="full gallery-slots-wrap">
        <label>Product gallery (4 thumbnails on product page)</label>
        <p class="field-hint">Image size for each thumbnail: <strong>800 × 800 px</strong> (square). JPG / PNG / WebP, max 5 MB.</p>
        <div class="gallery-slots" id="gallery-slots">${buildGallerySlotsHtml(galleryList, storedImage)}</div>
      </div>

      <div class="full"><label>Description</label>
        <textarea name="description" rows="3">${escapeHtml(p.description || "")}</textarea></div>

      <div><label>Rating</label><input name="rating" type="number" step="0.1" min="0" max="5" value="${p.rating}" /></div>
      <div><label>Review count</label><input name="reviews" type="number" min="0" value="${p.reviews}" /></div>
      <div><label>Original price (₹)</label><input name="originalPrice" type="number" min="0" value="${p.originalPrice ?? ""}" /></div>
      <div><label>Discount %</label><input name="discount" type="number" min="0" max="100" value="${p.discount ?? ""}" /></div>
      <div><label>Origin</label><input name="origin" value="${escapeAttr(p.origin || "")}" /></div>
      <div><label>Season</label><input name="season" value="${escapeAttr(p.season || "")}" /></div>
      <div class="full"><label>Pieces note</label><input name="piecesNote" value="${escapeAttr(p.piecesNote || "")}" placeholder="(Approx. 8-10 pieces per kg)" /></div>

      <div><label>Shelf life</label><input name="shelfLife" value="${escapeAttr(p.shelfLife || "")}" placeholder="5-7 days when ripe" /></div>
      <div><label>Storage</label><input name="storage" value="${escapeAttr(p.storage || "")}" placeholder="Room temperature until ripe" /></div>
      <div class="full"><label>Certification</label><input name="certification" value="${escapeAttr(p.certification || "")}" placeholder="Farm Fresh Certified" /></div>

      <div class="full weight-rows">
        <label>Weight options &amp; rates (₹)</label>
        <p class="field-hint">Set label and price for each tier (e.g. 2 kg → ₹299, 5 kg → ₹599, 10 kg → ₹1099, 15 kg → ₹2499). Add a row with “bulk” or “society” in the label for corporate orders.</p>
        <div id="weight-rows">${buildWeightRowsHtml(p.weights)}</div>
        <button type="button" class="btn btn--ghost btn--sm" id="btn-add-weight">+ Add weight tier</button>
      </div>
      <div><label>Default weight (row index, 0 = first)</label><input name="defaultWeight" type="number" min="0" value="${p.defaultWeight ?? 0}" /></div>
      <div class="full checkbox-field">
        <input type="checkbox" name="active" id="product-active" ${p.active !== false ? "checked" : ""} />
        <label for="product-active">Visible on store</label>
      </div>
    </div>`,
    async (fd, form) => {
      const weights = collectWeightsFromForm(form);
      if (!weights.length) throw new Error("Add at least one weight / price tier");

      const gallery = collectGalleryFromForm(form);
      if (!gallery.length) gallery.push(String(fd.get("image") || "").trim());

      const productId = String(fd.get("id") || "")
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "");
      if (!productId) throw new Error("Product ID is required (use lowercase letters, numbers, hyphens)");
      await adminRequest("/products", {
        method: "POST",
        body: JSON.stringify({
          id: productId,
          name: fd.get("name"),
          category: fd.get("category"),
          tag: fd.get("tag"),
          image: fd.get("image"),
          gallery,
          description: fd.get("description"),
          rating: Number(fd.get("rating")),
          reviews: Number(fd.get("reviews")),
          originalPrice: fd.get("originalPrice") ? Number(fd.get("originalPrice")) : null,
          discount: fd.get("discount") ? Number(fd.get("discount")) : null,
          weights,
          defaultWeight: Number(fd.get("defaultWeight")) || 0,
          origin: fd.get("origin"),
          season: fd.get("season"),
          piecesNote: fd.get("piecesNote"),
          shelfLife: fd.get("shelfLife"),
          storage: fd.get("storage"),
          certification: fd.get("certification"),
          sortOrder: Number(fd.get("sortOrder")) || 0,
          active: fd.get("active") === "on",
        }),
        ...authOpts(),
      });
      showToast("Product saved successfully", "success");
      await loadProducts();
      await loadDashboard();
    },
    true
  );

  const form = document.getElementById("modal-form");
  wireImageUpload(form, "img-preview-main", "product-image-file", "image");
  wireGallerySlots(form);
  wireWeightRows(form);

  if (isNew) {
    const nameInput = form.querySelector("#product-name-input");
    const idInput = form.querySelector("#product-id-input");
    const slugifyName = (value) =>
      String(value || "")
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "");
    nameInput?.addEventListener("input", () => {
      if (!idInput || idInput.dataset.userEdited === "1") return;
      idInput.value = slugifyName(nameInput.value);
    });
    idInput?.addEventListener("input", () => {
      idInput.dataset.userEdited = idInput.value.trim() ? "1" : "";
    });
  }
}

async function deleteProduct(id) {
  if (!confirm(`Delete product "${id}"? This cannot be undone.`)) return;
  await adminRequest(`/products/${id}`, { method: "DELETE", ...authOpts() });
  showToast("Product deleted", "success");
  await loadProducts();
  await loadDashboard();
}

async function loadCoupons() {
  const data = await adminRequest("/coupons", authOpts());
  state.coupons = data.coupons || [];
  const tbody = document.getElementById("coupons-tbody");
  if (!tbody) return;
  tbody.innerHTML = state.coupons
    .map(
      (c) => `<tr>
      <td><strong>${c.code}</strong></td>
      <td>${c.type === "percent" ? "Percent" : "Fixed ₹"}</td>
      <td>${c.type === "percent" ? `${c.value}%` : `₹${c.value}`}</td>
      <td>${c.min_subtotal ? `₹${c.min_subtotal}` : "—"}</td>
      <td><span class="badge ${c.active ? "badge--on" : "badge--off"}">${c.active ? "Active" : "Off"}</span></td>
      <td>
        <button type="button" class="btn btn--ghost btn--sm" data-edit-coupon="${c.id}">Edit</button>
        <button type="button" class="btn btn--danger btn--sm" data-del-coupon="${c.id}">Delete</button>
      </td>
    </tr>`
    )
    .join("");

  document.querySelectorAll("[data-edit-coupon]").forEach((btn) => {
    btn.addEventListener("click", () => editCoupon(state.coupons.find((x) => x.id === btn.dataset.editCoupon)));
  });
  document.querySelectorAll("[data-del-coupon]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      if (!confirm("Delete this coupon?")) return;
      await adminRequest(`/coupons/${btn.dataset.delCoupon}`, { method: "DELETE", ...authOpts() });
      showToast("Coupon deleted", "success");
      await loadCoupons();
    });
  });
}

function editCoupon(c) {
  const isNew = !c;
  openModal(
    isNew ? "Add coupon" : `Edit: ${c.code}`,
    `${field(
      "Coupon code",
      `<input name="code" value="${escapeAttr(c?.code || "")}" required ${c ? "readonly" : ""} placeholder="FRESH150" style="text-transform:uppercase" />`
    )}
    ${field(
      "Discount type",
      `<select name="type">
       <option value="fixed" ${c?.type === "fixed" ? "selected" : ""}>Fixed amount (₹ off)</option>
       <option value="percent" ${c?.type === "percent" ? "selected" : ""}>Percentage (% off)</option>
     </select>`
    )}
    ${field(
      "Value",
      `<input name="value" type="number" min="1" value="${c?.value ?? 150}" required placeholder="150" />`
    )}
    ${field(
      "Minimum order (₹, optional)",
      `<input name="minSubtotal" type="number" min="0" value="${c?.min_subtotal ?? ""}" placeholder="1999" />`
    )}
    <label class="checkbox-field">
      <input type="checkbox" name="active" ${c?.active !== false ? "checked" : ""} />
      <span>Active on store</span>
    </label>`,
    async (fd) => {
      await adminRequest("/coupons", {
        method: "POST",
        body: JSON.stringify({
          code: String(fd.get("code")).toUpperCase(),
          type: fd.get("type"),
          value: Number(fd.get("value")),
          minSubtotal: fd.get("minSubtotal") ? Number(fd.get("minSubtotal")) : null,
          active: fd.get("active") === "on",
        }),
        ...authOpts(),
      });
      showToast("Coupon saved", "success");
      await loadCoupons();
    }
  );
}

async function loadLocations() {
  const data = await adminRequest("/locations", authOpts());
  state.locations = data.locations || [];
  const tbody = document.getElementById("locations-tbody");
  if (!tbody) return;
  tbody.innerHTML = state.locations
    .map(
      (l) => `<tr>
      <td><code>${l.id}</code></td>
      <td>${l.city}, ${l.state}</td>
      <td>${l.region}</td>
      <td>${l.group}</td>
      <td>
        <button type="button" class="btn btn--ghost btn--sm" data-edit-loc="${l.id}">Edit</button>
        <button type="button" class="btn btn--danger btn--sm" data-del-loc="${l.id}">Delete</button>
      </td>
    </tr>`
    )
    .join("");

  document.querySelectorAll("[data-edit-loc]").forEach((btn) => {
    btn.addEventListener("click", () => editLocation(state.locations.find((x) => x.id === btn.dataset.editLoc)));
  });
  document.querySelectorAll("[data-del-loc]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      if (!confirm("Delete this location?")) return;
      await adminRequest(`/locations/${btn.dataset.delLoc}`, { method: "DELETE", ...authOpts() });
      showToast("Location deleted", "success");
      await loadLocations();
    });
  });
}

function editLocation(l) {
  const isNew = !l;
  openModal(
    isNew ? "Add delivery location" : `Edit: ${l?.city || l?.id || "location"}`,
    `<div class="form-grid">
      ${isNew ? field("Quick pick (India)", `<select name="cityPreset">${buildCityPresetOptions("")}</select>`, { full: true }) : ""}
      ${field("ID (slug)", `<input name="id" value="${escapeAttr(l?.id || "")}" ${isNew ? "" : "readonly"} required placeholder="hyderabad" />`)}
      ${field("City", `<input name="city" value="${escapeAttr(l?.city || "")}" required />`)}
      ${field("State", `<input name="state" value="${escapeAttr(l?.state || "")}" required />`)}
      ${field("Country", `<input name="country" value="${escapeAttr(l?.country || "India")}" required />`)}
      ${field(
        "Region",
        `<select name="region">
          <option value="india" ${l?.region === "india" || !l?.region ? "selected" : ""}>India</option>
          <option value="international" ${l?.region === "international" ? "selected" : ""}>International</option>
        </select>`
      )}
      ${field("Delivery group", `<select name="group" required>${buildGroupOptions(l?.group || LOCATION_GROUPS[0])}</select>`)}
      ${field("PIN / ZIP label", `<input name="pinLabel" value="${escapeAttr(l?.pinLabel || "")}" placeholder="PIN Code" />`)}
      ${field("Sort order", `<input name="sortOrder" type="number" value="${l?.sortOrder ?? 0}" />`)}
      <label class="checkbox-field full">
        <input type="checkbox" name="active" id="loc-active" ${l?.active !== false ? "checked" : ""} />
        <span>Active on storefront</span>
      </label>
    </div>`,
    async (fd) => {
      await adminRequest("/locations", {
        method: "POST",
        body: JSON.stringify({
          id: String(fd.get("id") || "").trim(),
          city: fd.get("city"),
          state: fd.get("state"),
          country: fd.get("country"),
          region: fd.get("region"),
          group: fd.get("group"),
          pinLabel: fd.get("pinLabel") || null,
          sortOrder: Number(fd.get("sortOrder")) || 0,
          active: fd.get("active") === "on",
        }),
        ...authOpts(),
      });
      showToast("Location saved", "success");
      await loadLocations();
    }
  );

  wireLocationForm(document.getElementById("modal-form"));
}

function wireLocationForm(form) {
  if (!form) return;
  const preset = form.elements.cityPreset;
  if (!preset) return;
  preset.addEventListener("change", () => {
    const match = INDIAN_CITIES.find((c) => c.id === preset.value);
    if (!match) return;
    const idEl = form.elements.id;
    if (idEl && !idEl.readOnly) idEl.value = match.id;
    if (form.elements.city) form.elements.city.value = match.city;
    if (form.elements.state) form.elements.state.value = match.state;
    if (form.elements.country) form.elements.country.value = "India";
    if (form.elements.region) form.elements.region.value = "india";
    const groupEl = form.elements.group;
    if (groupEl) {
      const hasOption = [...groupEl.options].some((o) => o.value === match.group);
      if (hasOption) groupEl.value = match.group;
    }
  });
}

function bannerPageKey(page) {
  if (page === "corporate" || page === "housing" || page === "apartments") return page;
  return "home";
}

const BANNER_PAGE_META = {
  home: {
    api: "/hero-slides",
    track: "hero-slides-scroll",
    stateKey: "heroSlides",
    place: "Homepage only",
    where: "home page",
    other: "Corporate Gifting or Housing",
  },
  corporate: {
    api: "/corporate-slides",
    track: "corp-slides-scroll",
    stateKey: "corpSlides",
    place: "Corporate Gifting only",
    where: "Corporate Gifting page",
    other: "homepage or Housing",
  },
  housing: {
    api: "/housing-slides",
    track: "housing-slides-scroll",
    stateKey: "housingSlides",
    place: "Housing page only",
    where: "Housing page",
    other: "homepage, Corporate Gifting, or Apartments",
  },
  apartments: {
    api: "/apartments-slides",
    track: "apartments-slides-scroll",
    stateKey: "apartmentsSlides",
    place: "Apartments & Community only",
    where: "Apartments & Community page",
    other: "homepage, Corporate Gifting, or Housing",
  },
};

async function loadHeroSlides() {
  return loadBanners("home");
}

async function loadCorpBanners() {
  await loadPageCopy("corporate");
  return loadBanners("corporate");
}

async function loadHousingBanners() {
  await loadPageCopy("housing");
  return loadBanners("housing");
}

async function loadApartmentsBanners() {
  await loadPageCopy("apartments");
  return loadBanners("apartments");
}

async function loadPageCopy(id) {
  const form = document.querySelector(`[data-page-copy="${id}"]`);
  if (!form) return;
  try {
    const data = await adminRequest(`/page-heroes/${encodeURIComponent(id)}`, authOpts());
    const hero = data.hero || {};
    const set = (name, val) => {
      if (form.elements[name]) form.elements[name].value = val || "";
    };
    set("pill", hero.pill);
    set("title", hero.title);
    set("description", hero.description);
    set("ctaLabel", hero.ctaLabel);
    set("ctaLink", hero.ctaLink);
    set("cta2Label", hero.cta2Label);
    set("cta2Link", hero.cta2Link);
    set("shopTitle", hero.shopTitle);
    set("shopSubtitle", hero.shopSubtitle);
  } catch {
    /* keep HTML defaults */
  }
}

async function loadBanners(page = "home") {
  const pageKey = bannerPageKey(page);
  const meta = BANNER_PAGE_META[pageKey];
  const data = await adminRequest(meta.api, authOpts());
  const slides = data.slides || [];
  state[meta.stateKey] = slides;

  const track = document.getElementById(meta.track);
  if (!track) return;
  if (!slides.length) {
    track.innerHTML = `<p class="hero-slides-empty">No banners yet for this page only. Click “Add image”. These will not appear on the ${meta.other} pages.</p>`;
    return;
  }
  track.innerHTML = slides
    .map((s) => {
      const img = resolveImageUrl(s.imageStored || s.image);
      return `
      <article class="hero-slide-card ${s.active === false ? "is-hidden" : ""}" data-id="${escapeAttr(s.id)}">
        <button type="button" class="hero-slide-card__preview" data-edit-banner="${escapeAttr(s.id)}" aria-label="Edit ${escapeAttr(s.title || "banner")}">
          <img src="${img}" alt="${escapeAttr(s.alt || s.title || "Banner")}" />
        </button>
        <div class="hero-slide-card__body">
          <strong>${escapeHtml(s.title || "Untitled")}</strong>
          <small>${s.link ? escapeHtml(s.link) : "Opens image preview"}</small>
          <span class="badge badge--place">${meta.place}</span>
          <span class="badge ${s.active !== false ? "badge--on" : "badge--off"}">${s.active !== false ? "Live" : "Hidden"}</span>
          <div class="hero-slide-card__actions">
            <button type="button" class="btn btn--primary btn--sm" data-edit-banner="${escapeAttr(s.id)}">Edit</button>
            <button type="button" class="btn btn--danger btn--sm" data-del-banner="${escapeAttr(s.id)}">Delete</button>
          </div>
        </div>
      </article>`;
    })
    .join("");

  track.querySelectorAll("[data-edit-banner]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const slide = slides.find((x) => x.id === btn.dataset.editBanner);
      editHeroSlide(slide || null, pageKey);
    });
  });
  track.querySelectorAll("[data-del-banner]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      if (!confirm(`Remove this banner from the ${meta.where}? It will not affect the other pages.`)) return;
      await adminRequest(`${meta.api}/${encodeURIComponent(btn.dataset.delBanner)}`, {
        method: "DELETE",
        ...authOpts(),
      });
      showToast("Banner removed", "success");
      await loadBanners(pageKey);
    });
  });
}

const BANNER_LINK_GROUPS = [
  {
    label: "Quick pick",
    options: [
      { value: "", label: "None — open image preview" },
      { value: "#products", label: "Products  —  #products" },
    ],
  },
  {
    label: "Home page",
    options: [
      { value: "/", label: "Home  —  /" },
      { value: "#home", label: "Home banners  —  #home" },
      { value: "#features", label: "Why Village Mangoes  —  #features" },
      { value: "#products", label: "Products  —  #products" },
      { value: "#gifting", label: "Gifting  —  #gifting" },
      { value: "#locations", label: "Delivery  —  #locations" },
      { value: "#contact", label: "Contact  —  #contact" },
    ],
  },
  {
    label: "Shop & gifting",
    options: [
      { value: "/corporate-gifting", label: "Corporate gifting" },
      { value: "/apartments-community", label: "Apartments & Community" },
      { value: "/apartments-community#quote", label: "Apartment / community quote form" },
      { value: "/housing", label: "Housing products" },
      { value: "/housing#shop-products", label: "Housing shop section" },
      { value: "/apartments-community#quote", label: "Apartment / community quote form" },
      { value: "/corporate-gifting#packages", label: "Gift packages" },
      { value: "/corporate-gifting#quote", label: "Request a quote" },
      { value: "/product?id=gift-box", label: "Gift Box product" },
      { value: "/cart", label: "Cart" },
      { value: "/checkout", label: "Checkout" },
    ],
  },
  {
    label: "Account & orders",
    options: [
      { value: "/login", label: "Login" },
      { value: "/signup", label: "Sign up" },
      { value: "/my-orders", label: "My orders" },
      { value: "/order-status", label: "Track order" },
    ],
  },
];

function normalizeBannerLink(link) {
  const v = String(link || "").trim();
  if (!v) return "";
  if (v.startsWith("#")) return `/${v}`;
  return v;
}

function linksMatch(a, b) {
  return a === b || normalizeBannerLink(a) === normalizeBannerLink(b);
}

function bannerLinkOptions(selected) {
  const current = String(selected || "").trim();
  const groups = BANNER_LINK_GROUPS.map((g) => ({
    label: g.label,
    options: g.options.map((o) => ({ ...o })),
  }));
  const products = (state.products || [])
    .filter((p) => p.id)
    .map((p) => ({
      value: `/product?id=${encodeURIComponent(p.id)}`,
      label: p.name || p.id,
    }));
  if (products.length) {
    groups.push({ label: "Product pages", options: products });
  }
  groups.push({
    label: "Custom",
    options: [{ value: "__custom__", label: "Custom URL…" }],
  });

  const known = groups.flatMap((g) => g.options);
  const isKnown = !current || known.some((o) => linksMatch(o.value, current));

  const optionHtml = (value, label) => {
    const match = linksMatch(value, current) || (value === "" && !current);
    return `<option value="${escapeAttr(value)}" ${match ? "selected" : ""}>${escapeHtml(label)}</option>`;
  };

  let html = `<select name="link" id="banner-link" size="12">`;
  groups.forEach((group) => {
    html += `<optgroup label="${escapeAttr(group.label)}">`;
    group.options.forEach((o) => {
      html += optionHtml(o.value, o.label);
    });
    html += `</optgroup>`;
  });
  html += `</select>`;
  html += `<input type="text" name="link_custom" id="banner-link-custom" value="${!isKnown ? escapeAttr(current) : ""}" placeholder="https://… or /page" ${isKnown ? "hidden" : ""} />`;
  html += `<p class="field-hint">Click a row to select it. Use <strong>Products — #products</strong> to open the products section.</p>`;
  return html;
}

function resolveBannerLink(fd) {
  const selected = String(fd.get("link") || "").trim();
  if (selected === "__custom__") return String(fd.get("link_custom") || "").trim();
  return selected;
}

function wireBannerLinkSelect() {
  const sel = document.getElementById("banner-link");
  const custom = document.getElementById("banner-link-custom");
  if (!sel || !custom) return;
  const toggle = () => {
    custom.hidden = sel.value !== "__custom__";
  };
  sel.addEventListener("change", toggle);
  toggle();
}

async function editHeroSlide(slide, page = "home") {
  if (!state.products.length) {
    try {
      await loadProducts();
    } catch {
      /* keep empty product group */
    }
  }
  const pageKey = bannerPageKey(page);
  const meta = BANNER_PAGE_META[pageKey];
  const list = state[meta.stateKey] || [];
  const isNew = !slide;
  openModal(
    isNew ? `Add ${meta.place.replace(" only", "")} banner` : `Edit banner: ${slide?.title || slide?.id || ""}`,
    `<div class="form-grid">
      <p class="banner-place-note full">This image appears <strong>only on the ${meta.where}</strong>. It will not show on the ${meta.other} pages.</p>
      <p class="field-hint full size-guide">Image size: <strong>1920 × 650 px</strong> (wide landscape). JPG / PNG / WebP / GIF, max 5 MB.</p>
      <div class="image-preview full" id="banner-preview">No image</div>
      ${field("Upload banner (1920 × 650 px)", `<input type="file" id="banner-file" accept="image/jpeg,image/png,image/webp,image/gif" />`, { full: true })}
      ${field("Image URL", `<input name="image" value="${escapeAttr(slide?.imageStored || slide?.image || "")}" required placeholder="Upload above or paste image URL" />`, { full: true })}
      ${field("Banner name (admin only)", `<input name="title" value="${escapeAttr(slide?.title || "")}" placeholder="e.g. Housing mangoes" />`)}
      <div class="field field--full">
        <span>Click opens (link)</span>
        ${bannerLinkOptions(slide?.link)}
      </div>
      ${field("Alt text", `<input name="alt" value="${escapeAttr(slide?.alt || "")}" placeholder="Festival hampers for housing societies" />`)}
      ${field("Sort order", `<input name="sortOrder" type="number" value="${slide?.sortOrder ?? list?.length ?? 0}" />`)}
      ${isNew ? "" : `<input type="hidden" name="id" value="${escapeAttr(slide.id)}" />`}
      <label class="checkbox-field full">
        <input type="checkbox" name="active" ${slide?.active !== false ? "checked" : ""} />
        <span>Show on the ${meta.where}</span>
      </label>
    </div>`,
    async (fd) => {
      await adminRequest(meta.api, {
        method: "POST",
        body: JSON.stringify({
          id: fd.get("id") || undefined,
          image: fd.get("image"),
          title: fd.get("title"),
          link: resolveBannerLink(fd),
          alt: fd.get("alt"),
          sortOrder: Number(fd.get("sortOrder")) || 0,
          active: fd.get("active") === "on",
        }),
        ...authOpts(),
      });
      showToast(isNew ? "Banner added" : "Banner saved", "success");
      await loadBanners(pageKey);
    },
    true
  );
  wireImageUpload(document.getElementById("modal-form"), "banner-preview", "banner-file", "image");
  wireBannerLinkSelect();
}

async function loadGiftPackages() {
  const data = await adminRequest("/gift-packages", authOpts());
  state.giftPackages = data.packages || [];
  const tbody = document.getElementById("packages-tbody");
  if (!tbody) return;
  if (!state.giftPackages.length) {
    tbody.innerHTML = `<tr><td colspan="5">No gift packages yet. Click “Add package”.</td></tr>`;
    return;
  }
  tbody.innerHTML = state.giftPackages
    .map((p) => {
      const feats = (p.features || []).slice(0, 2).join(" · ");
      const extra = (p.features || []).length > 2 ? ` +${p.features.length - 2}` : "";
      return `<tr>
      <td><strong>${escapeHtml(p.name)}</strong>${p.featured ? ' <span class="badge badge--on">Popular</span>' : ""}<br><code>${escapeHtml(p.id)}</code></td>
      <td>₹${Number(p.price || 0).toLocaleString("en-IN")}</td>
      <td>${escapeHtml(feats)}${extra}</td>
      <td><span class="badge ${p.active ? "badge--on" : "badge--off"}">${p.active ? "Live" : "Hidden"}</span></td>
      <td>
        <button type="button" class="btn btn--ghost btn--sm" data-edit-package="${escapeAttr(p.id)}">Edit</button>
        <button type="button" class="btn btn--danger btn--sm" data-del-package="${escapeAttr(p.id)}">Delete</button>
      </td>
    </tr>`;
    })
    .join("");

  tbody.querySelectorAll("[data-edit-package]").forEach((btn) => {
    btn.addEventListener("click", () => {
      editGiftPackage(state.giftPackages.find((x) => x.id === btn.dataset.editPackage));
    });
  });
  tbody.querySelectorAll("[data-del-package]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      if (!confirm("Remove this gift package from Corporate Gifting?")) return;
      await adminRequest(`/gift-packages/${encodeURIComponent(btn.dataset.delPackage)}`, {
        method: "DELETE",
        ...authOpts(),
      });
      showToast("Package removed", "success");
      await loadGiftPackages();
    });
  });
}

function editGiftPackage(pkg) {
  const isNew = !pkg;
  const featuresText = (pkg?.features || []).join("\n");
  openModal(
    isNew ? "Add gift package" : `Edit: ${pkg.name}`,
    `<div class="form-grid">
      ${field(
        "Package ID",
        `<input name="id" value="${escapeAttr(pkg?.id || "")}" ${pkg ? "readonly" : ""} required placeholder="essential" />
         <p class="field-hint">Lowercase letters and hyphens. Used in the quote form.</p>`
      )}
      ${field("Name", `<input name="name" value="${escapeAttr(pkg?.name || "")}" required placeholder="Essential Box" />`)}
      ${field("Price (₹ per box)", `<input name="price" type="number" min="0" value="${pkg?.price ?? 1499}" required />`)}
      ${field("Sort order", `<input name="sortOrder" type="number" value="${pkg?.sortOrder ?? state.giftPackages?.length ?? 0}" />`)}
      <div class="full">
        <label>Features (one per line)</label>
        <textarea name="features" rows="7" required placeholder="4 premium mangoes (approx. 2 kg)">${escapeHtml(featuresText)}</textarea>
      </div>
      ${field("Linked product ID", `<input name="productId" value="${escapeAttr(pkg?.productId || "gift-box")}" placeholder="gift-box" />`)}
      ${isNew ? "" : `<input type="hidden" name="id_locked" value="${escapeAttr(pkg.id)}" />`}
      <label class="checkbox-field">
        <input type="checkbox" name="featured" ${pkg?.featured ? "checked" : ""} />
        <span>Most popular (highlighted on store)</span>
      </label>
      <label class="checkbox-field">
        <input type="checkbox" name="active" ${pkg?.active !== false ? "checked" : ""} />
        <span>Show on Corporate Gifting</span>
      </label>
    </div>`,
    async (fd) => {
      await adminRequest("/gift-packages", {
        method: "POST",
        body: JSON.stringify({
          id: fd.get("id"),
          name: fd.get("name"),
          price: Number(fd.get("price")),
          features: fd.get("features"),
          featured: fd.get("featured") === "on",
          productId: fd.get("productId"),
          sortOrder: Number(fd.get("sortOrder")) || 0,
          active: fd.get("active") === "on",
        }),
        ...authOpts(),
      });
      showToast(isNew ? "Package added" : "Package saved", "success");
      await loadGiftPackages();
    },
    true
  );
}

async function loadGiftAudiences() {
  const data = await adminRequest("/gift-audiences", authOpts());
  state.giftAudiences = data.audiences || [];
  const track = document.getElementById("audiences-scroll");
  if (!track) return;
  if (!state.giftAudiences.length) {
    track.innerHTML = `<p class="hero-slides-empty">No tiles yet. Add Apartments, Housing, Community, and Corporates — each photo shows above Featured Products.</p>`;
    return;
  }
  track.innerHTML = state.giftAudiences
    .map((s) => {
      const img = resolveImageUrl(s.imageStored || s.image);
      return `
      <article class="hero-slide-card ${s.active === false ? "is-hidden" : ""}" data-id="${escapeAttr(s.id)}">
        <button type="button" class="hero-slide-card__preview" data-edit-audience="${escapeAttr(s.id)}" aria-label="Edit ${escapeAttr(s.name || "audience")}">
          <img src="${img}" alt="${escapeAttr(s.name || "Audience")}" />
        </button>
        <div class="hero-slide-card__body">
          <strong>${escapeHtml(s.name || "Untitled")}${s.featured ? ' <span class="badge badge--on">Featured</span>' : ""}</strong>
          <small>${escapeHtml(s.description || s.link || "")}</small>
          <span class="badge ${s.active !== false ? "badge--on" : "badge--off"}">${s.active !== false ? "Live" : "Hidden"}</span>
          <div class="hero-slide-card__actions">
            <button type="button" class="btn btn--primary btn--sm" data-edit-audience="${escapeAttr(s.id)}">Edit</button>
            <button type="button" class="btn btn--danger btn--sm" data-del-audience="${escapeAttr(s.id)}">Delete</button>
          </div>
        </div>
      </article>`;
    })
    .join("");

  track.querySelectorAll("[data-edit-audience]").forEach((btn) => {
    btn.addEventListener("click", () => {
      editGiftAudience(state.giftAudiences.find((x) => x.id === btn.dataset.editAudience) || null);
    });
  });
  track.querySelectorAll("[data-del-audience]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      if (!confirm("Remove this tile from above Featured Products?")) return;
      await adminRequest(`/gift-audiences/${encodeURIComponent(btn.dataset.delAudience)}`, {
        method: "DELETE",
        ...authOpts(),
      });
      showToast("Audience removed", "success");
      await loadGiftAudiences();
    });
  });
}

const AUDIENCE_DEFAULT_LINKS = {
  apartments: "/apartments-community",
  community: "/apartments-community",
  housing: "/housing",
  corporates: "/corporate-gifting",
};

async function editGiftAudience(aud) {
  const isNew = !aud;
  const defaultLink = AUDIENCE_DEFAULT_LINKS[aud?.id] || "/apartments-community";
  openModal(
    isNew ? "Add audience tile" : `Edit tile: ${aud.name}`,
    `<div class="form-grid">
      <p class="toolbar__sub full">This photo is the tile above <strong>Featured Products</strong> (Apartments, Housing, Community, Corporates). Upload a new image to replace it on the store.</p>
      <p class="field-hint full size-guide">Image size: <strong>1200 × 800 px</strong> (landscape). JPG / PNG / WebP / GIF, max 5 MB.</p>
      <div class="image-preview full" id="audience-preview">No image</div>
      ${field("Upload tile photo (1200 × 800 px)", `<input type="file" id="audience-file" accept="image/jpeg,image/png,image/webp,image/gif" />`, { full: true })}
      ${field("Image URL", `<input name="image" value="${escapeAttr(aud?.imageStored || aud?.image || "")}" required placeholder="Upload above or paste image URL" />`, { full: true })}
      ${field(
        "ID",
        `<input name="id" value="${escapeAttr(aud?.id || "")}" ${aud ? "readonly" : ""} required placeholder="apartments" />
         <p class="field-hint">Lowercase letters and hyphens. Example: apartments, housing, community, corporates.</p>`
      )}
      ${field("Name", `<input name="name" value="${escapeAttr(aud?.name || "")}" required placeholder="Apartments" />`)}
      ${field("Button label", `<input name="cta" value="${escapeAttr(aud?.cta || "Enquire now")}" placeholder="Plan apartment order" />`)}
      <div class="full">
        <label>Short description</label>
        <textarea name="description" rows="3" required placeholder="Bulk mangoes for apartment complexes and RWAs.">${escapeHtml(aud?.description || "")}</textarea>
      </div>
      <div class="field field--full">
        <span>Click opens (link)</span>
        ${bannerLinkOptions(aud?.link || defaultLink)}
      </div>
      ${field("Sort order", `<input name="sortOrder" type="number" value="${aud?.sortOrder ?? state.giftAudiences?.length ?? 0}" />`)}
      <label class="checkbox-field">
        <input type="checkbox" name="featured" ${aud?.featured ? "checked" : ""} />
        <span>Featured tile (yellow badge — use for Corporates)</span>
      </label>
      <label class="checkbox-field">
        <input type="checkbox" name="active" ${aud?.active !== false ? "checked" : ""} />
        <span>Show above Featured Products</span>
      </label>
    </div>`,
    async (fd) => {
      await adminRequest("/gift-audiences", {
        method: "POST",
        body: JSON.stringify({
          id: fd.get("id"),
          name: fd.get("name"),
          description: fd.get("description"),
          image: fd.get("image"),
          link: resolveBannerLink(fd),
          cta: fd.get("cta"),
          featured: fd.get("featured") === "on",
          sortOrder: Number(fd.get("sortOrder")) || 0,
          active: fd.get("active") === "on",
        }),
        ...authOpts(),
      });
      showToast(isNew ? "Audience added" : "Audience saved", "success");
      await loadGiftAudiences();
    },
    true
  );
  wireImageUpload(document.getElementById("modal-form"), "audience-preview", "audience-file", "image");
  wireBannerLinkSelect();
}

const QUOTE_STATUS_LABELS = {
  new: "New",
  contacted: "Contacted",
  closed: "Closed",
};

function quoteSourceLabel(source) {
  if (source === "community") return "Community";
  if (source === "housing") return "Housing";
  if (source === "corporate") return "Corporate";
  return "Apartments";
}

async function loadQuotes() {
  const tbody = document.getElementById("quotes-tbody");
  if (!tbody) return;
  tbody.innerHTML = `<tr><td colspan="7">Loading…</td></tr>`;
  try {
    const data = await adminRequest("/quotes", authOpts());
    const quotes = data.quotes || [];
    state.quotes = quotes;
    if (!quotes.length) {
      tbody.innerHTML = `<tr><td colspan="7">No quote requests yet. Apartment &amp; community form submissions appear here.</td></tr>`;
      return;
    }
    tbody.innerHTML = quotes
      .map((q) => {
        const status = q.status || "new";
        const badge =
          status === "closed" ? "badge--off" : status === "contacted" ? "badge--on" : "badge--place";
        return `<tr>
          <td><code>${escapeHtml(q.id)}</code></td>
          <td>${escapeHtml(quoteSourceLabel(q.source))}</td>
          <td>${escapeHtml(q.organization || "—")}</td>
          <td>${escapeHtml(q.contactName || "—")}<br><small>${escapeHtml(q.phone || "")}</small></td>
          <td>${q.quantity != null ? escapeHtml(String(q.quantity)) : "—"}</td>
          <td><span class="badge ${badge}">${escapeHtml(QUOTE_STATUS_LABELS[status] || status)}</span></td>
          <td><button type="button" class="btn btn--primary btn--sm" data-view-quote="${escapeAttr(q.id)}">View</button></td>
        </tr>`;
      })
      .join("");
    tbody.querySelectorAll("[data-view-quote]").forEach((btn) => {
      btn.addEventListener("click", () => viewQuote(btn.dataset.viewQuote));
    });
  } catch (err) {
    tbody.innerHTML = `<tr><td colspan="7">${escapeHtml(err.message || "Could not load quotes")}</td></tr>`;
  }
}

function viewQuote(id) {
  const q = (state.quotes || []).find((x) => x.id === id);
  if (!q) return;
  const statusOpts = Object.entries(QUOTE_STATUS_LABELS)
    .map(
      ([value, label]) =>
        `<option value="${value}" ${q.status === value ? "selected" : ""}>${label}</option>`
    )
    .join("");
  openModal(
    `Quote ${q.id}`,
    `<div class="form-grid">
      <p class="toolbar__sub full">${escapeHtml(quoteSourceLabel(q.source))} · ${new Date(q.createdAt).toLocaleString("en-IN")}</p>
      ${field("Society / group", `<input value="${escapeAttr(q.organization || "")}" readonly />`)}
      ${field("Contact", `<input value="${escapeAttr(q.contactName || "")}" readonly />`)}
      ${field("Phone", `<input value="${escapeAttr(q.phone || "")}" readonly />`)}
      ${field("Email", `<input value="${escapeAttr(q.email || "")}" readonly />`)}
      ${field("City", `<input value="${escapeAttr(q.city || "—")}" readonly />`)}
      ${field("Quantity", `<input value="${escapeAttr(q.quantity != null ? String(q.quantity) : "—")}" readonly />`)}
      ${q.occasion ? field("Occasion", `<input value="${escapeAttr(q.occasion)}" readonly />`) : ""}
      ${q.packageId ? field("Package", `<input value="${escapeAttr(q.packageId)}" readonly />`) : ""}
      <div class="full">
        <label>Notes</label>
        <textarea rows="4" readonly>${escapeHtml(q.notes || "")}</textarea>
      </div>
      ${field("Status", `<select name="status">${statusOpts}</select>`)}
    </div>`,
    async (fd) => {
      await adminRequest(`/quotes/${encodeURIComponent(q.id)}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status: fd.get("status") }),
        ...authOpts(),
      });
      showToast("Quote status updated", "success");
      await loadQuotes();
    },
    true
  );
}

const ORDER_STATUS_LABELS = {
  pending: "Pending",
  confirmed: "Confirmed",
  packed: "Packed",
  out_for_delivery: "Out for delivery",
  delivered: "Delivered",
  cancelled: "Cancelled",
  cod_pending: "Pending (COD)",
  created: "Pending",
  paid: "Confirmed (paid)",
};

function formatOrderStatus(status) {
  return ORDER_STATUS_LABELS[status] || String(status || "").replace(/_/g, " ");
}

function buildStatusOptions(current, statuses) {
  const list = statuses?.length ? statuses : Object.keys(ORDER_STATUS_LABELS);
  return list
    .map(
      (s) =>
        `<option value="${s}" ${s === current ? "selected" : ""}>${formatOrderStatus(s)}</option>`
    )
    .join("");
}

function formatOrderDisplayId(id) {
  if (!id) return "—";
  if (/^VM-/i.test(id)) return id;
  if (String(id).startsWith("mango_order_")) {
    const hex = id.replace("mango_order_", "").replace(/-/g, "").slice(0, 6).toUpperCase();
    return `VM-${hex}`;
  }
  return id.length > 20 ? `${id.slice(0, 18)}…` : id;
}

function getOrderCustomerName(order) {
  const ship = order.shipping || {};
  const user = order.user || {};
  return ship.fullName || user.name || "Guest";
}

async function updateOrderStatus(orderId, status, options = {}) {
  const { selectEl, btnEl } = options;
  const btnLabel = btnEl?.dataset?.label || "Save status";
  try {
    if (selectEl) selectEl.disabled = true;
    if (btnEl) {
      btnEl.disabled = true;
      btnEl.textContent = "Saving…";
    }
    await adminRequest(`/orders/${encodeURIComponent(orderId)}/status`, {
      method: "PATCH",
      body: JSON.stringify({ status }),
      ...authOpts(),
    });
    const order = cachedOrders.find((x) => x.id === orderId);
    if (order) order.status = status;
    syncOrderCardUi(orderId);
    if (selectedOrderId === orderId) {
      const pill = document.querySelector("#order-detail-status-pill");
      if (pill) pill.textContent = formatOrderStatus(status);
    }
    showToast(
      `Order ${formatOrderDisplayId(orderId)} → ${formatOrderStatus(status)}`,
      "success"
    );
  } catch (err) {
    showToast(err.message, "error");
    await loadOrders();
  } finally {
    if (selectEl) selectEl.disabled = false;
    if (btnEl) {
      btnEl.disabled = false;
      btnEl.textContent = btnLabel;
    }
  }
}

function formatRupees(amount) {
  const n = Number(amount) || 0;
  return `₹${n.toLocaleString("en-IN")}`;
}

function parseKgFromWeight(label) {
  if (!label) return null;
  const m = String(label).match(/(\d+(?:\.\d+)?)\s*kg/i);
  return m ? parseFloat(m[1]) : null;
}

function formatPaymentMethod(method) {
  const m = String(method || "").toLowerCase();
  if (m === "cod") return "Cash on Delivery";
  if (m === "upi") return "UPI";
  if (m === "card") return "Card / Online";
  return method || "—";
}

function summarizeOrderItems(items) {
  const list = Array.isArray(items) ? items : [];
  let totalBoxes = 0;
  let totalKg = 0;
  let hasBulk = false;

  list.forEach((item) => {
    const qty = Number(item.quantity) || 1;
    const weight = item.weight || item.weightLabel || "";
    totalBoxes += qty;
    const kg = parseKgFromWeight(weight);
    if (kg != null) totalKg += kg * qty;
    else if (/bulk|gift|box/i.test(weight)) hasBulk = true;
  });

  return { totalBoxes, totalKg, hasBulk, lineCount: list.length };
}

function buildOrderItemsTableHtml(items) {
  const list = Array.isArray(items) ? items : [];
  if (!list.length) {
    return `<p class="order-card__items-empty">No line items saved for this order.</p>`;
  }

  const summary = summarizeOrderItems(list);
  const rows = list
    .map((item) => {
      const qty = Number(item.quantity) || 1;
      const weight = item.weight || item.weightLabel || "—";
      const kg = parseKgFromWeight(weight);
      const unitPrice = Number(item.unitPrice ?? item.unit_price) || 0;
      const lineTotal = unitPrice * qty;
      const sub =
        kg != null
          ? `${kg} kg × ${qty} box${qty !== 1 ? "es" : ""} = <strong>${kg * qty} kg</strong>`
          : `${weight} × ${qty} box${qty !== 1 ? "es" : ""}`;

      return `<tr>
        <td>
          <strong>${escapeHtml(item.name || item.productId || "Mango")}</strong>
          ${item.productId ? `<br><span class="order-items-table__sku">${escapeHtml(item.productId)}</span>` : ""}
        </td>
        <td>${escapeHtml(weight)}</td>
        <td class="order-items-table__num">${qty}</td>
        <td>${kg != null ? `${kg * qty} kg` : "—"}</td>
        <td>${formatRupees(unitPrice)}</td>
        <td><strong>${formatRupees(lineTotal)}</strong></td>
      </tr>
      <tr class="order-items-table__sub"><td colspan="6">${sub}</td></tr>`;
    })
    .join("");

  const summaryParts = [
    `<span><strong>${summary.totalBoxes}</strong> box${summary.totalBoxes !== 1 ? "es" : ""} total</span>`,
  ];
  if (summary.totalKg > 0) {
    summaryParts.push(`<span><strong>${summary.totalKg} kg</strong> mango weight</span>`);
  }
  if (summary.hasBulk) {
    summaryParts.push(`<span>Includes bulk / gift tier</span>`);
  }
  summaryParts.push(`<span>${summary.lineCount} product line${summary.lineCount !== 1 ? "s" : ""}</span>`);

  return `
    <div class="order-card__section">
      <h4 class="order-card__section-title">Mangoes ordered</h4>
      <div class="table-wrap order-items-table-wrap">
        <table class="order-items-table">
          <thead>
            <tr>
              <th>Mango variety</th>
              <th>Pack size</th>
              <th>Boxes</th>
              <th>Total kg</th>
              <th>Price / box</th>
              <th>Line total</th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
      <p class="order-items-summary">${summaryParts.join("")}</p>
    </div>`;
}

function buildOrderCustomerHtml(order) {
  const ship = order.shipping || {};
  const user = order.user || {};
  const name = ship.fullName || user.name || "Guest";
  const phone = ship.phone || user.mobile_number || "—";
  const email = ship.email || user.email || "—";

  return `
    <div class="order-card__section order-card__section--grid">
      <div>
        <h4 class="order-card__section-title">Customer</h4>
        <dl class="order-detail-dl">
          <div><dt>Name</dt><dd>${escapeHtml(name)}</dd></div>
          <div><dt>Phone</dt><dd><a href="tel:${escapeHtml(phone)}">${escapeHtml(phone)}</a></dd></div>
          <div><dt>Email</dt><dd>${escapeHtml(email)}</dd></div>
        </dl>
      </div>
      <div>
        <h4 class="order-card__section-title">Delivery</h4>
        <dl class="order-detail-dl">
          <div><dt>Location</dt><dd>${escapeHtml(ship.deliveryLocation || ship.city || "—")}</dd></div>
          <div><dt>Address</dt><dd>${escapeHtml(ship.address || "—")}</dd></div>
          <div><dt>City / State / PIN</dt><dd>${escapeHtml(
            [ship.city, ship.state, ship.pincode, ship.country !== "India" ? ship.country : ""]
              .filter(Boolean)
              .join(", ") || "—"
          )}</dd></div>
        </dl>
      </div>
    </div>`;
}

function printOrderInvoice(order) {
  const ship = order.shipping || {};
  const items = Array.isArray(order.items) ? order.items : [];
  const summary = summarizeOrderItems(items);
  const rows = items
    .map((item) => {
      const qty = Number(item.quantity) || 1;
      const weight = item.weight || "—";
      const kg = parseKgFromWeight(weight);
      const unitPrice = Number(item.unitPrice) || 0;
      const lineTotal = unitPrice * qty;
      return `<tr>
        <td>${escapeHtml(item.name || "")}</td>
        <td>${escapeHtml(weight)}</td>
        <td>${qty}</td>
        <td>${kg != null ? kg * qty + " kg" : "—"}</td>
        <td>${formatRupees(unitPrice)}</td>
        <td>${formatRupees(lineTotal)}</td>
      </tr>`;
    })
    .join("");
  const html = `<!DOCTYPE html><html><head><title>Invoice ${order.id}</title>
  <style>body{font-family:system-ui;padding:24px;max-width:720px;margin:0 auto}
  h1{font-size:1.25rem}table{width:100%;border-collapse:collapse;margin:16px 0}
  td,th{border:1px solid #ddd;padding:8px;text-align:left;font-size:13px}th{background:#fff9e6}
  .total{font-size:1.2rem;font-weight:700;margin-top:12px}
  .summary{background:#f5f5f5;padding:10px;border-radius:8px;margin:12px 0}</style></head><body>
  <h1>Village Mangoes — Order Invoice</h1>
  <p><strong>Order ID:</strong> ${escapeHtml(order.id)}<br>
  <strong>Date:</strong> ${new Date(order.created_at).toLocaleString("en-IN")}<br>
  <strong>Status:</strong> ${escapeHtml(formatOrderStatus(order.status))}</p>
  <h2>Customer</h2>
  <p>${escapeHtml(ship.fullName || "")}<br>Phone: ${escapeHtml(ship.phone || "")}<br>Email: ${escapeHtml(ship.email || "")}</p>
  <h2>Delivery</h2>
  <p>${escapeHtml(ship.deliveryLocation || ship.city || "")}<br>${escapeHtml(ship.address || "")}<br>${escapeHtml([ship.city, ship.state, ship.pincode].filter(Boolean).join(", "))}</p>
  <p class="summary"><strong>${summary.totalBoxes}</strong> boxes · <strong>${summary.totalKg > 0 ? summary.totalKg + " kg" : "—"}</strong> total mango weight</p>
  <table><thead><tr><th>Mango</th><th>Pack (kg)</th><th>Boxes</th><th>Total kg</th><th>Price/box</th><th>Line total</th></tr></thead><tbody>${rows}</tbody></table>
  <p class="total">Order total: ${escapeHtml(order.amountFormatted || "")}</p>
  <p><small>Payment: ${escapeHtml(formatPaymentMethod(order.payment_method))}</small></p>
  <script>window.onload=()=>{window.print();}</script></body></html>`;
  const w = window.open("", "_blank", "width=800,height=900");
  if (!w) {
    showToast("Allow pop-ups to print invoice", "error");
    return;
  }
  w.document.write(html);
  w.document.close();
}

let cachedOrders = [];
let cachedOrderStatuses = [];
let selectedOrderId = null;
let ordersFilter = { location: "", status: "", variety: "", groupBy: "location" };
let ordersFiltersBound = false;

function getOrderLocation(order) {
  const ship = order?.shipping || {};
  const city = String(ship.deliveryLocation || ship.city || "").trim();
  const state = String(ship.state || "").trim();
  if (city && state && !city.toLowerCase().includes(state.toLowerCase())) {
    return `${city}, ${state}`;
  }
  return city || state || String(ship.pincode || "").trim() || "Unknown location";
}

function formatOrderDateTime(value) {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function getOrderItemLines(items) {
  return (Array.isArray(items) ? items : []).map((item) => {
    const qty = Number(item.quantity) || 1;
    const weight = item.weight || item.weightLabel || "—";
    const unitPrice = Number(item.unitPrice ?? item.unit_price) || 0;
    return {
      name: item.name || item.productId || "Mango",
      qty,
      weight,
      unitPrice,
      lineTotal: unitPrice * qty,
    };
  });
}

function formatVarietiesCell(lines) {
  if (!lines.length) return "—";
  return lines
    .map(
      (line) =>
        `${escapeHtml(line.name)} · ${escapeHtml(line.weight)} × ${line.qty} @ ${formatRupees(line.unitPrice)}`
    )
    .join("<br>");
}

function formatQtyCell(lines) {
  if (!lines.length) return "—";
  return lines.map((line) => `${line.qty}`).join("<br>");
}

function formatRateCell(lines) {
  if (!lines.length) return "—";
  return lines.map((line) => formatRupees(line.unitPrice)).join("<br>");
}

function uniqueVarieties(orders) {
  const names = new Set();
  orders.forEach((order) => {
    getOrderItemLines(order.items).forEach((line) => names.add(line.name));
  });
  return [...names].sort((a, b) => a.localeCompare(b));
}

function isPendingStatus(status) {
  return ["pending", "cod_pending", "created", "paid", "confirmed", "packed", "out_for_delivery"].includes(
    String(status || "")
  );
}

function renderOrdersOverview(orders) {
  const el = document.getElementById("orders-overview");
  if (!el) return;
  const list = Array.isArray(orders) ? orders : [];
  const live = list.filter((o) => o.status !== "cancelled");
  const pending = list.filter((o) => isPendingStatus(o.status));
  const boxes = live.reduce((sum, o) => sum + summarizeOrderItems(o.items).totalBoxes, 0);
  const revenuePaise = live.reduce((sum, o) => sum + (Number(o.amountPaise) || 0), 0);
  const locations = new Set(list.map(getOrderLocation));
  const varieties = uniqueVarieties(live);

  el.innerHTML = `
    <div class="orders-overview__card"><strong>${list.length}</strong><span>Total orders</span></div>
    <div class="orders-overview__card"><strong>${pending.length}</strong><span>Pending / active</span></div>
    <div class="orders-overview__card"><strong>${boxes}</strong><span>Boxes ordered</span></div>
    <div class="orders-overview__card"><strong>${varieties.length}</strong><span>Varieties</span></div>
    <div class="orders-overview__card"><strong>${locations.size}</strong><span>Locations</span></div>
    <div class="orders-overview__card"><strong>${formatRupees(Math.round(revenuePaise / 100))}</strong><span>Order value</span></div>`;
}

function sortLabel(a, b, unknown = "") {
  if (unknown && a === unknown) return 1;
  if (unknown && b === unknown) return -1;
  return String(a).localeCompare(String(b), "en", { sensitivity: "base" });
}

function orderHasVariety(order, variety) {
  if (!variety) return true;
  return getOrderItemLines(order.items).some((line) => line.name === variety);
}

function getFilteredOrders() {
  return cachedOrders.filter((order) => {
    if (ordersFilter.location && getOrderLocation(order) !== ordersFilter.location) return false;
    if (ordersFilter.status && order.status !== ordersFilter.status) return false;
    if (ordersFilter.variety && !orderHasVariety(order, ordersFilter.variety)) return false;
    return true;
  });
}

function fillSelect(sel, current, optionsHtml) {
  if (!sel) return "";
  sel.innerHTML = optionsHtml;
  const values = [...sel.options].map((o) => o.value);
  sel.value = values.includes(current) ? current : "";
  return sel.value;
}

function populateOrderFilters(orders) {
  const locSel = document.getElementById("orders-filter-location");
  const statusSel = document.getElementById("orders-filter-status");
  const varietySel = document.getElementById("orders-filter-variety");
  const groupSel = document.getElementById("orders-group-by");
  const wrap = document.getElementById("orders-filters");
  if (wrap) wrap.hidden = !orders.length;
  if (groupSel) {
    groupSel.value = ["location", "variety", "status"].includes(ordersFilter.groupBy)
      ? ordersFilter.groupBy
      : "location";
    ordersFilter.groupBy = groupSel.value;
  }

  const locations = [...new Set(orders.map(getOrderLocation))].sort((a, b) =>
    sortLabel(a, b, "Unknown location")
  );
  ordersFilter.location = fillSelect(
    locSel,
    ordersFilter.location,
    `<option value="">All locations</option>` +
      locations.map((loc) => `<option value="${escapeAttr(loc)}">${escapeHtml(loc)}</option>`).join("")
  );

  const varieties = uniqueVarieties(orders);
  ordersFilter.variety = fillSelect(
    varietySel,
    ordersFilter.variety,
    `<option value="">All varieties</option>` +
      varieties.map((name) => `<option value="${escapeAttr(name)}">${escapeHtml(name)}</option>`).join("")
  );

  const statuses = (cachedOrderStatuses.length ? cachedOrderStatuses : Object.keys(ORDER_STATUS_LABELS))
    .slice()
    .sort((a, b) => sortLabel(formatOrderStatus(a), formatOrderStatus(b)));
  ordersFilter.status = fillSelect(
    statusSel,
    ordersFilter.status,
    `<option value="">All statuses</option>` +
      statuses
        .map((s) => `<option value="${escapeAttr(s)}">${escapeHtml(formatOrderStatus(s))}</option>`)
        .join("")
  );
}

function bindOrderFilters() {
  if (ordersFiltersBound) return;
  ordersFiltersBound = true;
  document.getElementById("orders-filter-location")?.addEventListener("change", (e) => {
    ordersFilter.location = e.target.value;
    renderOrdersBoard();
  });
  document.getElementById("orders-filter-variety")?.addEventListener("change", (e) => {
    ordersFilter.variety = e.target.value;
    renderOrdersBoard();
  });
  document.getElementById("orders-filter-status")?.addEventListener("change", (e) => {
    ordersFilter.status = e.target.value;
    renderOrdersBoard();
  });
  document.getElementById("orders-group-by")?.addEventListener("change", (e) => {
    ordersFilter.groupBy = e.target.value || "location";
    renderOrdersBoard();
  });
}

function groupOrders(orders, groupBy) {
  const groups = new Map();
  if (groupBy === "variety") {
    orders.forEach((order) => {
      const names = [...new Set(getOrderItemLines(order.items).map((line) => line.name))];
      const keys = names.length ? names : ["Unknown variety"];
      keys.forEach((key) => {
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(order);
      });
    });
  } else {
    orders.forEach((order) => {
      const key =
        groupBy === "status" ? formatOrderStatus(order.status) : getOrderLocation(order);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(order);
    });
  }
  const unknown =
    groupBy === "location" ? "Unknown location" : groupBy === "variety" ? "Unknown variety" : "";
  return [...groups.entries()].sort((a, b) => sortLabel(a[0], b[0], unknown));
}

function bindOrderRowEvents(root) {
  root.querySelectorAll("[data-order-id]").forEach((row) => {
    row.addEventListener("click", () => openOrderDetail(row.dataset.orderId));
    row.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        openOrderDetail(row.dataset.orderId);
      }
    });
  });
}

function renderOrdersBoard() {
  const listEl = document.getElementById("orders-list");
  const countEl = document.getElementById("orders-filter-count");
  if (!listEl) return;
  const filtered = getFilteredOrders();
  if (countEl) {
    countEl.textContent =
      filtered.length === cachedOrders.length
        ? `${cachedOrders.length} order${cachedOrders.length !== 1 ? "s" : ""}`
        : `Showing ${filtered.length} of ${cachedOrders.length}`;
  }
  renderOrdersOverview(cachedOrders);
  if (!filtered.length) {
    listEl.innerHTML = `<p class="orders-list__empty">No orders match these filters.</p>`;
    return;
  }

  listEl.innerHTML = groupOrders(filtered, ordersFilter.groupBy || "location")
    .map(([location, orders]) => {
      const boxes = orders.reduce((sum, o) => sum + summarizeOrderItems(o.items).totalBoxes, 0);
      const value = orders.reduce((sum, o) => sum + (Number(o.amountPaise) || 0), 0);
      const rows = orders
        .map((order) => {
          const ship = order.shipping || {};
          const lines = getOrderItemLines(order.items);
          const statusClass =
            order.status === "delivered"
              ? " order-card--delivered"
              : order.status === "cancelled"
                ? " order-card--cancelled"
                : "";
          const active = selectedOrderId === order.id ? " orders-row--active order-card--active" : "";
          const address = [ship.address, ship.pincode].filter(Boolean).join(", ");
          return `<tr class="orders-row${statusClass}${active}" data-order-id="${escapeAttr(order.id)}" tabindex="0">
            <td>
              <code class="order-card__id">${escapeHtml(formatOrderDisplayId(order.id))}</code>
              <span class="orders-row__sub">${escapeHtml(formatPaymentMethod(order.payment_method))}</span>
            </td>
            <td>
              <time datetime="${escapeAttr(order.created_at)}">${escapeHtml(formatOrderDateTime(order.created_at))}</time>
            </td>
            <td>
              <strong>${escapeHtml(getOrderCustomerName(order))}</strong>
              <span class="orders-row__sub">${escapeHtml(ship.phone || order.user?.mobile_number || "")}</span>
              ${address ? `<span class="orders-row__sub">${escapeHtml(address)}</span>` : ""}
            </td>
            <td class="orders-row__varieties">${formatVarietiesCell(lines)}</td>
            <td class="orders-row__num">${formatQtyCell(lines)}</td>
            <td class="orders-row__num">${formatRateCell(lines)}</td>
            <td class="orders-row__total"><strong>${escapeHtml(order.amountFormatted || formatRupees(Math.round((Number(order.amountPaise) || 0) / 100)))}</strong></td>
            <td><span class="order-card__status-pill">${escapeHtml(formatOrderStatus(order.status))}</span></td>
          </tr>`;
        })
        .join("");

      return `<section class="orders-group">
        <header class="orders-group__head">
          <h3>${escapeHtml(location)}</h3>
          <p>${orders.length} order${orders.length !== 1 ? "s" : ""} · ${boxes} box${boxes !== 1 ? "es" : ""} · ${formatRupees(Math.round(value / 100))}</p>
        </header>
        <div class="table-wrap orders-table-wrap">
          <table class="orders-table">
            <thead>
              <tr>
                <th>Order</th>
                <th>Date &amp; time</th>
                <th>Customer / location</th>
                <th>Variety / pack</th>
                <th>Qty</th>
                <th>Rate</th>
                <th>Total</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
      </section>`;
    })
    .join("");

  bindOrderRowEvents(listEl);
}

async function loadOrders() {
  const listEl = document.getElementById("orders-list");
  if (!listEl) return;

  const token = getToken();
  if (!token) {
    listEl.innerHTML = `<p class="orders-list__empty">Please sign in to view orders.</p>`;
    return;
  }

  const wasOpen = selectedOrderId;
  listEl.innerHTML = `<p class="orders-list__loading">Loading orders…</p>`;
  bindOrderFilters();

  try {
    const data = await adminRequest("/orders?limit=200", authOpts());
    cachedOrderStatuses = data.statuses || [];
    const orders = Array.isArray(data.orders) ? data.orders : [];

    if (!orders.length) {
      cachedOrders = [];
      renderOrdersOverview([]);
      populateOrderFilters([]);
      listEl.innerHTML = `<p class="orders-list__empty">No orders yet. Orders appear here after customers checkout.</p>`;
      closeOrderDetail();
      return;
    }

    cachedOrders = orders;
    populateOrderFilters(orders);
    renderOrdersBoard();

    if (wasOpen && cachedOrders.some((x) => x.id === wasOpen)) {
      openOrderDetail(wasOpen);
    } else if (wasOpen) {
      closeOrderDetail();
    }
  } catch (err) {
    if (err?.code === "AUTH_STALE") return;
    const msg = String(err.message || "Could not load orders");
    if (err?.status === 401 || err?.code === "SESSION_INVALID" || /session expired|please sign in|invalid session/i.test(msg)) {
      handleUnauthorized(msg);
      return;
    }
    listEl.innerHTML = `<p class="orders-list__empty">Could not load orders: ${escapeHtml(msg)}</p>`;
    showToast(msg, "error");
  }
}

function syncOrderCardUi(orderId) {
  const order = cachedOrders.find((x) => x.id === orderId);
  if (!order) return;
  document.querySelectorAll(`[data-order-id="${cssEscape(orderId)}"]`).forEach((el) => {
    const pill = el.querySelector(".order-card__status-pill");
    if (pill) pill.textContent = formatOrderStatus(order.status);
    el.classList.toggle("order-card--delivered", order.status === "delivered");
    el.classList.toggle("order-card--cancelled", order.status === "cancelled");
  });
  renderOrdersOverview(cachedOrders);
}

function buildOrderDetailBodyHtml(order) {
  const summary = summarizeOrderItems(order.items);
  return `
    <div class="order-detail-meta">
      <div><span class="order-detail-meta__label">Placed</span><strong>${new Date(order.created_at).toLocaleString("en-IN")}</strong></div>
      <div><span class="order-detail-meta__label">Total</span><strong>${escapeHtml(order.amountFormatted || "")}</strong></div>
      <div><span class="order-detail-meta__label">Payment</span><strong>${escapeHtml(formatPaymentMethod(order.payment_method))}</strong></div>
      <div><span class="order-detail-meta__label">Status</span><strong id="order-detail-status-pill" class="order-detail-status-pill">${escapeHtml(formatOrderStatus(order.status))}</strong></div>
    </div>
    <p class="order-detail-id-full"><span>Full order ID</span> <code>${escapeHtml(order.id)}</code></p>
    ${buildOrderCustomerHtml(order)}
    ${buildOrderItemsTableHtml(order.items)}
    <p class="order-detail-summary-line">${summary.totalBoxes} box${summary.totalBoxes !== 1 ? "es" : ""}${summary.totalKg > 0 ? ` · ${summary.totalKg} kg mango` : ""}</p>`;
}

function openOrderDetail(orderId) {
  const order = cachedOrders.find((x) => x.id === orderId);
  if (!order) return;

  selectedOrderId = orderId;
  const backdrop = document.getElementById("order-detail-backdrop");
  const titleEl = document.getElementById("order-detail-title");
  const bodyEl = document.getElementById("order-detail-body");
  const statusSelect = document.getElementById("order-detail-status");

  document.querySelectorAll(".order-card--active, .orders-row--active").forEach((el) =>
    el.classList.remove("order-card--active", "orders-row--active")
  );
  const row = document.querySelector(`[data-order-id="${cssEscape(orderId)}"]`);
  if (row) row.classList.add("order-card--active", "orders-row--active");

  if (titleEl) titleEl.textContent = formatOrderDisplayId(order.id);
  if (bodyEl) bodyEl.innerHTML = buildOrderDetailBodyHtml(order);
  if (statusSelect) {
    statusSelect.innerHTML = buildStatusOptions(order.status, cachedOrderStatuses);
    statusSelect.value = order.status;
  }

  if (backdrop) {
    backdrop.hidden = false;
    backdrop.removeAttribute("hidden");
    requestAnimationFrame(() => backdrop.classList.add("is-open"));
  }
  document.body.classList.add("order-detail-open");
}

function closeOrderDetail() {
  selectedOrderId = null;
  const backdrop = document.getElementById("order-detail-backdrop");
  document.querySelectorAll(".order-card--active, .orders-row--active").forEach((el) =>
    el.classList.remove("order-card--active", "orders-row--active")
  );
  document.body.classList.remove("order-detail-open");
  if (!backdrop) return;
  backdrop.classList.remove("is-open");
  window.setTimeout(() => {
    if (!backdrop.classList.contains("is-open")) {
      backdrop.hidden = true;
      backdrop.setAttribute("hidden", "");
    }
  }, 220);
}

function setupOrderDetailPanel() {
  const backdrop = document.getElementById("order-detail-backdrop");
  const closeBtn = document.getElementById("order-detail-close");
  const saveBtn = document.getElementById("order-detail-save");
  const printBtn = document.getElementById("order-detail-print");
  const statusSelect = document.getElementById("order-detail-status");

  closeBtn?.addEventListener("click", closeOrderDetail);
  backdrop?.addEventListener("click", (e) => {
    if (e.target === backdrop) closeOrderDetail();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && selectedOrderId) closeOrderDetail();
  });

  saveBtn?.addEventListener("click", async () => {
    if (!selectedOrderId || !statusSelect) return;
    saveBtn.dataset.label = saveBtn.textContent;
    await updateOrderStatus(selectedOrderId, statusSelect.value, {
      selectEl: statusSelect,
      btnEl: saveBtn,
    });
  });

  printBtn?.addEventListener("click", () => {
    const order = cachedOrders.find((x) => x.id === selectedOrderId);
    if (order) printOrderInvoice(order);
  });
}

async function loadAdminUsers() {
  const tbody = document.getElementById("admins-tbody");
  if (!tbody) return;

  tbody.innerHTML = `<tr><td colspan="5">Loading…</td></tr>`;
  try {
    const data = await adminRequest("/admins", authOpts());
    const admins = data.admins || [];
    const currentId = (state.admin || getAdmin())?.id;

    if (!admins.length) {
      tbody.innerHTML = `<tr><td colspan="5">No admin users yet. Add one above.</td></tr>`;
      return;
    }

    tbody.innerHTML = admins
      .map((a) => {
        const isSelf = a.id === currentId;
        return `<tr>
          <td><strong>${escapeHtml(a.name || "—")}</strong>${isSelf ? ' <span class="badge badge--on">You</span>' : ""}</td>
          <td>${escapeHtml(a.username)}</td>
          <td>${escapeHtml(a.email || "—")}</td>
          <td>${a.created_at ? new Date(a.created_at).toLocaleDateString("en-IN") : "—"}</td>
          <td class="table-actions">
            ${isSelf ? '<span class="muted">—</span>' : `<button type="button" class="btn btn--ghost btn--sm btn--danger btn-del-admin" data-id="${escapeAttr(a.id)}">Remove</button>`}
          </td>
        </tr>`;
      })
      .join("");

    tbody.querySelectorAll(".btn-del-admin").forEach((btn) => {
      btn.addEventListener("click", async () => {
        if (!confirm("Remove this admin user? They will no longer be able to sign in.")) return;
        try {
          await adminRequest(`/admins/${encodeURIComponent(btn.dataset.id)}`, {
            method: "DELETE",
            ...authOpts(),
          });
          showToast("Admin user removed", "success");
          await loadAdminUsers();
        } catch (err) {
          showToast(err.message, "error");
        }
      });
    });
  } catch (err) {
    tbody.innerHTML = `<tr><td colspan="5">${escapeHtml(err.message)}</td></tr>`;
  }
}

function editAdminUser() {
  openModal(
    "Add admin user",
    `
    ${field("Display name", `<input type="text" name="name" required placeholder="e.g. Yagna" />`)}
    ${field(
      "Username",
      `<input type="text" name="username" required placeholder="e.g. akula_yagna" autocomplete="off" autocapitalize="none" />`
    )}
    ${field(
      "Password",
      `<input type="password" name="password" required minlength="6" placeholder="Min 6 characters" autocomplete="new-password" />`
    )}
    ${field(
      "Email (optional)",
      `<input type="email" name="email" placeholder="you@example.com" autocomplete="email" />`
    )}
    `,
    async (fd) => {
      await adminRequest("/admins", {
        method: "POST",
        body: JSON.stringify({
          name: fd.get("name"),
          username: fd.get("username"),
          password: fd.get("password"),
          email: fd.get("email") || null,
        }),
        ...authOpts(),
      });
      showToast("Admin user added", "success");
      await loadAdminUsers();
    }
  );
}

/**
 * Load admin data. Login only needs dashboard; other panels load in background.
 * @param {{ requireDashboard?: boolean, waitForAll?: boolean, freshLogin?: boolean }} opts
 */
async function hydrateAdminData(opts = {}) {
  const sessionToken = sanitizeToken(opts.token || getToken());
  if (!sessionToken) {
    if (opts.requireDashboard) {
      throw new Error("Please sign in to continue");
    }
    return { dashboard: false };
  }

  let lastHydrateError = null;

  const safeLoad = async (label, loader) => {
    if (!getToken() && !sessionToken) return false;
    try {
      await loader();
      return true;
    } catch (err) {
      if (err.code === "AUTH_STALE") return false;
      lastHydrateError = err;
      console.warn(`[admin] ${label}:`, err.message || err);
      return false;
    }
  };

  if (!opts.freshLogin) {
    await refreshAdminTokenIfNeeded({ token: sessionToken });
  }

  setDashboardLoading(true);
  const dashboard = await safeLoad("dashboard", () => loadDashboard(sessionToken));

  if (opts.requireDashboard && !dashboard) {
    const detail = lastHydrateError?.message || "";
    if (/Cannot reach the API/i.test(detail)) {
      throw new Error(detail);
    }
    if (/session expired|sign in/i.test(detail)) {
      throw new Error(detail);
    }
    if (detail) {
      throw new Error(`Could not load dashboard: ${detail}`);
    }
    throw new Error(
      "Could not load dashboard. Hard-refresh (Cmd+Shift+R), then sign in again."
    );
  }

  const rest = Promise.allSettled([
    safeLoad("products", loadProducts),
    safeLoad("coupons", loadCoupons),
    safeLoad("locations", loadLocations),
    safeLoad("banners", loadHeroSlides),
    safeLoad("corp-banners", loadCorpBanners),
    safeLoad("housing-banners", loadHousingBanners),
    safeLoad("apartments-banners", loadApartmentsBanners),
    safeLoad("audiences", loadGiftAudiences),
    safeLoad("packages", loadGiftPackages),
  ]);

  if (opts.waitForAll) {
    const results = await rest;
    const failed = results.filter((r) => r.value === false);
    if (failed.length && dashboard) {
      showToast("Some sections could not be refreshed. Try again from the menu.", "error");
    }
  }

  setDashboardLoading(false);
  return { dashboard };
}

function setupSidebarMobile() {
  const app = document.getElementById("app");
  const backdrop = document.getElementById("sidebar-backdrop");
  const toggle = document.getElementById("btn-sidebar-toggle");

  function closeSidebar() {
    app?.classList.remove("sidebar-open");
    backdrop?.classList.remove("is-visible");
    backdrop?.setAttribute("hidden", "");
  }

  function openSidebar() {
    app?.classList.add("sidebar-open");
    backdrop?.removeAttribute("hidden");
    backdrop?.classList.add("is-visible");
  }

  toggle?.addEventListener("click", () => {
    if (app?.classList.contains("sidebar-open")) closeSidebar();
    else openSidebar();
  });

  backdrop?.addEventListener("click", closeSidebar);

  document.querySelectorAll(".nav-item").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (window.matchMedia("(max-width: 768px)").matches) closeSidebar();
    });
  });
}

function bindAdminEvents() {
  if (adminEventsBound) return;
  adminEventsBound = true;

  const loginForm = document.getElementById("login-form");
  if (loginForm) {
    loginForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (loginInFlight) return;
      setLoginError("");
      setLoginLoading(true);
      loginInFlight = true;

      try {
        const fd = new FormData(loginForm);
        const username = normalizeLoginUsername(fd.get("username"));
        const password = normalizeLoginPassword(fd.get("password"));
        if (!username || !password) {
          throw new Error("Enter username and password.");
        }

        abortBootstrap();
        clearSession({ broadcast: false });

        const apiOk = await checkAdminApiReachable();
        if (!apiOk) {
          throw new Error(apiReachabilityHint());
        }

        const data = await loginRequest(username, password);
        const token = sanitizeToken(data.token);
        if (!isValidTokenFormat(token)) {
          throw new Error("Login response missing token. Check backend logs.");
        }

        const me = await verifyAdminSession(token);
        establishSession(token, me.admin || data.admin);

        showApp(true);
        switchPanel("dashboard", { reload: false });
        showToast(`Welcome, ${(me.admin || data.admin).name || (me.admin || data.admin).username}!`, "success");

        suppressAuthLogout = true;
        try {
          const { dashboard } = await hydrateAdminData({ freshLogin: true, token });
          if (!dashboard) {
            await loadDashboard(token).catch(() => {});
            showToast("Some stats could not load — tap Home to refresh.", "error");
          }
        } finally {
          suppressAuthLogout = false;
        }
      } catch (err) {
        if (!loginInFlight) return;
        const stayOnDashboard =
          document.getElementById("app")?.classList.contains("is-active") &&
          getToken() &&
          !/invalid session|please sign in|username|password|login failed/i.test(String(err.message || ""));
        if (!stayOnDashboard) {
          clearSession();
          showApp(false);
        }
        const isPostLogin =
          stayOnDashboard ||
          /session expired|could not load|verify your session/i.test(String(err.message || ""));
        setLoginError(err.message, isPostLogin ? "post-login" : "login");
        if (stayOnDashboard) {
          showToast(err.message || "Something went wrong loading data.", "error");
        }
      } finally {
        loginInFlight = false;
        setLoginLoading(false);
      }
    });
  }

  document.getElementById("btn-logout")?.addEventListener("click", () => {
    clearSession();
    showApp(false);
    const pw = document.getElementById("login-password");
    if (pw) pw.value = "";
  });

  document.getElementById("btn-add-admin-user")?.addEventListener("click", () => editAdminUser());

  document.querySelectorAll(".nav-item").forEach((btn) => {
    btn.addEventListener("click", () => switchPanel(btn.dataset.panel));
  });

  document.querySelectorAll(".quick-card").forEach((card) => {
    card.addEventListener("click", () => switchPanel(card.dataset.goto));
  });

  document.getElementById("btn-add-product")?.addEventListener("click", () => editProduct(""));
  document.getElementById("btn-add-coupon")?.addEventListener("click", () => editCoupon(null));
  document.getElementById("btn-add-location")?.addEventListener("click", () => editLocation(null));
  document.getElementById("btn-add-banner")?.addEventListener("click", () => editHeroSlide(null, "home"));
  document.getElementById("btn-add-corp-banner")?.addEventListener("click", () => editHeroSlide(null, "corporate"));
  document.getElementById("btn-add-housing-banner")?.addEventListener("click", () => editHeroSlide(null, "housing"));
  document.getElementById("btn-add-apartments-banner")?.addEventListener("click", () => editHeroSlide(null, "apartments"));
  document.getElementById("btn-add-audience")?.addEventListener("click", () => editGiftAudience(null));
  document.getElementById("btn-add-package")?.addEventListener("click", () => editGiftPackage(null));
  document.getElementById("btn-refresh-orders")?.addEventListener("click", () => loadOrders());
  document.getElementById("btn-refresh-quotes")?.addEventListener("click", () => loadQuotes());

  document.querySelectorAll("[data-page-copy]").forEach((form) => {
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const id = form.dataset.pageCopy;
      const fd = new FormData(form);
      try {
        await adminRequest(`/page-heroes/${encodeURIComponent(id)}`, {
          method: "PUT",
          body: JSON.stringify({
            pill: fd.get("pill"),
            title: fd.get("title"),
            description: fd.get("description"),
            ctaLabel: fd.get("ctaLabel"),
            ctaLink: fd.get("ctaLink"),
            cta2Label: fd.get("cta2Label") || "",
            cta2Link: fd.get("cta2Link") || "",
            shopTitle: fd.get("shopTitle"),
            shopSubtitle: fd.get("shopSubtitle"),
          }),
          ...authOpts(),
        });
        showToast("Page copy saved", "success");
      } catch (err) {
        showToast(err.message || "Could not save copy", "error");
      }
    });
  });

  const settingsForm = document.getElementById("settings-form");
  if (settingsForm) {
    settingsForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      try {
        await adminRequest("/settings", {
          method: "PUT",
          body: JSON.stringify({
            freeShippingMin: Number(fd.get("freeShippingMin")),
            shippingFee: Number(fd.get("shippingFee")),
            topBanner: fd.get("topBanner"),
          }),
          ...authOpts(),
        });
        showToast("Settings saved", "success");
      } catch (err) {
        showToast(err.message, "error");
      }
    });
  }

  document.getElementById("modal-backdrop")?.addEventListener("click", (e) => {
    if (e.target.id === "modal-backdrop") closeModal();
  });

  document.getElementById("dashboard-stats")?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-goto]");
    if (btn?.dataset.goto) switchPanel(btn.dataset.goto);
  });

  setupOrderDetailPanel();
}

async function bootstrapAdmin() {
  purgeBadStoredTokens();
  migrateLegacyToken();
  bindAdminEvents();

  document.getElementById("login-password-toggle")?.addEventListener("click", () => {
    const input = document.getElementById("login-password");
    const btn = document.getElementById("login-password-toggle");
    if (!input || !btn) return;
    const show = input.type === "password";
    input.type = show ? "text" : "password";
    btn.textContent = show ? "Hide" : "Show";
  });

  setupSidebarMobile();

  const ctrl = { aborted: false };
  bootstrapController = ctrl;

  const startEpoch = authEpoch;
  const token = getToken();
  if (!token || !isValidTokenFormat(token)) {
    wipeStoredAuth();
    showApp(false);
    updateLoginApiStatus();
    return;
  }

  try {
    const me = await verifyAdminSession(token);
    if (ctrl.aborted || loginInFlight || authEpoch !== startEpoch) return;

    if (!applySession(token, me.admin || getAdmin())) {
      showApp(false);
      return;
    }
    if (isTokenNearExpiry(getToken())) {
      await refreshAdminTokenIfNeeded();
    }
    if (ctrl.aborted || loginInFlight || authEpoch !== startEpoch) return;
    showApp(true);
    await hydrateAdminData({ waitForAll: true });
    if (ctrl.aborted || loginInFlight || authEpoch !== startEpoch) return;
  } catch (err) {
    if (ctrl.aborted || loginInFlight || authEpoch !== startEpoch) return;
    const sessionInvalid =
      err?.code === "SESSION_INVALID" || err?.status === 401;
    if (sessionInvalid) {
      clearSession();
      showApp(false);
      setLoginError(
        "Your saved session expired. Please sign in again.",
        "post-login"
      );
      return;
    }
    showApp(false);
    setLoginError(
      err.message ||
        `Cannot reach the API at ${API_BASE}. Start the backend, then refresh.`,
      "post-login"
    );
  } finally {
    if (bootstrapController === ctrl) bootstrapController = null;
  }

  window.addEventListener("storage", (e) => {
    if (e.storageArea !== localStorage || e.key !== LOGOUT_BROADCAST_KEY || !e.newValue) return;
    if (!getToken() && !state.admin) return;
    handleUnauthorized("Signed out in another tab. Please sign in again.", { silent: false });
  });

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible" || !getToken()) return;
    const token = getToken();
    if (!isTokenNearExpiry(token)) return;
    refreshAdminTokenIfNeeded({ token }).catch(() => {});
  });
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", bootstrapAdmin);
} else {
  bootstrapAdmin();
}
