let activeCategory = "";

function productCardImageSrc(product) {
  if (typeof getProductDisplayImage === "function") {
    return getProductDisplayImage(product.id, product.image);
  }
  return product.image;
}

function productLink(id) {
  if (typeof productPageUrl === "function") return productPageUrl(id);
  return `/product?id=${encodeURIComponent(id || "alphonso")}`;
}

function getProductsToShow() {
  if (typeof HOME_PRODUCTS === "undefined") return [];
  if (!activeCategory) return HOME_PRODUCTS;
  const cat = activeCategory.toLowerCase();
  return HOME_PRODUCTS.filter((p) => String(p.category || "").toLowerCase() === cat);
}

function renderCategoryFilters() {
  const bar = document.getElementById("product-category-bar");
  if (!bar) return;

  const categories =
    typeof getProductCategories === "function" ? getProductCategories() : [];
  const fromProducts = [
    ...new Set(
      (HOME_PRODUCTS || [])
        .map((p) => p.category)
        .filter(Boolean)
    ),
  ];
  const all = [...new Set([...categories, ...fromProducts])];

  if (!all.length) {
    bar.innerHTML = "";
    bar.hidden = true;
    return;
  }

  bar.hidden = false;
  const chips = [
    `<button type="button" class="category-chip${!activeCategory ? " is-active" : ""}" data-category="">All</button>`,
    ...all.map(
      (c) =>
        `<button type="button" class="category-chip${
          activeCategory.toLowerCase() === c.toLowerCase() ? " is-active" : ""
        }" data-category="${encodeURIComponent(c)}">${c}</button>`
    ),
  ];
  bar.innerHTML = chips.join("");

  bar.querySelectorAll(".category-chip").forEach((btn) => {
    btn.addEventListener("click", () => {
      activeCategory = btn.dataset.category
        ? decodeURIComponent(btn.dataset.category)
        : "";
      bar.querySelectorAll(".category-chip").forEach((b) => b.classList.remove("is-active"));
      btn.classList.add("is-active");
      renderProducts();
    });
  });
}

function renderProducts() {
  const grid = document.getElementById("product-grid");
  if (!grid || typeof HOME_PRODUCTS === "undefined") return;

  const products = getProductsToShow();
  if (!products.length) {
    grid.innerHTML = `<p class="products__empty">No products in this category yet.</p>`;
    return;
  }

  grid.innerHTML = products
    .map(
      (p, i) => `
    <article class="product-card reveal" style="animation-delay: ${i * 0.08}s">
      <a href="${productLink(p.id)}" class="product-card__img-wrap" tabindex="0">
        <img src="${productCardImageSrc(p)}" alt="${p.name}" loading="lazy" />
        <span class="product-card__tag">${p.tag || p.category || ""}</span>
      </a>
      <div class="product-card__body">
        <h3><a href="${productLink(p.id)}">${p.name}</a></h3>
        <p class="product-card__price">${p.price}</p>
        <a href="${productLink(p.id)}" class="btn btn--yellow">Buy Now</a>
      </div>
    </article>
  `
    )
    .join("");
}

const testimonials = [
  {
    quote:
      "The Alphonso mangoes were incredibly sweet and arrived perfectly ripe. Best online mango order I've ever had!",
    name: "Priya Sharma",
    location: "Mumbai",
  },
  {
    quote:
      "We ordered 50 gift boxes for our corporate event. Beautiful packaging and every box was fresh. Highly recommend.",
    name: "Rahul Mehta",
    location: "Bangalore",
  },
  {
    quote:
      "24-hour delivery is no joke — ordered yesterday evening and had farm-fresh Kesar mangoes for breakfast today.",
    name: "Anita Desai",
    location: "Pune",
  },
];

function renderTestimonials() {
  const grid = document.getElementById("testimonials-grid");
  if (!grid) return;

  grid.innerHTML = testimonials
    .map(
      (t) => `
    <blockquote class="testimonial-card reveal">
      <span class="stars">★★★★★</span>
      <p>"${t.quote}"</p>
      <cite>${t.name}<span>${t.location}</span></cite>
    </blockquote>
  `
    )
    .join("");
}

function initScrollReveal() {
  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) entry.target.classList.add("is-visible");
      });
    },
    { threshold: 0.1, rootMargin: "0px 0px -30px 0px" }
  );

  document.querySelectorAll(".reveal, .feature, .step, .stat-box").forEach((el) => {
    el.classList.add("reveal");
    observer.observe(el);
  });
}

document.addEventListener("DOMContentLoaded", async () => {
  if (typeof initCatalog === "function") await initCatalog();
  updateCartBadge();
  renderCategoryFilters();
  renderProducts();
  renderDeliveryLocationChips("delivery-locations-list");
  renderTestimonials();
  requestAnimationFrame(() => initScrollReveal());

  window.addEventListener("mango-catalog-ready", () => {
    renderCategoryFilters();
    renderProducts();
  });
});
