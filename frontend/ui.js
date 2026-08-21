/* Shared UI — toast, nav, scroll, accessibility */
function showToast(message, type = "success", duration = 3500) {
  let container = document.getElementById("toast-container");
  if (!container) {
    container = document.createElement("div");
    container.id = "toast-container";
    container.className = "toast-container";
    container.setAttribute("aria-live", "polite");
    document.body.appendChild(container);
  }

  const toast = document.createElement("div");
  toast.className = `toast toast--${type}`;
  toast.innerHTML = `
    <span class="toast__icon">${type === "success" ? "✓" : type === "error" ? "!" : "ℹ"}</span>
    <span class="toast__msg">${message}</span>
  `;
  container.appendChild(toast);

  requestAnimationFrame(() => toast.classList.add("is-visible"));

  setTimeout(() => {
    toast.classList.remove("is-visible");
    setTimeout(() => toast.remove(), 300);
  }, duration);
}

function initMobileNav() {
  const header = document.querySelector(".header");
  const toggle = document.querySelector(".nav-toggle");
  if (!header || !toggle) return;

  toggle.addEventListener("click", () => {
    const open = header.classList.toggle("is-open");
    toggle.setAttribute("aria-expanded", open);
    document.body.classList.toggle("nav-open", open);
  });

  document.querySelectorAll(".nav a").forEach((link) => {
    link.addEventListener("click", () => {
      header.classList.remove("is-open");
      toggle.setAttribute("aria-expanded", "false");
      document.body.classList.remove("nav-open");
    });
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && header.classList.contains("is-open")) {
      header.classList.remove("is-open");
      toggle.setAttribute("aria-expanded", "false");
      document.body.classList.remove("nav-open");
    }
  });
}

function initHeaderScroll() {
  const header = document.querySelector(".header");
  if (!header) return;

  const onScroll = () => {
    header.classList.toggle("header--scrolled", window.scrollY > 8);
  };
  onScroll();
  window.addEventListener("scroll", onScroll, { passive: true });
}

function initBackToTop() {
  const btn = document.getElementById("back-to-top");
  if (!btn) return;

  window.addEventListener(
    "scroll",
    () => {
      btn.classList.toggle("is-visible", window.scrollY > 400);
    },
    { passive: true }
  );

  btn.addEventListener("click", () => {
    window.scrollTo({ top: 0, behavior: "smooth" });
  });
}

function initActiveNav() {
  const sections = document.querySelectorAll("main section[id]");
  const links = document.querySelectorAll('.nav a[href^="#"]');
  if (!sections.length || !links.length) return;

  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          const id = entry.target.id;
          links.forEach((link) => {
            link.classList.toggle("is-active", link.getAttribute("href") === `#${id}`);
          });
        }
      });
    },
    { rootMargin: "-40% 0px -50% 0px", threshold: 0 }
  );

  sections.forEach((s) => observer.observe(s));
}

function initSmoothScroll() {
  document.querySelectorAll('a[href^="#"]').forEach((anchor) => {
    anchor.addEventListener("click", (e) => {
      const id = anchor.getAttribute("href");
      if (id === "#") return;
      const target = document.querySelector(id);
      if (!target) return;
      e.preventDefault();
      target.scrollIntoView({ behavior: "smooth", block: "start" });
      history.pushState(null, "", id);
    });
  });
}

function initWhatsAppLinks() {
  const phone = "918328418521";
  const text = encodeURIComponent("Hi Village Mangoes! I'd like to order fresh mangoes.");
  document.querySelectorAll("[data-whatsapp]").forEach((el) => {
    el.href = `https://wa.me/${phone}?text=${text}`;
    el.target = "_blank";
    el.rel = "noopener noreferrer";
  });
}

function setButtonLoading(btn, loading) {
  if (!btn) return;
  if (loading) {
    btn.dataset.originalText = btn.innerHTML;
    btn.disabled = true;
    btn.classList.add("btn--loading");
    btn.innerHTML = '<span class="btn-spinner"></span> Processing...';
  } else {
    btn.disabled = false;
    btn.classList.remove("btn--loading");
    if (btn.dataset.originalText) btn.innerHTML = btn.dataset.originalText;
  }
}

function initBookingSteps() {
  const el = document.querySelector(".booking-steps");
  if (!el) return;

  const current = el.dataset.bookingStep || "shop";
  const steps = [
    { id: "shop", label: "Shop", href: "/#products" },
    { id: "cart", label: "Cart", href: "/cart" },
    { id: "checkout", label: "Checkout", href: "/checkout" },
    { id: "done", label: "Confirmed", href: null },
  ];
  const order = steps.map((s) => s.id);
  const currentIdx = order.indexOf(current);

  el.innerHTML = steps
    .map((step, i) => {
      let state = "upcoming";
      if (i < currentIdx) state = "done";
      else if (i === currentIdx) state = "active";

      const inner = `<span class="booking-steps__num">${i + 1}</span><span class="booking-steps__label">${step.label}</span>`;
      if (step.href && i <= currentIdx && state !== "active") {
        return `<a href="${step.href}" class="booking-steps__item booking-steps__item--${state}">${inner}</a>`;
      }
      if (step.href && state === "active") {
        return `<span class="booking-steps__item booking-steps__item--active" aria-current="step">${inner}</span>`;
      }
      return `<span class="booking-steps__item booking-steps__item--${state}">${inner}</span>`;
    })
    .join("");
}

function normalizePhone(phone) {
  return String(phone || "").replace(/\D/g, "").replace(/^91/, "").slice(-10);
}

function isValidIndianPhone(phone) {
  const digits = normalizePhone(phone);
  return /^[6-9]\d{9}$/.test(digits);
}

function isValidPincode(pin) {
  return /^[1-9][0-9]{5}$/.test(String(pin || "").trim());
}

function generateOrderId() {
  const part = Date.now().toString(36).toUpperCase().slice(-6);
  return `VM-${part}`;
}

function getEstimatedDelivery() {
  const d = new Date();
  let added = 0;
  while (added < 3) {
    d.setDate(d.getDate() + 1);
    if (d.getDay() !== 0) added++;
  }
  return d.toLocaleDateString("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
  });
}

function scrollToFirstInvalid(form) {
  const invalid = form.querySelector(":invalid, .field--error input, .field--error textarea");
  if (invalid) {
    invalid.focus({ preventScroll: true });
    invalid.closest(".field, .checkout-card")?.scrollIntoView({ behavior: "smooth", block: "center" });
  }
}

function markFieldError(fieldEl, message) {
  if (!fieldEl) return;
  const wrap = fieldEl.closest(".field, .form-field");
  if (!wrap) return;
  wrap.classList.add("field--error");
  let hint = wrap.querySelector(".field__error");
  if (!hint) {
    hint = document.createElement("span");
    hint.className = "field__error";
    hint.setAttribute("role", "alert");
    wrap.appendChild(hint);
  }
  hint.textContent = message;
}

function clearFormErrors(form) {
  form.querySelectorAll(".field--error").forEach((f) => f.classList.remove("field--error"));
  form.querySelectorAll(".field__error").forEach((e) => e.remove());
}

function initReducedMotion() {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    document.documentElement.classList.add("reduce-motion");
  }
}

/** Short order number for customers — never show long mango_order_UUID */
function formatOrderDisplayId(orderId) {
  if (!orderId) return "—";
  const id = String(orderId).trim();
  if (/^VM-\d{6}-[A-F0-9]{6}$/i.test(id)) return id.toUpperCase();
  if (id.startsWith("mango_order_")) {
    const hex = id.replace("mango_order_", "").replace(/-/g, "").slice(0, 6).toUpperCase();
    return `VM-${hex}`;
  }
  if (id.length > 14) {
    return `VM-${id.replace(/[^a-zA-Z0-9]/g, "").slice(-6).toUpperCase()}`;
  }
  return id;
}

function escapeAdText(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function renderAdBanner(el, text) {
  if (!el) return;
  const raw = String(text || el.textContent || "").trim();
  if (!raw) return;

  const items = raw
    .split("|")
    .map((part) => part.trim())
    .filter(Boolean);
  const messages = items.length ? items : [raw];
  const group = messages
    .map((msg) => `<span class="top-banner__item">${escapeAdText(msg)}</span>`)
    .join('<span class="top-banner__sep" aria-hidden="true">●</span>');

  el.setAttribute("role", "marquee");
  el.setAttribute("aria-label", messages.join(". "));
  el.innerHTML = `
    <div class="top-banner__track">
      <div class="top-banner__group">${group}</div>
      <div class="top-banner__group" aria-hidden="true">${group}</div>
    </div>`;
}

function initAdBanners() {
  document.querySelectorAll(".top-banner").forEach((el) => {
    const text = window.MANGO_SETTINGS?.topBanner || el.textContent;
    renderAdBanner(el, text);
  });
}

function initSharedUI() {
  initReducedMotion();
  initMobileNav();
  initHeaderScroll();
  initBackToTop();
  initSmoothScroll();
  initWhatsAppLinks();
  initBookingSteps();
  initAdBanners();
  if (typeof updateAuthHeader === "function") updateAuthHeader();
  if (typeof updateCartBadge === "function") updateCartBadge();
  if (document.querySelector("main section[id]")) initActiveNav();
}

document.addEventListener("DOMContentLoaded", initSharedUI);
