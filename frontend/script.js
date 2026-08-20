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

function heroSlideSrc(slide) {
  const path = slide.image || slide.imageStored || "";
  if (typeof resolveProductImageUrl === "function") {
    return resolveProductImageUrl(path) || path;
  }
  return path;
}

function closeHeroLightbox() {
  const box = document.getElementById("hero-lightbox");
  if (!box) return;
  box.hidden = true;
  document.body.classList.remove("hero-lightbox-open");
}

function openHeroLightbox(slide) {
  const box = document.getElementById("hero-lightbox");
  const img = document.getElementById("hero-lightbox-img");
  const title = document.getElementById("hero-lightbox-title");
  const link = document.getElementById("hero-lightbox-link");
  if (!box || !img) return;

  img.src = heroSlideSrc(slide);
  img.alt = slide.alt || slide.title || "Banner image";
  if (title) title.textContent = slide.title || "";
  if (link) {
    if (slide.link) {
      link.hidden = false;
      link.href = slide.link;
      link.textContent = slide.link.startsWith("#") ? "Shop this" : "Open page";
    } else {
      link.hidden = true;
      link.removeAttribute("href");
    }
  }
  box.hidden = false;
  document.body.classList.add("hero-lightbox-open");
}

let heroAutoTimer = null;
let heroSlideIndex = 0;
let heroDragged = false;

function heroItems(track) {
  return [...track.querySelectorAll(".hero-gallery__item")];
}

function stopHeroAutoplay() {
  if (heroAutoTimer) {
    clearInterval(heroAutoTimer);
    heroAutoTimer = null;
  }
}

function scrollHeroToIndex(track, index, behavior = "smooth") {
  const items = heroItems(track);
  if (!items.length) return;
  heroSlideIndex = ((index % items.length) + items.length) % items.length;
  const item = items[heroSlideIndex];
  const pad = parseFloat(getComputedStyle(track).paddingLeft) || 0;
  track.scrollTo({ left: Math.max(0, item.offsetLeft - pad), behavior });
  updateHeroDots(heroSlideIndex);
}

function nearestHeroIndex(track) {
  const items = heroItems(track);
  if (!items.length) return 0;
  const center = track.scrollLeft + track.clientWidth / 2;
  let best = 0;
  let bestDist = Infinity;
  items.forEach((item, i) => {
    const itemCenter = item.offsetLeft + item.clientWidth / 2;
    const dist = Math.abs(itemCenter - center);
    if (dist < bestDist) {
      bestDist = dist;
      best = i;
    }
  });
  return best;
}

function updateHeroDots(active) {
  document.querySelectorAll(".hero-gallery__dot").forEach((dot, i) => {
    dot.classList.toggle("is-active", i === active);
    dot.setAttribute("aria-current", i === active ? "true" : "false");
  });
}

function startHeroAutoplay(track) {
  stopHeroAutoplay();
  const count = heroItems(track).length;
  if (count < 2) return;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  heroAutoTimer = setInterval(() => {
    scrollHeroToIndex(track, heroSlideIndex + 1);
  }, 4500);
}

function wireHeroDrag(track) {
  if (track.dataset.dragBound) return;
  track.dataset.dragBound = "1";

  let pointerId = null;
  let startX = 0;
  let startScroll = 0;

  track.addEventListener("pointerdown", (e) => {
    if (e.pointerType !== "mouse" || e.button !== 0) return;
    pointerId = e.pointerId;
    startX = e.clientX;
    startScroll = track.scrollLeft;
    heroDragged = false;
    track.classList.add("is-dragging");
    stopHeroAutoplay();
    try {
      track.setPointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
  });

  track.addEventListener("pointermove", (e) => {
    if (pointerId == null || e.pointerId !== pointerId) return;
    const dx = e.clientX - startX;
    if (Math.abs(dx) > 8) heroDragged = true;
    track.scrollLeft = startScroll - dx;
  });

  const endDrag = (e) => {
    if (pointerId == null || (e && e.pointerId !== pointerId)) return;
    pointerId = null;
    track.classList.remove("is-dragging");
    scrollHeroToIndex(track, nearestHeroIndex(track));
    startHeroAutoplay(track);
  };

  track.addEventListener("pointerup", endDrag);
  track.addEventListener("pointercancel", endDrag);
}

function galleryBannerPage() {
  return document.getElementById("hero-gallery")?.dataset.bannerPage || "home";
}

function slidesForGallery() {
  const page = galleryBannerPage();
  if (page === "housing") {
    return Array.isArray(window.MANGO_HOUSING_SLIDES) ? window.MANGO_HOUSING_SLIDES : [];
  }
  if (page === "apartments") {
    return Array.isArray(window.MANGO_APARTMENTS_SLIDES) ? window.MANGO_APARTMENTS_SLIDES : [];
  }
  return typeof getHeroSlides === "function" ? getHeroSlides() : window.MANGO_HERO_SLIDES || [];
}

function renderHeroGallery() {
  const track = document.getElementById("hero-gallery-track");
  const dots = document.getElementById("hero-gallery-dots");
  const prevBtn = document.getElementById("hero-prev");
  const nextBtn = document.getElementById("hero-next");
  if (!track) return;

  stopHeroAutoplay();

  let slides = slidesForGallery();
  if (!slides.length && galleryBannerPage() === "housing") {
    slides = [
      {
        id: "housing-fallback",
        image: "assets/hero-mango.jpg",
        alt: "Mangoes for housing communities",
      },
    ];
  }
  if (!slides.length && galleryBannerPage() === "apartments") {
    slides = [
      {
        id: "apartments-fallback",
        image: "assets/mango-crate.jpg",
        alt: "Bulk mangoes for apartments and community groups",
      },
    ];
  }
  if (!slides.length) {
    const hero = document.getElementById("home");
    if (hero) hero.hidden = true;
    return;
  }

  const hero = document.getElementById("home");
  if (hero) hero.hidden = false;

  track.innerHTML = slides
    .map(
      (s) => `
    <button type="button" class="hero-gallery__item" data-hero-id="${s.id || ""}">
      <img src="${heroSlideSrc(s)}" alt="${s.alt || s.title || "Banner"}" loading="lazy" width="1920" height="650" draggable="false" />
    </button>`
    )
    .join("");

  track.querySelectorAll(".hero-gallery__item").forEach((btn, i) => {
    btn.addEventListener("click", (e) => {
      if (heroDragged) {
        e.preventDefault();
        heroDragged = false;
        return;
      }
      const slide = slides[i];
      if (slide?.link) {
        const href = slide.link.startsWith("#") ? `/${slide.link}` : slide.link;
        window.location.href = href;
        return;
      }
      openHeroLightbox(slide);
    });
  });

  const showNav = slides.length > 1;
  if (prevBtn) prevBtn.hidden = !showNav;
  if (nextBtn) nextBtn.hidden = !showNav;

  if (dots) {
    dots.hidden = !showNav;
    dots.innerHTML = slides
      .map(
        (_s, i) =>
          `<button type="button" class="hero-gallery__dot${i === 0 ? " is-active" : ""}" aria-label="Show banner ${i + 1}"></button>`
      )
      .join("");
    dots.querySelectorAll(".hero-gallery__dot").forEach((dot, i) => {
      dot.addEventListener("click", (e) => {
        e.stopPropagation();
        scrollHeroToIndex(track, i);
        startHeroAutoplay(track);
      });
    });
  }

  if (!track.dataset.heroBound) {
    track.dataset.heroBound = "1";
    track.addEventListener(
      "scroll",
      () => {
        if (track.classList.contains("is-dragging")) return;
        const next = nearestHeroIndex(track);
        if (next !== heroSlideIndex) {
          heroSlideIndex = next;
          updateHeroDots(heroSlideIndex);
        }
      },
      { passive: true }
    );
  }

  const gallery = document.getElementById("hero-gallery");
  if (gallery && !gallery.dataset.heroBound) {
    gallery.dataset.heroBound = "1";
    gallery.addEventListener("mouseenter", stopHeroAutoplay);
    gallery.addEventListener("mouseleave", () => startHeroAutoplay(track));
    prevBtn?.addEventListener("click", (e) => {
      e.stopPropagation();
      scrollHeroToIndex(track, heroSlideIndex - 1);
      startHeroAutoplay(track);
    });
    nextBtn?.addEventListener("click", (e) => {
      e.stopPropagation();
      scrollHeroToIndex(track, heroSlideIndex + 1);
      startHeroAutoplay(track);
    });
    gallery.addEventListener("keydown", (e) => {
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        scrollHeroToIndex(track, heroSlideIndex - 1);
      }
      if (e.key === "ArrowRight") {
        e.preventDefault();
        scrollHeroToIndex(track, heroSlideIndex + 1);
      }
    });
  }

  wireHeroDrag(track);
  heroSlideIndex = 0;
  startHeroAutoplay(track);
}

function initHeroLightbox() {
  const box = document.getElementById("hero-lightbox");
  const closeBtn = document.getElementById("hero-lightbox-close");
  if (!box) return;
  closeBtn?.addEventListener("click", closeHeroLightbox);
  box.addEventListener("click", (e) => {
    if (e.target === box) closeHeroLightbox();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeHeroLightbox();
  });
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

const AUDIENCE_PAGE_LINKS = {
  corporates: "/corporate-gifting",
  apartments: "/apartments-community",
  community: "/apartments-community",
  housing: "/housing",
};

const DEFAULT_HOME_AUDIENCES = [
  {
    id: "apartments",
    name: "Apartments",
    description: "Bulk mangoes for apartment complexes and RWAs — one order, door-to-door delivery.",
    image: "assets/mango-crate.jpg",
    link: "/apartments-community",
    cta: "Plan apartment order",
  },
  {
    id: "housing",
    name: "Housing",
    description: "Festival hampers and society-day gifts for housing communities, with volume pricing.",
    image: "assets/hero-mango.jpg",
    link: "/housing",
    cta: "Shop for society",
  },
  {
    id: "community",
    name: "Community",
    description: "Clubs, resident groups, and neighbourhood events — shared orders made simple.",
    image: "assets/farmers.jpg",
    link: "/apartments-community",
    cta: "Gift your community",
  },
  {
    id: "corporates",
    name: "Corporates",
    description: "Client, employee, and partner gifting with custom branding and dedicated support.",
    image: "assets/gift-box.jpg",
    link: "/corporate-gifting",
    cta: "View corporate boxes",
    featured: true,
  },
];

function escapeHome(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function audienceImg(aud) {
  const path = aud.image || aud.imageStored || "";
  if (typeof resolveProductImageUrl === "function") {
    return resolveProductImageUrl(path) || path;
  }
  return path;
}

function audienceHref(aud) {
  const link = String(aud?.link || "").trim();
  const fallback = AUDIENCE_PAGE_LINKS[aud?.id] || "/corporate-gifting";
  if (!link || /corporate-gifting#(quote|audiences|packages)/.test(link)) return fallback;
  return link;
}

function applyAudiencePhotos(list) {
  const slides = Array.isArray(list) ? list : [];
  document.querySelectorAll("[data-audience-photo]").forEach((img) => {
    const aud = slides.find((a) => a.id === img.dataset.audiencePhoto);
    if (!aud) return;
    img.src = audienceImg(aud);
    if (aud.name) img.alt = aud.name;
  });
  document.querySelectorAll("[data-audience-card]").forEach((card) => {
    const aud = slides.find((a) => a.id === card.dataset.audienceCard);
    if (!aud) return;
    const heading = card.querySelector("h2");
    const copy = card.querySelector("p");
    if (heading && aud.name) heading.textContent = aud.name;
    if (copy && aud.description) copy.textContent = aud.description;
  });
}

function applyPageHero(heroes) {
  const list = Array.isArray(heroes) ? heroes : window.MANGO_PAGE_HEROES || [];
  const fillText = (el, value, hideWhenEmpty) => {
    if (!el) return;
    if (value) {
      el.textContent = value;
      el.hidden = false;
    } else if (hideWhenEmpty) {
      el.hidden = true;
    }
  };

  document.querySelectorAll("[data-page-hero]").forEach((root) => {
    const hero = list.find((h) => h.id === root.dataset.pageHero);
    if (!hero) return;
    fillText(root.querySelector("[data-hero-pill]"), hero.pill, true);
    fillText(root.querySelector("[data-hero-title]"), hero.title, false);
    fillText(root.querySelector("[data-hero-desc]"), hero.description, true);
    const cta = root.querySelector("[data-hero-cta]");
    if (cta) {
      if (hero.ctaLabel) {
        cta.textContent = hero.ctaLabel;
        cta.setAttribute("href", hero.ctaLink || (root.dataset.pageHero === "apartments" ? "#quote" : "#shop-products"));
        cta.hidden = false;
      } else {
        cta.hidden = true;
      }
    }
    const cta2 = root.querySelector("[data-hero-cta2]");
    if (cta2) {
      if (hero.cta2Label) {
        cta2.textContent = hero.cta2Label;
        cta2.setAttribute("href", hero.cta2Link || "#quote");
        cta2.hidden = false;
      } else {
        cta2.hidden = true;
      }
    }
  });

  document.querySelectorAll("[data-page-shop]").forEach((root) => {
    const hero = list.find((h) => h.id === root.dataset.pageShop);
    if (!hero) return;
    fillText(root.querySelector("[data-shop-title]"), hero.shopTitle, false);
    fillText(root.querySelector("[data-shop-subtitle]"), hero.shopSubtitle, false);
  });
}

function renderHomeAudiences() {
  const grid = document.getElementById("home-audiences-grid");
  const slides =
    Array.isArray(window.MANGO_GIFT_AUDIENCES) && window.MANGO_GIFT_AUDIENCES.length
      ? window.MANGO_GIFT_AUDIENCES
      : DEFAULT_HOME_AUDIENCES;
  applyAudiencePhotos(slides);
  if (!grid) return;
  grid.innerHTML = slides
    .map((aud) => {
      const featured = aud.featured ? " gifting-audience-card--featured" : "";
      const eyebrow = aud.featured
        ? `<span class="gifting-audience-card__eyebrow">Featured</span>`
        : "";
      const href = audienceHref(aud);
      return `
      <a class="gifting-audience-card${featured}" href="${escapeHome(href)}">
        <img src="${audienceImg(aud)}" alt="${escapeHome(aud.name)}" loading="lazy" width="1200" height="800" />
        <div class="gifting-audience-card__body">
          ${eyebrow}
          <h3>${escapeHome(aud.name)}</h3>
          <p>${escapeHome(aud.description)}</p>
          <span class="gifting-audience-card__cta">${escapeHome(aud.cta || "Enquire now")} →</span>
        </div>
      </a>`;
    })
    .join("");
}

async function loadHomeAudiences() {
  try {
    if (typeof apiGetGiftAudiences === "function") {
      const data = await apiGetGiftAudiences();
      if (data?.success && Array.isArray(data.audiences) && data.audiences.length) {
        window.MANGO_GIFT_AUDIENCES = data.audiences;
      }
    }
  } catch {
    /* keep catalog or defaults */
  }
  renderHomeAudiences();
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

async function loadHeroGallery() {
  const page = galleryBannerPage();
  if ((page === "housing" || page === "apartments") && typeof apiGetHeroSlides === "function") {
    try {
      const data = await apiGetHeroSlides(page);
      if (data?.success && Array.isArray(data.heroSlides)) {
        if (page === "housing") window.MANGO_HOUSING_SLIDES = data.heroSlides;
        if (page === "apartments") window.MANGO_APARTMENTS_SLIDES = data.heroSlides;
      }
    } catch {
      /* keep catalog or fallback */
    }
  }
  if ((page === "housing" || page === "apartments") && typeof apiGetPageHero === "function") {
    try {
      const data = await apiGetPageHero(page);
      if (data?.success && data.hero) {
        const rest = Array.isArray(window.MANGO_PAGE_HEROES) ? window.MANGO_PAGE_HEROES.filter((h) => h.id !== page) : [];
        window.MANGO_PAGE_HEROES = [...rest, data.hero];
      }
    } catch {
      /* keep catalog or HTML copy */
    }
  }
  renderHeroGallery();
  applyPageHero();
}

document.addEventListener("DOMContentLoaded", async () => {
  if (typeof initCatalog === "function") await initCatalog();
  updateCartBadge();
  renderCategoryFilters();
  renderProducts();
  renderDeliveryLocationChips("delivery-locations-list");
  renderTestimonials();
  await loadHomeAudiences();
  await loadHeroGallery();
  initHeroLightbox();
  requestAnimationFrame(() => initScrollReveal());

  window.addEventListener("mango-catalog-ready", () => {
    renderCategoryFilters();
    renderProducts();
    renderHeroGallery();
    applyPageHero();
    renderHomeAudiences();
  });
});
