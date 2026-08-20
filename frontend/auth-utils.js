const SESSION_KEY = "mangoharvest_session";
const REDIRECT_KEY = "auth_redirect";

function normalizePhone(phone) {
  return String(phone || "").replace(/\D/g, "").slice(-10);
}

function normalizeApiUser(user) {
  if (!user || typeof user !== "object") return null;
  const id = user.id ?? user.user_id ?? user.userId;
  if (id == null || String(id).trim() === "") return null;
  return {
    id: String(id),
    name: user.name || "Customer",
    email: user.email || "",
    phone: user.mobile_number || user.phone || "",
    mobile_number: user.mobile_number || user.phone || "",
  };
}

function readSession() {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (raw) return JSON.parse(raw);
  } catch {
    /* ignore */
  }
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    if (raw) return JSON.parse(raw);
  } catch {
    /* ignore */
  }
  return window.__mangoSession || null;
}

function persistSession(session) {
  const json = JSON.stringify(session);
  let ok = false;

  try {
    localStorage.setItem(SESSION_KEY, json);
    ok = localStorage.getItem(SESSION_KEY) === json;
  } catch (err) {
    console.warn("localStorage unavailable:", err.message);
  }

  try {
    sessionStorage.setItem(SESSION_KEY, json);
    if (!ok) ok = sessionStorage.getItem(SESSION_KEY) === json;
  } catch (err) {
    console.warn("sessionStorage unavailable:", err.message);
  }

  window.__mangoSession = session;
  return ok || !!window.__mangoSession;
}

function isLoggedIn() {
  const session = readSession();
  return !!(session && session.id && String(session.id).trim());
}

function getCurrentUser() {
  return readSession();
}

function saveSession(user) {
  const normalized = normalizeApiUser(user);
  if (!normalized) {
    console.error("Cannot save session: missing user id", user);
    return null;
  }

  if (!persistSession(normalized)) {
    console.error("Could not persist session to storage");
    return null;
  }

  updateAuthHeader();
  return normalized;
}

async function registerUser({ name, email, phone, password }) {
  if (password.length < 6) {
    return { success: false, message: "Password must be at least 6 characters." };
  }

  const mobile = normalizePhone(phone);
  if (mobile.length !== 10) {
    return { success: false, message: "Please enter a valid 10-digit mobile number." };
  }

  try {
    const data = await apiSignup({
      name: name.trim(),
      email: email.trim().toLowerCase(),
      phone: mobile,
      password,
    });

    const session = saveSession(data.user);
    if (!session) {
      return {
        success: false,
        message: `Account created but session could not be saved. Open the shop at ${window.location.origin} (run: cd frontend && npm start).`,
      };
    }
    await syncAccountOrders(session);
    return { success: true, user: session };
  } catch (err) {
    return { success: false, message: err.message || "Signup failed. Is the backend running?" };
  }
}

async function loginUser(email, password, phone) {
  try {
    const data = await apiLogin({
      email: email ? email.trim().toLowerCase() : undefined,
      phone: phone ? normalizePhone(phone) : undefined,
      password,
    });

    const apiUser = data?.user ?? data;
    const session = saveSession(apiUser);

    if (!session) {
      const hint = window.location.origin.includes("localhost")
        ? "http://localhost:3000"
        : window.location.origin;
      return {
        success: false,
        message: `Login OK but session not saved. Open the shop at ${hint} (terminal: cd frontend && npm start). Do not use Cursor preview for checkout.`,
      };
    }

    await syncAccountOrders(session);
    return { success: true, user: session };
  } catch (err) {
    return { success: false, message: err.message || "Login failed. Is the backend running?" };
  }
}

async function syncAccountOrders(user) {
  if (!user?.id || typeof apiLinkMyOrders !== "function") return;
  try {
    await apiLinkMyOrders(user.id, user.phone || user.mobile_number, user.email);
  } catch (err) {
    console.warn("Could not link past orders:", err.message);
  }
}

function isStaleSessionError(err) {
  const status = err?.status;
  const msg = String(err?.message || "");
  return (
    status === 401 ||
    status === 404 ||
    /log in again|session could not be matched|account not found|please sign in/i.test(msg)
  );
}

async function refreshSessionFromServer() {
  const session = readSession();
  if (!session?.id) return null;

  if (typeof isLocalUserId === "function" && isLocalUserId(session.id)) {
    return session;
  }

  if (typeof apiGetMe !== "function") return session;

  try {
    const data = await apiGetMe(session.id);
    if (data?.user) {
      return saveSession(data.user);
    }
  } catch (err) {
    if (isStaleSessionError(err)) {
      return session;
    }
  }
  return session;
}

function logoutUser() {
  try {
    localStorage.removeItem(SESSION_KEY);
  } catch {
    /* ignore */
  }
  try {
    sessionStorage.removeItem(SESSION_KEY);
  } catch {
    /* ignore */
  }
  window.__mangoSession = null;
  updateAuthHeader();
}

function setAuthRedirect(url) {
  try {
    sessionStorage.setItem(REDIRECT_KEY, url);
  } catch {
    window.__mangoAuthRedirect = url;
  }
}

function normalizeAuthRedirect(path) {
  const raw = String(path || "").trim();
  if (!raw || raw === "index.html") return "/";
  if (raw === "checkout.html") return "/checkout";
  if (raw === "my-orders.html") return "/my-orders";
  if (raw.startsWith("/")) return raw;
  return `/${raw.replace(/\.html$/, "")}`;
}

function getAuthRedirect() {
  const fallback = typeof STORE_ROUTES !== "undefined" ? STORE_ROUTES.home : "/";
  try {
    return normalizeAuthRedirect(
      sessionStorage.getItem(REDIRECT_KEY) || window.__mangoAuthRedirect || fallback
    );
  } catch {
    return normalizeAuthRedirect(window.__mangoAuthRedirect || fallback);
  }
}

function clearAuthRedirect() {
  try {
    sessionStorage.removeItem(REDIRECT_KEY);
  } catch {
    /* ignore */
  }
  window.__mangoAuthRedirect = null;
}

function redirectAfterAuth() {
  const url = getAuthRedirect();
  clearAuthRedirect();
  window.location.replace(url);
}

function goToLoginForCheckout() {
  const checkout = typeof STORE_ROUTES !== "undefined" ? STORE_ROUTES.checkout : "/checkout";
  setAuthRedirect(checkout);
  window.location.href =
    typeof authPageUrl === "function"
      ? authPageUrl("login", checkout)
      : `/login?redirect=${encodeURIComponent(checkout)}`;
}

function requireLogin(redirectUrl) {
  if (isLoggedIn()) return true;
  const path = redirectUrl || window.location.pathname || "/";
  setAuthRedirect(path);
  return false;
}

function getAuthPageContext() {
  const path = (window.location.pathname.split("/").pop() || "").toLowerCase();
  if (path === "login" || path === "login.html") return "login";
  if (path === "signup" || path === "signup.html") return "signup";
  return null;
}

function escapeAuthHtml(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function closeAccountMenu() {
  const panel = document.getElementById("account-menu-panel");
  const btn = document.getElementById("account-menu-btn");
  if (panel) panel.hidden = true;
  if (btn) btn.setAttribute("aria-expanded", "false");
}

function wireAccountMenu() {
  const menu = document.getElementById("account-menu");
  const btn = document.getElementById("account-menu-btn");
  const panel = document.getElementById("account-menu-panel");
  if (!menu || !btn || !panel) return;

  btn.addEventListener("click", (e) => {
    e.stopPropagation();
    const willOpen = panel.hidden;
    panel.hidden = !willOpen;
    btn.setAttribute("aria-expanded", willOpen ? "true" : "false");
  });

  if (!document.body.dataset.accountMenuDoc) {
    document.body.dataset.accountMenuDoc = "1";
    document.addEventListener("click", (e) => {
      const m = document.getElementById("account-menu");
      if (m && !m.contains(e.target)) closeAccountMenu();
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") closeAccountMenu();
    });
  }

  document.getElementById("btn-logout")?.addEventListener("click", () => {
    logoutUser();
    showToast("You have been logged out", "info");
    setTimeout(() => {
      window.location.href = typeof STORE_ROUTES !== "undefined" ? STORE_ROUTES.home : "/";
    }, 600);
  });
}

function updateAuthHeader() {
  const slot = document.getElementById("auth-slot");
  if (!slot) return;

  const authPage = getAuthPageContext();
  const routes = typeof STORE_ROUTES !== "undefined" ? STORE_ROUTES : {};

  if (isLoggedIn()) {
    const user = getCurrentUser() || {};
    const fullName = user.name || "Customer";
    const firstName = String(fullName).split(" ")[0];
    const initial = (firstName.charAt(0) || "V").toUpperCase();
    slot.innerHTML = `
      <div class="account-menu" id="account-menu">
        <button type="button" class="account-menu__btn" id="account-menu-btn" aria-expanded="false" aria-haspopup="true">
          <span class="account-menu__avatar">${escapeAuthHtml(initial)}</span>
          <span class="account-menu__hello">Hi, ${escapeAuthHtml(firstName)}</span>
          <span class="account-menu__caret" aria-hidden="true">▾</span>
        </button>
        <div class="account-menu__panel" id="account-menu-panel" hidden>
          <div class="account-menu__banner">
            <strong>${escapeAuthHtml(fullName)}</strong>
            <small>${escapeAuthHtml(user.email || user.phone || "Village Mangoes account")}</small>
          </div>
          <a href="${routes.products || "/#products"}">Shop mangoes</a>
          <a href="${routes.myOrders || "/my-orders"}">My Orders</a>
          <a href="${routes.orderStatus || "/order-status"}">Track order</a>
          <a href="${routes.cart || "/cart"}">Cart</a>
          <a href="${routes.checkout || "/checkout"}">Checkout</a>
          <a href="${routes.corporateGifting || "/corporate-gifting"}">Corporate gifting</a>
          <button type="button" id="btn-logout">Logout</button>
        </div>
      </div>
    `;
    wireAccountMenu();
    return;
  }

  if (authPage === "login") {
    slot.innerHTML = `<a href="${routes.signup || "/signup"}" class="btn btn--yellow btn--sm">Create Account</a>`;
    return;
  }

  if (authPage === "signup") {
    slot.innerHTML = `<a href="${routes.login || "/login"}" class="btn btn--outline btn--sm">Login</a>`;
    return;
  }

  slot.innerHTML = `
    <a href="${routes.login || "/login"}" class="btn btn--outline btn--sm">Login</a>
    <a href="${routes.signup || "/signup"}" class="btn btn--yellow btn--sm">Sign Up</a>
  `;
}

function prefillCheckoutFromUser() {
  const user = getCurrentUser();
  const form = document.getElementById("checkout-form");
  if (!user || !form) return;

  if (form.elements.fullName && !form.elements.fullName.value) {
    form.elements.fullName.value = user.name;
  }
  if (form.elements.email && !form.elements.email.value) {
    form.elements.email.value = user.email;
  }
  if (form.elements.phone && !form.elements.phone.value) {
    form.elements.phone.value = user.phone || user.mobile_number || "";
  }
}
