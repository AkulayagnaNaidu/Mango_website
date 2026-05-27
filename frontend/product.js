const BULK_GIFTING_URL =
  typeof STORE_ROUTES !== "undefined" ? STORE_ROUTES.corporateGifting : "/corporate-gifting";

let state = {
  product: null,
  weightIndex: 0,
  quantity: 1,
  qtyByWeight: {},
};

function getProductReviews(product) {
  const variety = product?.name || "these mangoes";
  return [
    {
      stars: 5,
      time: "2 days ago",
      title: "Excellent quality!",
      text: `The ${variety} were perfectly ripe and incredibly sweet. Will definitely order again!`,
      name: "Priya S.",
    },
    {
      stars: 5,
      time: "1 week ago",
      title: "Highly recommended",
      text: `Authentic taste, fast delivery, and beautiful packaging. ${variety} lived up to the hype.`,
      name: "Rahul M.",
    },
    {
      stars: 5,
      time: "3 days ago",
      title: "Farm fresh!",
      text: "You can taste the difference. These are real farm-fresh mangoes, not supermarket stock.",
      name: "Anita D.",
    },
  ];
}

function updateQtyDisplay() {
  const valEl = document.getElementById("qty-val");
  if (valEl) valEl.textContent = state.quantity;
}

function saveQtyForCurrentWeight() {
  if (!state.product || isSocietyBulkSelected()) return;
  state.qtyByWeight[state.weightIndex] = state.quantity;
}

function getQtyForWeight(weightIndex) {
  if (!state.product) return 1;
  const weight = state.product.weights[weightIndex];
  if (!weight || isSocietyBulkWeight(weight)) return 1;

  if (state.qtyByWeight[weightIndex] != null) {
    return state.qtyByWeight[weightIndex];
  }

  const cart = getCart();
  const lineId = getCartLineId(state.product.id, weight.label);
  const inCart = cart.find((i) => i.id === lineId);
  if (inCart) return inCart.quantity;

  return 1;
}

function selectWeight(index) {
  const product = state.product;
  const safeIndex = clampWeightIndex(product, index);
  const weight = product.weights[safeIndex];

  if (!isSocietyBulkWeight(weight)) {
    saveQtyForCurrentWeight();
    state.quantity = getQtyForWeight(safeIndex);
    state.qtyByWeight[safeIndex] = state.quantity;
  }

  state.weightIndex = safeIndex;

  document.querySelectorAll(".pd-weight-btn").forEach((b) => b.classList.remove("is-active"));
  const btn = document.querySelector(`.pd-weight-btn[data-index="${safeIndex}"]`);
  if (btn) btn.classList.add("is-active");

  updatePriceDisplay(product);
  updateQtyDisplay();
  updateBulkOrderUI();
}

function isSocietyBulkWeight(weight) {
  return weight && (weight.bulk === true || weight.label === "Society Bulk Order");
}

function isSocietyBulkSelected() {
  if (!state.product) return false;
  const idx = clampWeightIndex(state.product, state.weightIndex);
  return isSocietyBulkWeight(state.product.weights[idx]);
}

function goToBulkGiftingPage() {
  window.location.href = BULK_GIFTING_URL;
}

function formatPrice(n) {
  return "₹" + n.toLocaleString("en-IN");
}

function getTierPricing(weight, product) {
  if (!weight || isSocietyBulkWeight(weight)) {
    return { price: 0, originalPrice: null, discount: null };
  }
  const price = Number(weight.price) || 0;
  const tierOriginal =
    weight.originalPrice != null
      ? Number(weight.originalPrice)
      : weight.original_price != null
        ? Number(weight.original_price)
        : null;

  if (tierOriginal != null && tierOriginal > price) {
    const discount = Math.round((1 - price / tierOriginal) * 100);
    return { price, originalPrice: tierOriginal, discount: discount > 0 ? discount : null };
  }

  const discountPct = Number(product.discount) || 0;
  if (discountPct > 0 && discountPct < 100) {
    return {
      price,
      originalPrice: Math.round(price / (1 - discountPct / 100)),
      discount: discountPct,
    };
  }

  const productOriginal = Number(product.originalPrice) || 0;
  if (productOriginal > price) {
    const discount = Math.round((1 - price / productOriginal) * 100);
    return { price, originalPrice: productOriginal, discount: discount > 0 ? discount : null };
  }

  return { price, originalPrice: null, discount: null };
}

function getProductIdFromUrl() {
  if (typeof ensureDefaultProductInUrl === "function") {
    return ensureDefaultProductInUrl();
  }
  if (typeof parseProductIdFromLocation === "function") {
    const id = parseProductIdFromLocation();
    if (id) return id;
  }
  const params = new URLSearchParams(window.location.search);
  return (params.get("id") || "alphonso").trim();
}

function setProductPageVisible(visible) {
  const hero = document.getElementById("pd-hero");
  const notFound = document.getElementById("pd-not-found");
  const details = document.querySelector(".pd-details-row");
  const reviews = document.querySelector(".pd-reviews");

  if (hero) hero.hidden = !visible;
  if (details) details.hidden = !visible;
  if (reviews) reviews.hidden = !visible;
  if (notFound) notFound.hidden = visible;
}

function getRetailWeightIndices(product) {
  return (product?.weights || [])
    .map((w, i) => (isSocietyBulkWeight(w) ? -1 : i))
    .filter((i) => i >= 0);
}

function getGalleryUrls(product) {
  const main =
    typeof getProductDisplayImage === "function"
      ? getProductDisplayImage(product.id, product.image)
      : product.image;
  let urls =
    typeof getProductDisplayGallery === "function"
      ? getProductDisplayGallery(product.id, product.gallery, product.image)
      : [...(product.gallery || [])];

  if (!urls.length && main) urls = [main];
  if (main && !urls.includes(main)) urls = [main, ...urls];

  const unique = [...new Set(urls.filter(Boolean))];
  while (unique.length < 4 && main) {
    unique.push(main);
  }
  return unique.slice(0, 4);
}

function findProductInCatalog(id) {
  if (!id || typeof PRODUCT_CATALOG === "undefined") return null;
  if (PRODUCT_CATALOG[id]) return PRODUCT_CATALOG[id];

  const lower = id.toLowerCase();
  const slug = lower.replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  const key = Object.keys(PRODUCT_CATALOG).find((k) => {
    const kl = k.toLowerCase();
    if (kl === lower) return true;
    const ks = kl.replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
    return ks === slug;
  });
  return key ? PRODUCT_CATALOG[key] : null;
}

function mergeProductIntoCatalog(product) {
  if (!product?.id || typeof PRODUCT_CATALOG === "undefined") return product;
  if (typeof hydrateCatalogImages === "function") {
    hydrateCatalogImages({ [product.id]: product });
  }
  PRODUCT_CATALOG[product.id] = product;
  return product;
}

async function resolveProduct(id) {
  const fromCatalog = findProductInCatalog(id);
  if (fromCatalog) return normalizeProduct(fromCatalog);

  if (typeof apiGetCatalogProduct !== "function") return null;

  try {
    const data = await apiGetCatalogProduct(id);
    if (data.success && data.product) {
      return normalizeProduct(mergeProductIntoCatalog(data.product));
    }
  } catch (err) {
    console.warn("Could not load product from API:", err.message);
  }
  return null;
}

function clampWeightIndex(product, index) {
  const weights = product?.weights || [];
  if (!weights.length) return 0;
  const i = Number(index);
  if (Number.isFinite(i) && i >= 0 && i < weights.length) return i;
  const def = Number(product.defaultWeight);
  if (Number.isFinite(def) && def >= 0 && def < weights.length) return def;
  return 0;
}

function normalizeProduct(product) {
  if (!product) return product;
  const next = { ...product };
  if (!Array.isArray(next.weights) || !next.weights.length) {
    next.weights = [{ label: "5 kg", price: Number(next.price) || 0 }];
  }
  next.defaultWeight = clampWeightIndex(next, next.defaultWeight ?? 0);
  return next;
}

function getCartItem() {
  const product = state.product;
  if (!product) return null;

  const weightIndex = clampWeightIndex(product, state.weightIndex);
  const weight = product.weights[weightIndex];
  if (!weight || isSocietyBulkWeight(weight)) return null;

  return {
    productId: product.id,
    name: product.name,
    weight: weight.label,
    unitPrice: weight.price,
    quantity: Math.max(1, Number(state.quantity) || 1),
    image:
      typeof getProductDisplayImage === "function"
        ? getProductDisplayImage(product.id, product.image)
        : product.image,
  };
}

function handleAddToCart() {
  if (isSocietyBulkSelected()) {
    goToBulkGiftingPage();
    return;
  }

  const item = getCartItem();
  if (!item) {
    showToast("Please select a valid weight option", "error");
    return;
  }

  addToCart(item);
  const qty = state.quantity;
  const name = state.product.name;
  showToast(
    `${qty}× ${name} added! <a href="${typeof STORE_ROUTES !== "undefined" ? STORE_ROUTES.cart : "/cart"}">View cart</a>`,
    "success",
    4000
  );
  const btn = document.getElementById("btn-add-cart");
  if (btn) {
    btn.classList.add("btn--added");
    setTimeout(() => btn.classList.remove("btn--added"), 600);
  }
}

function handleBuyNow() {
  if (isSocietyBulkSelected()) {
    goToBulkGiftingPage();
    return;
  }

  const item = getCartItem();
  if (!item) {
    showToast("Please select a valid weight option", "error");
    return;
  }

  const buyBtn = document.getElementById("btn-buy-now");
  if (typeof setButtonLoading === "function") setButtonLoading(buyBtn, true);

  addToCart(item);
  showToast("Added! Taking you to checkout…", "success", 1200);

  setTimeout(() => {
    window.location.href =
      typeof STORE_ROUTES !== "undefined" ? STORE_ROUTES.checkout : "/checkout";
  }, 400);
}

function renderProduct(product) {
  product = normalizeProduct(product);
  state.product = product;

  document.title = `${product.name} — Village Mangoes`;
  const breadcrumb = document.getElementById("breadcrumb-name");
  if (breadcrumb) breadcrumb.textContent = product.name;

  const tagEl = document.getElementById("pd-tag");
  if (tagEl) tagEl.textContent = (product.tag || product.category || "").toUpperCase();
  const mainImg =
    typeof getProductDisplayImage === "function"
      ? getProductDisplayImage(product.id, product.image)
      : product.image;
  document.getElementById("pd-main-img").src = mainImg;
  document.getElementById("pd-main-img").alt = product.name;
  document.getElementById("pd-stars").textContent = "★".repeat(5);
  document.getElementById("pd-rating-text").textContent =
    `${product.rating ?? 4.5} (${Number(product.reviews || 0).toLocaleString()} reviews)`;
  document.getElementById("pd-title").textContent = product.name;
  document.getElementById("pd-desc").textContent = product.description;

  let weightIndex = clampWeightIndex(product, product.defaultWeight ?? 0);
  if (isSocietyBulkWeight(product.weights[weightIndex])) {
    const retail = getRetailWeightIndices(product);
    weightIndex = retail.length ? retail[0] : weightIndex;
  }
  state.weightIndex = weightIndex;
  state.qtyByWeight = {};
  state.quantity = getQtyForWeight(state.weightIndex);
  state.qtyByWeight[state.weightIndex] = state.quantity;
  updatePriceDisplay(product);
  updateQtyDisplay();

  const weightsEl = document.getElementById("pd-weights");
  const weights = product.weights || [];
  const retailCount = getRetailWeightIndices(product).length;
  const hasBulk = weights.some((w) => isSocietyBulkWeight(w));

  weightsEl.className = [
    "pd-weights",
    retailCount >= 4 ? "pd-weights--four" : "",
    hasBulk ? "pd-weights--with-bulk" : "",
  ]
    .filter(Boolean)
    .join(" ");

  weightsEl.innerHTML = weights
    .map((w, i) => {
      const bulk = isSocietyBulkWeight(w);
      const active = i === state.weightIndex;
      return `
    <button type="button" class="pd-weight-btn${active ? " is-active" : ""}${bulk ? " pd-weight-btn--bulk" : ""}" data-index="${i}">
      <strong>${w.label}</strong>
      <span>${bulk ? "Contact us →" : formatPrice(w.price)}</span>
    </button>
  `;
    })
    .join("");

  weightsEl.querySelectorAll(".pd-weight-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      selectWeight(Number(btn.dataset.index));
    });
  });

  updateBulkOrderUI();

  document.getElementById("pd-qty-note").textContent = product.piecesNote;

  const thumbsEl = document.getElementById("pd-thumbs");
  const galleryUrls = getGalleryUrls(product);
  thumbsEl.innerHTML = galleryUrls
    .map(
      (url, i) => `
    <button type="button" class="pd-thumb${i === 0 ? " is-active" : ""}" data-src="${url}">
      <img src="${url}" alt="${product.name} view ${i + 1}" />
    </button>
  `
    )
    .join("");

  thumbsEl.querySelectorAll(".pd-thumb").forEach((thumb) => {
    thumb.addEventListener("click", () => {
      const mainImg = document.getElementById("pd-main-img");
      if (mainImg) {
        mainImg.src = thumb.dataset.src;
        mainImg.alt = `${product.name} — gallery`;
      }
      thumbsEl.querySelectorAll(".pd-thumb").forEach((t) => t.classList.remove("is-active"));
      thumb.classList.add("is-active");
    });
  });

  if (galleryUrls[0]) {
    const mainImg = document.getElementById("pd-main-img");
    if (mainImg) mainImg.src = galleryUrls[0];
  }

  document.getElementById("pd-details-table").innerHTML = `
    <tr><td>Origin</td><td>${product.origin || "—"}</td></tr>
    <tr><td>Season</td><td>${product.season || "—"}</td></tr>
    <tr><td>Shelf Life</td><td>${product.shelfLife || "—"}</td></tr>
    <tr><td>Storage</td><td>${product.storage || "—"}</td></tr>
    <tr><td>Certification</td><td>${product.certification || "—"}</td></tr>
  `;

  document.getElementById("pd-reviews-list").innerHTML = getProductReviews(product)
    .map(
      (r) => `
    <article class="pd-review-card">
      <span class="stars">${"★".repeat(r.stars)}</span>
      <p class="meta">${r.time}</p>
      <h4>${r.title}</h4>
      <p>${r.text}</p>
      <p class="meta"><strong>${r.name}</strong></p>
    </article>
  `
    )
    .join("");

  const hero = document.getElementById("pd-hero");
  const notFound = document.getElementById("pd-not-found");
  setProductPageVisible(true);
  if (hero) hero.hidden = false;
  if (notFound) notFound.hidden = true;
}

function showProductNotFound(requestedId) {
  document.title = "Product not found — Village Mangoes";
  setProductPageVisible(false);
  const notFound = document.getElementById("pd-not-found");
  if (notFound) {
    const msg = notFound.querySelector("[data-not-found-msg]");
    if (msg) {
      msg.textContent = requestedId
        ? `We couldn't find a product matching "${requestedId}".`
        : "No product was selected.";
    }
  }
  state.product = null;
}

function updatePriceDisplay(product) {
  const w = product.weights[clampWeightIndex(product, state.weightIndex)];
  const priceEl = document.getElementById("pd-price");
  const oldEl = document.getElementById("pd-price-old");
  const discountEl = document.getElementById("pd-discount");
  if (!w || !priceEl) return;

  if (isSocietyBulkWeight(w)) {
    priceEl.textContent = "Custom quote";
    oldEl.textContent = "";
    discountEl.textContent = "Bulk pricing";
    return;
  }

  const tier = getTierPricing(w, product);
  priceEl.textContent = formatPrice(tier.price);
  if (tier.originalPrice && tier.discount) {
    if (oldEl) oldEl.textContent = formatPrice(tier.originalPrice);
    if (discountEl) discountEl.textContent = `${tier.discount}% OFF`;
  } else {
    if (oldEl) oldEl.textContent = "";
    if (discountEl) discountEl.textContent = "";
  }
}

function updateBulkOrderUI() {
  const bulk = isSocietyBulkSelected();
  const qtyRow = document.querySelector(".pd-qty-row");
  const addBtn = document.getElementById("btn-add-cart");
  const buyBtn = document.getElementById("btn-buy-now");

  if (qtyRow) qtyRow.style.display = bulk ? "none" : "";

  if (addBtn) {
    if (bulk) {
      addBtn.innerHTML = "Contact for Bulk Order";
      addBtn.classList.remove("btn--yellow");
      addBtn.classList.add("btn--green");
    } else {
      addBtn.innerHTML = `
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="9" cy="21" r="1"/><circle cx="20" cy="21" r="1"/><path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6"/></svg>
        Add to Cart`;
      addBtn.classList.add("btn--yellow");
      addBtn.classList.remove("btn--green");
    }
  }

  if (buyBtn) {
    buyBtn.textContent = bulk ? "View Gifting Options" : "Buy Now";
  }
}

function initQty() {
  updateQtyDisplay();

  document.getElementById("qty-minus").addEventListener("click", () => {
    if (state.quantity > 1) {
      state.quantity -= 1;
      saveQtyForCurrentWeight();
      updateQtyDisplay();
    }
  });

  document.getElementById("qty-plus").addEventListener("click", () => {
    if (state.quantity < 20) {
      state.quantity += 1;
      saveQtyForCurrentWeight();
      updateQtyDisplay();
    }
  });
}

function initActions() {
  const actionsEl = document.querySelector(".pd-actions");
  if (!actionsEl) return;

  if (actionsEl.dataset.actionsBound === "1") return;
  actionsEl.dataset.actionsBound = "1";

  actionsEl.addEventListener("click", (e) => {
    if (e.target.closest("#btn-add-cart")) {
      e.preventDefault();
      handleAddToCart();
      return;
    }
    if (e.target.closest("#btn-buy-now")) {
      e.preventDefault();
      handleBuyNow();
    }
  });
}

function initProductExtras() {
  document.querySelectorAll(".pd-gallery__actions .pd-icon-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const label = btn.getAttribute("aria-label") || "Feature";
      if (label === "Share" && navigator.share && state.product) {
        navigator
          .share({
            title: state.product.name,
            text: `Check out ${state.product.name} on Village Mangoes`,
            url: window.location.href,
          })
          .catch(() => showToast("Share this page using your browser menu", "info"));
        return;
      }
      showToast(`${label} coming soon — stay tuned!`, "info");
    });
  });
}

async function loadProductPage() {
  const id = getProductIdFromUrl();
  if (!id) {
    showProductNotFound("");
    return;
  }

  const product = await resolveProduct(id);
  if (!product) {
    showProductNotFound(id);
    return;
  }

  state.product = product;
  const defaultIdx = clampWeightIndex(product, product.defaultWeight ?? 1);
  state.weightIndex = isSocietyBulkWeight(product.weights[defaultIdx])
    ? getRetailWeightIndices(product)[0] ?? defaultIdx
    : defaultIdx;
  renderProduct(product);
}

document.addEventListener("DOMContentLoaded", async () => {
  initQty();
  initActions();
  initProductExtras();

  if (typeof initCatalog === "function") await initCatalog();
  await loadProductPage();

  window.addEventListener("mango-catalog-ready", () => {
    loadProductPage();
  });

  updateCartBadge();
  if (typeof updateAuthHeader === "function") updateAuthHeader();
});
