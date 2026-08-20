let _catalogReady = null;
let _productCategories = [];

function applyProductCatalog(catalog, homeProducts, categories) {
  if (catalog && typeof PRODUCT_CATALOG !== "undefined") {
    Object.keys(PRODUCT_CATALOG).forEach((k) => delete PRODUCT_CATALOG[k]);
    Object.assign(PRODUCT_CATALOG, catalog);
  }
  if (homeProducts && typeof HOME_PRODUCTS !== "undefined") {
    HOME_PRODUCTS.length = 0;
    HOME_PRODUCTS.push(...homeProducts);
  }
  if (categories?.length) {
    _productCategories = categories;
  }
}

function getProductCategories() {
  return _productCategories.slice();
}

function applyDeliveryLocations(locations) {
  if (!locations?.length || typeof DELIVERY_LOCATIONS === "undefined") return;
  DELIVERY_LOCATIONS.length = 0;
  DELIVERY_LOCATIONS.push(...locations);
}

function applySiteSettings(data) {
  if (!data?.settings) return;
  window.MANGO_SETTINGS = {
    freeShippingMin: data.settings.freeShippingMin ?? 1999,
    shippingFee: data.settings.shippingFee ?? 99,
    topBanner: data.settings.topBanner || "",
    upiLink:
      data.settings.upiLink ||
      window.MANGO_UPI_LINK ||
      "https://razorpay.me/@akulayagna",
  };
  window.MANGO_COUPONS = data.coupons || [];
  window.MANGO_COUPON_CODES = data.couponCodes || window.MANGO_COUPONS.map((c) => c.code);

  if (Array.isArray(data.heroSlides)) {
    window.MANGO_HERO_SLIDES = data.heroSlides.filter((s) => s.page !== "corporate");
  }
  if (Array.isArray(data.corporateSlides)) {
    window.MANGO_CORP_SLIDES = data.corporateSlides.filter((s) => s.page !== "home");
  }
  if (Array.isArray(data.housingSlides)) {
    window.MANGO_HOUSING_SLIDES = data.housingSlides;
  }
  if (Array.isArray(data.apartmentsSlides)) {
    window.MANGO_APARTMENTS_SLIDES = data.apartmentsSlides;
  }
  if (Array.isArray(data.pageHeroes)) {
    window.MANGO_PAGE_HEROES = data.pageHeroes;
  }
  if (Array.isArray(data.giftAudiences)) {
    window.MANGO_GIFT_AUDIENCES = data.giftAudiences;
  }

  document.querySelectorAll(".top-banner").forEach((el) => {
    if (!window.MANGO_SETTINGS.topBanner) return;
    if (typeof renderAdBanner === "function") {
      renderAdBanner(el, window.MANGO_SETTINGS.topBanner);
    } else {
      el.textContent = window.MANGO_SETTINGS.topBanner;
    }
  });
}

async function initCatalog() {
  if (_catalogReady) return _catalogReady;

  _catalogReady = (async () => {
    try {
      const [productsData, locationsData, settingsData] = await Promise.all([
        apiGetCatalogProducts(),
        apiGetCatalogLocations(),
        apiGetCatalogSettings(),
      ]);

      if (productsData.success) {
        let catalog = productsData.catalog;
        let homeProducts = productsData.homeProducts;
        if (typeof hydrateCatalogImages === "function") {
          catalog = hydrateCatalogImages(catalog);
          homeProducts = hydrateHomeProductImages(homeProducts);
        }
        applyProductCatalog(catalog, homeProducts, productsData.categories);
      }
      if (locationsData.success) {
        applyDeliveryLocations(locationsData.locations);
      }
      if (settingsData.success) {
        applySiteSettings(settingsData);
      }
      window.__mangoCatalogImagesReady = true;
      window.dispatchEvent(new CustomEvent("mango-catalog-ready"));
    } catch (err) {
      console.warn("Using static catalog (API unavailable):", err.message);
      if (typeof hydrateCatalogImages === "function" && typeof PRODUCT_CATALOG !== "undefined") {
        hydrateCatalogImages(PRODUCT_CATALOG);
      }
      if (!window.MANGO_SETTINGS) {
        window.MANGO_SETTINGS = {
          freeShippingMin: 1999,
          shippingFee: 99,
          upiLink: window.MANGO_UPI_LINK || "https://razorpay.me/@akulayagna",
        };
      }
      if (!window.MANGO_COUPON_CODES) {
        window.MANGO_COUPON_CODES = ["FRESH150", "MANGO150", "FARM10"];
      }
      if (!window.MANGO_HERO_SLIDES) {
        window.MANGO_HERO_SLIDES = getDefaultHeroSlides();
      }
      if (!window.MANGO_CORP_SLIDES) {
        window.MANGO_CORP_SLIDES = getDefaultCorpSlides();
      }
      window.__mangoCatalogImagesReady = true;
      window.dispatchEvent(new CustomEvent("mango-catalog-ready"));
    }
  })();

  return _catalogReady;
}

function getDefaultHeroSlides() {
  return [
    {
      id: "hero-crate",
      image: "assets/hero-mango.jpg",
      title: "Farm-fresh crates",
      link: "#products",
      alt: "Fresh ripe mangoes in a wooden crate",
    },
    {
      id: "hero-bunch",
      image: "assets/mango-bunch.jpg",
      title: "Handpicked from farms",
      link: "#products",
      alt: "Bunch of ripe mangoes",
    },
    {
      id: "hero-sliced",
      image: "assets/mango-sliced.jpg",
      title: "Peak ripeness",
      link: "#products",
      alt: "Sliced mango showing golden flesh",
    },
    {
      id: "hero-gift",
      image: "assets/gifting-banner.jpg",
      title: "Gift boxes",
      link: "/corporate-gifting",
      alt: "Premium mango gift boxes",
    },
  ];
}

function getDefaultCorpSlides() {
  return [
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
}

function getHeroSlides() {
  const slides = window.MANGO_HERO_SLIDES;
  if (Array.isArray(slides) && slides.length) {
    return slides.filter((s) => s.page !== "corporate");
  }
  return getDefaultHeroSlides();
}

function getCorpSlides() {
  const slides = window.MANGO_CORP_SLIDES;
  if (Array.isArray(slides) && slides.length) {
    return slides.filter((s) => s.page !== "home");
  }
  return getDefaultCorpSlides();
}

function getShippingSettings() {
  return (
    window.MANGO_SETTINGS || {
      freeShippingMin: 1999,
      shippingFee: 99,
      upiLink: window.MANGO_UPI_LINK || "https://razorpay.me/@akulayagna",
    }
  );
}

function computeCouponDiscount(code, subtotal) {
  const normalized = String(code || "").trim().toUpperCase();
  if (!normalized) return 0;

  const coupons = window.MANGO_COUPONS || [];
  const match = coupons.find((c) => c.code.toUpperCase() === normalized);
  if (match) {
    if (match.minSubtotal && subtotal < match.minSubtotal) return 0;
    if (match.type === "percent") return Math.round(subtotal * (match.value / 100));
    return match.value;
  }

  if (normalized === "FRESH150" || normalized === "MANGO150") return 150;
  if (normalized === "FARM10") return Math.round(subtotal * 0.1);
  return 0;
}
