const API_BASE =
  window.MANGO_API_BASE || `${window.location.origin}/vptmago/v1`;

function getHttpClient() {
  if (window.mangoHttp) return window.mangoHttp;
  return null;
}

function axiosErrorMessage(err, fallback) {
  const data = err.response?.data;
  return data?.message || data?.detail || err.message || fallback;
}

async function apiRequest(path, options = {}) {
  const { method = "GET", body, headers = {}, ...rest } = options;
  const client = getHttpClient();
  const url = `${API_BASE}${path}`;

  if (client) {
    const config = {
      url: path,
      method,
      headers: { ...headers },
      ...rest,
    };

    if (body != null && method !== "GET" && method !== "HEAD") {
      config.data =
        typeof body === "string"
          ? body
          : body instanceof FormData
            ? body
            : JSON.stringify(body);
      if (typeof body === "string" && !config.headers["Content-Type"]) {
        config.headers["Content-Type"] = "application/json";
      }
      if (body instanceof FormData) delete config.headers["Content-Type"];
    }

    try {
      const res = await client.request(config);
      return res.data ?? {};
    } catch (err) {
      const msg = axiosErrorMessage(err, `Request failed (${err.response?.status || "network"})`);
      const error = new Error(msg);
      error.status = err.response?.status;
      error.data = err.response?.data;
      throw error;
    }
  }

  const fetchOpts = {
    method,
    headers: { "Content-Type": "application/json", ...headers },
    cache: "no-store",
    ...rest,
  };
  if (body != null && method !== "GET" && method !== "HEAD") {
    fetchOpts.body = typeof body === "string" || body instanceof FormData ? body : JSON.stringify(body);
  }

  const res = await fetch(url, fetchOpts);
  let data = {};
  try {
    data = await res.json();
  } catch {
    data = {};
  }
  if (!res.ok) {
    const error = new Error(data.message || data.detail || `Request failed (${res.status})`);
    error.status = res.status;
    error.data = data;
    throw error;
  }
  return data;
}

async function apiSignup({ name, email, phone, password }) {
  return apiRequest("/auth/signup", {
    method: "POST",
    body: JSON.stringify({ name, email, phone, password }),
  });
}

async function apiLogin({ email, phone, password }) {
  return apiRequest("/auth/login", {
    method: "POST",
    body: JSON.stringify({ email, phone, password }),
  });
}

async function apiCreateOrder(payload) {
  return apiRequest("/payments/create-order", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

async function apiVerifyPayment(payload) {
  return apiRequest("/payments/verify", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

async function apiValidateCoupon(code, subtotal = 0) {
  return apiRequest("/catalog/validate-coupon", {
    method: "POST",
    body: JSON.stringify({ code, subtotal }),
  });
}

async function apiGetCatalogProducts(category) {
  const q = category ? `?category=${encodeURIComponent(category)}` : "";
  return apiRequest(`/catalog/products${q}`);
}

async function apiGetCatalogProduct(id) {
  return apiRequest(`/catalog/products/${encodeURIComponent(id)}`);
}

async function apiGetCatalogLocations() {
  return apiRequest("/catalog/locations");
}

async function apiGetCatalogSettings() {
  return apiRequest("/catalog/settings");
}

async function apiGetHeroSlides(page) {
  if (page === "corporate") return apiRequest("/catalog/corporate-slides");
  if (page === "housing") return apiRequest("/catalog/housing-slides");
  if (page === "apartments") return apiRequest("/catalog/apartments-slides");
  return apiRequest("/catalog/hero-slides");
}

async function apiGetPageHero(id) {
  return apiRequest(`/catalog/page-heroes/${encodeURIComponent(id)}`);
}

async function apiGetGiftPackages() {
  return apiRequest("/catalog/gift-packages");
}

async function apiSubmitQuote(payload) {
  return apiRequest("/catalog/quotes", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

async function apiGetOrder(orderId) {
  return apiRequest(`/payments/order/${encodeURIComponent(orderId)}`);
}

async function apiGetMe(userId) {
  return apiRequest(`/auth/me?userId=${encodeURIComponent(userId)}`);
}

async function apiLinkMyOrders(userId, phone, email) {
  return apiRequest("/auth/link-orders", {
    method: "POST",
    body: JSON.stringify({
      userId,
      phone: phone || "",
      email: email || "",
    }),
  });
}

async function apiGetUserOrders(userId, phone, email) {
  const q = new URLSearchParams();
  if (userId) q.set("userId", userId);
  if (phone) q.set("phone", phone);
  if (email) q.set("email", email);
  const qs = q.toString();
  const paths = [`/auth/my-orders?${qs}`, `/my-orders?${qs}`];

  let lastErr;
  for (const path of paths) {
    try {
      return await apiRequest(path);
    } catch (err) {
      lastErr = err;
      if (err.status !== 404) throw err;
    }
  }
  throw lastErr || new Error("Could not load orders. Restart backend: cd backend && npm start");
}
