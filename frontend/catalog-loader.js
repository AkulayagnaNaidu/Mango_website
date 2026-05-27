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

  document.querySelectorAll(".top-banner").forEach((el) => {
    if (window.MANGO_SETTINGS.topBanner) el.textContent = window.MANGO_SETTINGS.topBanner;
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
      window.__mangoCatalogImagesReady = true;
      window.dispatchEvent(new CustomEvent("mango-catalog-ready"));
    }
  })();

  return _catalogReady;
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
