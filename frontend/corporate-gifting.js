const DEFAULT_CORP_PACKAGES = [
  {
    id: "essential",
    name: "Essential Box",
    price: 1499,
    features: [
      "4 premium mangoes (approx. 2 kg)",
      "Elegant gift packaging",
      "Greeting card included",
      "Pan-India delivery",
    ],
    productId: "gift-box",
  },
  {
    id: "premium",
    name: "Premium Box",
    price: 2499,
    featured: true,
    features: [
      "6 handpicked premium mangoes (5 kg)",
      "Luxury gift box with ribbon",
      "Custom branding option",
      "Greeting card & message",
      "Express delivery",
      "Freshness guarantee",
    ],
    productId: "gift-box",
  },
  {
    id: "deluxe",
    name: "Deluxe Hamper",
    price: 3999,
    features: [
      "10 premium mangoes (10 kg)",
      "Premium wooden hamper",
      "Full custom branding",
      "Personalized message cards",
      "Priority express delivery",
      "Dedicated account support",
    ],
    productId: "gift-box",
  },
];

let CORP_PACKAGES = DEFAULT_CORP_PACKAGES.slice();

const AUDIENCE_OCCASIONS = {
  apartments: "Apartment Complex",
  housing: "Housing Society Event",
  community: "Community / Club",
  corporates: "Client Gifting",
};

function escapePkg(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function formatInr(n) {
  return "₹" + Number(n || 0).toLocaleString("en-IN");
}

function fillQuotePackageSelect() {
  const select = document.getElementById("corp-package-select");
  if (!select) return;
  const current = select.value;
  const options = [
    `<option value="">Not sure yet</option>`,
    ...CORP_PACKAGES.map(
      (pkg) =>
        `<option value="${escapePkg(pkg.id)}">${escapePkg(pkg.name)} — ${formatInr(pkg.price)}</option>`
    ),
    `<option value="custom">Custom package (50+ boxes)</option>`,
  ];
  select.innerHTML = options.join("");
  if (current && [...select.options].some((o) => o.value === current)) {
    select.value = current;
  }
}

function renderPackages() {
  const grid = document.getElementById("corp-packages-grid");
  if (!grid) return;

  grid.innerHTML = CORP_PACKAGES.map((pkg) => {
    const featured = pkg.featured
      ? `<span class="corp-package__badge">MOST POPULAR</span>`
      : "";
    const btnClass = pkg.featured ? "btn btn--dark" : "btn btn--outline";
    return `
      <article class="corp-package${pkg.featured ? " corp-package--featured reveal" : " reveal"}" data-package="${escapePkg(pkg.id)}">
        ${featured}
        <h3>${escapePkg(pkg.name)}</h3>
        <p class="corp-package__price">${formatInr(pkg.price)} <span>/ box</span></p>
        <ul class="corp-package__features">
          ${(pkg.features || []).map((f) => `<li>${escapePkg(f)}</li>`).join("")}
        </ul>
        <button type="button" class="${btnClass}" data-select-package="${escapePkg(pkg.id)}">Select Package</button>
      </article>
    `;
  }).join("");
}

async function loadCorpPackages() {
  try {
    if (typeof apiGetGiftPackages === "function") {
      const data = await apiGetGiftPackages();
      if (data?.success && Array.isArray(data.packages) && data.packages.length) {
        CORP_PACKAGES = data.packages;
      }
    }
  } catch {
    CORP_PACKAGES = DEFAULT_CORP_PACKAGES.slice();
  }
  renderPackages();
  fillQuotePackageSelect();
  initPackageButtons();
}

function applyAudienceOccasion(id) {
  const occasion = AUDIENCE_OCCASIONS[id];
  const select = document.querySelector('#corp-quote-form [name="occasion"]');
  if (occasion && select && [...select.options].some((o) => o.value === occasion)) {
    select.value = occasion;
  }
}

function selectPackage(id) {
  const select = document.getElementById("corp-package-select");
  if (select) select.value = id;

  const form = document.getElementById("corp-quote-form");
  if (form) {
    form.scrollIntoView({ behavior: "smooth", block: "start" });
    history.pushState(null, "", "#quote");
    const company = form.querySelector('[name="company"]');
    if (company) company.focus();
  }

  showToast(`Selected ${CORP_PACKAGES.find((p) => p.id === id)?.name || "package"} — complete the quote form below.`);
}

function initPackageButtons() {
  document.querySelectorAll("[data-select-package]").forEach((btn) => {
    btn.addEventListener("click", () => selectPackage(btn.dataset.selectPackage));
  });
}

function initQuoteForm() {
  const form = document.getElementById("corp-quote-form");
  if (!form) return;

  const params = new URLSearchParams(window.location.search);
  const preselect = params.get("package");
  if (preselect) {
    const select = document.getElementById("corp-package-select");
    if (select && [...select.options].some((o) => o.value === preselect)) {
      select.value = preselect;
    }
  }
  const audience = params.get("audience");
  if (audience) applyAudienceOccasion(audience);

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    clearFormErrors(form);

    const data = Object.fromEntries(new FormData(form));
    let valid = true;

    if (!data.company?.trim()) {
      markFieldError(form.querySelector('[name="company"]'), "Company name is required");
      valid = false;
    }
    if (!data.contact?.trim()) {
      markFieldError(form.querySelector('[name="contact"]'), "Contact person is required");
      valid = false;
    }
    if (!data.email?.trim() || !form.querySelector('[name="email"]').checkValidity()) {
      markFieldError(form.querySelector('[name="email"]'), "Valid email is required");
      valid = false;
    }
    if (!isValidIndianPhone(data.phone)) {
      markFieldError(form.querySelector('[name="phone"]'), "Enter a valid 10-digit mobile number");
      valid = false;
    }
    if (!data.quantity || Number(data.quantity) < 1) {
      markFieldError(form.querySelector('[name="quantity"]'), "Enter number of gift boxes");
      valid = false;
    }
    if (!data.occasion) {
      markFieldError(form.querySelector('[name="occasion"]'), "Please select an occasion");
      valid = false;
    }

    if (!valid) {
      scrollToFirstInvalid(form);
      return;
    }

    const submitBtn = document.getElementById("corp-quote-submit");
    setButtonLoading(submitBtn, true);

    const quote = {
      source: "corporate",
      company: data.company.trim(),
      contact: data.contact.trim(),
      email: data.email.trim(),
      phone: data.phone,
      quantity: Number(data.quantity),
      occasion: data.occasion,
      package: data.package || "",
      requirements: data.requirements?.trim() || "",
    };

    (async () => {
      try {
        if (typeof apiSubmitQuote === "function") {
          const result = await apiSubmitQuote(quote);
          if (!result?.success) throw new Error(result?.message || "Could not send quote");
        } else {
          const quotes = JSON.parse(localStorage.getItem("vm_corp_quotes") || "[]");
          quotes.push({ id: `CQ-${Date.now().toString(36).toUpperCase()}`, ...quote, submittedAt: new Date().toISOString() });
          localStorage.setItem("vm_corp_quotes", JSON.stringify(quotes));
        }
        showToast("Quote request received! We'll contact you within 24 hours.", "success", 5000);
        form.reset();
      } catch (err) {
        showToast(err.message || "Could not send the quote. Please try again.", "error", 5000);
      } finally {
        setButtonLoading(submitBtn, false);
      }
    })();
  });

  form.querySelectorAll("input, select, textarea").forEach((el) => {
    el.addEventListener("input", () => el.closest(".field")?.classList.remove("field--error"));
  });
}

function initCorpWhatsApp() {
  const phone = "918328418521";
  document.querySelectorAll("[data-whatsapp-msg]").forEach((el) => {
    const msg = el.getAttribute("data-whatsapp-msg") || "Hi Village Mangoes!";
    el.href = `https://wa.me/${phone}?text=${encodeURIComponent(msg)}`;
    el.target = "_blank";
    el.rel = "noopener noreferrer";
  });
}

const DEFAULT_CORP_SLIDES = [
  {
    id: "corp-festival",
    image: "assets/gifting-banner.jpg",
    title: "Festival gifting",
    link: "/corporate-gifting#packages",
    alt: "Festival mango gift boxes",
  },
  {
    id: "corp-giftbox",
    image: "assets/gift-box.jpg",
    title: "Premium gift boxes",
    link: "/corporate-gifting#packages",
    alt: "Premium mango gift box with ribbon",
  },
  {
    id: "corp-clients",
    image: "assets/mango-crate.jpg",
    title: "Client hampers",
    link: "/corporate-gifting#quote",
    alt: "Farm-fresh mango crates for corporate gifting",
  },
];

function corpSlideSrc(slide) {
  const path = slide.image || slide.imageStored || "";
  if (typeof resolveProductImageUrl === "function") {
    return resolveProductImageUrl(path) || path;
  }
  return path;
}

function closeCorpLightbox() {
  const box = document.getElementById("hero-lightbox");
  if (!box) return;
  box.hidden = true;
  document.body.classList.remove("hero-lightbox-open");
}

function openCorpLightbox(slide) {
  const box = document.getElementById("hero-lightbox");
  const img = document.getElementById("hero-lightbox-img");
  const title = document.getElementById("hero-lightbox-title");
  const link = document.getElementById("hero-lightbox-link");
  if (!box || !img) return;

  img.src = corpSlideSrc(slide);
  img.alt = slide.alt || slide.title || "Banner image";
  if (title) title.textContent = slide.title || "";
  if (link) {
    if (slide.link) {
      link.hidden = false;
      link.href = slide.link;
      link.textContent = slide.link.includes("#") ? "Open section" : "Open page";
    } else {
      link.hidden = true;
      link.removeAttribute("href");
    }
  }
  box.hidden = false;
  document.body.classList.add("hero-lightbox-open");
}

function followBannerLink(href) {
  const raw = String(href || "").trim();
  if (!raw) return false;
  if (raw.startsWith("#")) {
    const el = document.querySelector(raw);
    if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
    history.pushState(null, "", raw);
    return true;
  }
  try {
    const url = new URL(raw, window.location.origin);
    const here = window.location.pathname.replace(/\/$/, "") || "/";
    const there = url.pathname.replace(/\/$/, "") || "/";
    if (url.origin === window.location.origin && here === there && url.hash) {
      const el = document.querySelector(url.hash);
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "start" });
        history.pushState(null, "", url.hash);
        return true;
      }
    }
  } catch {
    /* fall through */
  }
  window.location.href = raw;
  return true;
}

let corpAutoTimer = null;
let corpSlideIndex = 0;
let corpDragged = false;

function corpGalleryItems(track) {
  return [...track.querySelectorAll(".hero-gallery__item")];
}

function stopCorpAutoplay() {
  if (corpAutoTimer) {
    clearInterval(corpAutoTimer);
    corpAutoTimer = null;
  }
}

function scrollCorpToIndex(track, index, behavior = "smooth") {
  const items = corpGalleryItems(track);
  if (!items.length) return;
  corpSlideIndex = ((index % items.length) + items.length) % items.length;
  const item = items[corpSlideIndex];
  const pad = parseFloat(getComputedStyle(track).paddingLeft) || 0;
  track.scrollTo({ left: Math.max(0, item.offsetLeft - pad), behavior });
  updateCorpDots(corpSlideIndex);
}

function nearestCorpIndex(track) {
  const items = corpGalleryItems(track);
  if (!items.length) return 0;
  const center = track.scrollLeft + track.clientWidth / 2;
  let best = 0;
  let bestDist = Infinity;
  items.forEach((item, i) => {
    const itemCenter = item.offsetLeft + item.clientWidth / 2;
    const dist = Math.abs(itemCenter - center);
    if (dist < bestDist) {
      best = i;
      bestDist = dist;
    }
  });
  return best;
}

function updateCorpDots(index) {
  document.querySelectorAll(".hero-gallery__dot").forEach((dot, i) => {
    dot.classList.toggle("is-active", i === index);
  });
}

function startCorpAutoplay(track) {
  stopCorpAutoplay();
  const count = corpGalleryItems(track).length;
  if (count < 2) return;
  corpAutoTimer = setInterval(() => {
    scrollCorpToIndex(track, corpSlideIndex + 1);
  }, 4500);
}

function bindCorpDrag(track) {
  if (track.dataset.dragBound) return;
  track.dataset.dragBound = "1";
  let startX = 0;
  let startLeft = 0;
  let pointerId = null;

  track.addEventListener("pointerdown", (e) => {
    if (e.button && e.button !== 0) return;
    pointerId = e.pointerId;
    startX = e.clientX;
    startLeft = track.scrollLeft;
    corpDragged = false;
    track.classList.add("is-dragging");
    stopCorpAutoplay();
    track.setPointerCapture(pointerId);
  });

  track.addEventListener("pointermove", (e) => {
    if (pointerId == null) return;
    const dx = e.clientX - startX;
    if (Math.abs(dx) > 8) corpDragged = true;
    track.scrollLeft = startLeft - dx;
  });

  const endDrag = () => {
    if (pointerId == null) return;
    pointerId = null;
    track.classList.remove("is-dragging");
    scrollCorpToIndex(track, nearestCorpIndex(track));
    startCorpAutoplay(track);
  };

  track.addEventListener("pointerup", endDrag);
  track.addEventListener("pointercancel", endDrag);
}

function renderCorpGallery(slides) {
  const track = document.getElementById("hero-gallery-track");
  const dots = document.getElementById("hero-gallery-dots");
  const prevBtn = document.getElementById("hero-prev");
  const nextBtn = document.getElementById("hero-next");
  const hero = document.getElementById("corp-banners");
  if (!track) return;

  stopCorpAutoplay();

  if (!slides.length) {
    slides = [
      {
        id: "corp-fallback",
        image: "assets/mango-crate.jpg",
        alt: "Corporate mango gifting",
      },
    ];
  }
  if (hero) hero.hidden = false;

  track.innerHTML = slides
    .map(
      (s) => `
    <button type="button" class="hero-gallery__item" data-hero-id="${escapePkg(s.id || "")}">
      <img src="${corpSlideSrc(s)}" alt="${escapePkg(s.alt || s.title || "Banner")}" loading="lazy" width="1920" height="650" draggable="false" />
    </button>`
    )
    .join("");

  track.querySelectorAll(".hero-gallery__item").forEach((btn, i) => {
    btn.addEventListener("click", (e) => {
      if (corpDragged) {
        e.preventDefault();
        corpDragged = false;
        return;
      }
      const slide = slides[i];
      if (slide?.link) {
        followBannerLink(slide.link);
        return;
      }
      openCorpLightbox(slide);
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
        scrollCorpToIndex(track, i);
        startCorpAutoplay(track);
      });
    });
  }

  if (!track.dataset.heroBound) {
    track.dataset.heroBound = "1";
    track.addEventListener(
      "scroll",
      () => {
        if (track.classList.contains("is-dragging")) return;
        const next = nearestCorpIndex(track);
        if (next !== corpSlideIndex) {
          corpSlideIndex = next;
          updateCorpDots(corpSlideIndex);
        }
      },
      { passive: true }
    );
    bindCorpDrag(track);
  }

  const gallery = document.getElementById("hero-gallery");
  if (gallery && !gallery.dataset.navBound) {
    gallery.dataset.navBound = "1";
    prevBtn?.addEventListener("click", () => {
      scrollCorpToIndex(track, corpSlideIndex - 1);
      startCorpAutoplay(track);
    });
    nextBtn?.addEventListener("click", () => {
      scrollCorpToIndex(track, corpSlideIndex + 1);
      startCorpAutoplay(track);
    });
    gallery.addEventListener("mouseenter", stopCorpAutoplay);
    gallery.addEventListener("mouseleave", () => startCorpAutoplay(track));
  }

  const box = document.getElementById("hero-lightbox");
  const closeBtn = document.getElementById("hero-lightbox-close");
  if (box && !box.dataset.bound) {
    box.dataset.bound = "1";
    closeBtn?.addEventListener("click", closeCorpLightbox);
    box.addEventListener("click", (e) => {
      if (e.target === box) closeCorpLightbox();
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") closeCorpLightbox();
    });
  }

  corpSlideIndex = 0;
  requestAnimationFrame(() => {
    scrollCorpToIndex(track, 0, "auto");
    startCorpAutoplay(track);
  });
}

async function loadCorpBanners() {
  let slides = [];
  let fromApi = false;
  try {
    if (typeof apiGetHeroSlides === "function") {
      const data = await apiGetHeroSlides("corporate");
      if (data?.success && Array.isArray(data.heroSlides)) {
        slides = data.heroSlides;
        fromApi = true;
      }
    }
  } catch {
    fromApi = false;
  }
  if (!fromApi) {
    slides =
      typeof getCorpSlides === "function"
        ? getCorpSlides()
        : window.MANGO_CORP_SLIDES || DEFAULT_CORP_SLIDES.slice();
  }
  try {
    if (typeof apiGetPageHero === "function") {
      const data = await apiGetPageHero("corporate");
      if (data?.success && data.hero) {
        const rest = Array.isArray(window.MANGO_PAGE_HEROES)
          ? window.MANGO_PAGE_HEROES.filter((h) => h.id !== "corporate")
          : [];
        window.MANGO_PAGE_HEROES = [...rest, data.hero];
      }
    }
  } catch {
    /* keep HTML copy */
  }
  renderCorpGallery(slides);
  applyCorpPageHero();
}

function applyCorpPageHero(heroes) {
  const list = Array.isArray(heroes) ? heroes : window.MANGO_PAGE_HEROES || [];
  const root = document.querySelector('[data-page-hero="corporate"]');
  const hero = list.find((h) => h.id === "corporate");
  if (!root || !hero) return;
  const fill = (el, value, hideWhenEmpty) => {
    if (!el) return;
    if (value) {
      el.textContent = value;
      el.hidden = false;
    } else if (hideWhenEmpty) {
      el.hidden = true;
    }
  };
  fill(root.querySelector("[data-hero-pill]"), hero.pill, true);
  fill(root.querySelector("[data-hero-title]"), hero.title, false);
  fill(root.querySelector("[data-hero-desc]"), hero.description, true);
  const cta = root.querySelector("[data-hero-cta]");
  if (cta) {
    if (hero.ctaLabel) {
      cta.textContent = hero.ctaLabel;
      cta.setAttribute("href", hero.ctaLink || "#packages");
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
}

async function applyCorpAudiencePhotos() {
  try {
    const data = typeof apiGetGiftAudiences === "function" ? await apiGetGiftAudiences() : null;
    const list = data?.audiences || window.MANGO_GIFT_AUDIENCES || [];
    document.querySelectorAll("[data-audience-photo]").forEach((img) => {
      const aud = list.find((a) => a.id === img.dataset.audiencePhoto);
      if (!aud) return;
      const path = aud.image || aud.imageStored || "";
      img.src =
        typeof resolveProductImageUrl === "function" ? resolveProductImageUrl(path) || path : path;
      if (aud.name) img.alt = aud.name;
    });
  } catch {
    /* keep fallback photos */
  }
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

  document.querySelectorAll(".reveal").forEach((el) => observer.observe(el));
}

document.addEventListener("DOMContentLoaded", async () => {
  if (typeof initCatalog === "function") await initCatalog();
  await Promise.all([loadCorpPackages(), loadCorpBanners(), applyCorpAudiencePhotos()]);
  initQuoteForm();
  initCorpWhatsApp();
  requestAnimationFrame(() => initScrollReveal());
});
