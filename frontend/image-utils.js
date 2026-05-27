/**
 * Storefront images: local assets until admin saves a Cloudinary URL in the database.
 * Live catalog from API always wins over stale cart paths.
 */
function getApiOrigin() {
  if (window.MANGO_API_ORIGIN) return window.MANGO_API_ORIGIN;
  const base = window.MANGO_API_BASE || `${window.location.origin}/vptmago/v1`;
  return base.replace(/\/vptmago\/v1\/?$/, "");
}

function isRemoteImageUrl(value) {
  const v = String(value || "").trim();
  return /^https?:\/\//i.test(v) || v.includes("res.cloudinary.com");
}

function isLocalAssetPath(value) {
  const v = String(value || "").trim();
  return v.startsWith("assets/") || v.startsWith("/assets/");
}

function getCatalogProduct(productId) {
  if (!productId || typeof PRODUCT_CATALOG === "undefined") return null;
  return PRODUCT_CATALOG[productId] || null;
}

function resolveProductImageUrl(path, productId) {
  const raw = String(path || "").trim();

  if (isRemoteImageUrl(raw)) {
    if (/^https?:\/\//i.test(raw)) return raw;
    if (raw.startsWith("//")) return `https:${raw}`;
    return `https://${raw.replace(/^\/+/, "")}`;
  }

  if (raw.startsWith("/uploads") || raw.startsWith("uploads/")) {
    const p = raw.startsWith("/") ? raw : `/${raw}`;
    return `${getApiOrigin()}${p}`;
  }

  if (isLocalAssetPath(raw)) {
    return raw.replace(/^\//, "");
  }

  if (raw) return raw.replace(/^\//, "");

  return "";
}

function resolveProductGalleryUrls(gallery, productId, mainImagePath) {
  const list = Array.isArray(gallery) ? gallery : [];
  if (list.length) {
    return list.map((src) => resolveProductImageUrl(src, productId)).filter(Boolean);
  }

  const main = String(mainImagePath || "").trim();
  if (isRemoteImageUrl(main)) {
    const resolved = resolveProductImageUrl(main, productId);
    return resolved ? [resolved] : [];
  }

  return [];
}

/**
 * Prefer current catalog image (from API/DB). Falls back to stored path only offline.
 */
function getProductDisplayImage(productId, fallbackPath) {
  const product = getCatalogProduct(productId);
  const source = product?.image || fallbackPath;
  const resolved = resolveProductImageUrl(source, productId);
  if (resolved) return resolved;
  if (productId && typeof PRODUCT_CATALOG !== "undefined") {
    const seed = PRODUCT_CATALOG[productId]?.image;
    if (seed) return resolveProductImageUrl(seed, productId);
  }
  return "";
}

function getProductDisplayGallery(productId, fallbackGallery, mainFallback) {
  const product = getCatalogProduct(productId);
  if (product?.gallery?.length) {
    return resolveProductGalleryUrls(product.gallery, productId, product.image);
  }
  if (fallbackGallery?.length) {
    return resolveProductGalleryUrls(fallbackGallery, productId, mainFallback);
  }
  const main = getProductDisplayImage(productId, mainFallback);
  return main ? [main] : [];
}

function hydrateCatalogImages(catalog) {
  if (!catalog || typeof catalog !== "object") return catalog;
  Object.values(catalog).forEach((p) => {
    if (!p?.id) return;
    const stored = p.imageStored != null ? p.imageStored : p.image;
    const useRemote =
      isRemoteImageUrl(stored) ||
      p.imageType === "cloudinary" ||
      p.imageType === "remote" ||
      p.imageType === "upload";

    p.image = useRemote
      ? resolveProductImageUrl(stored, p.id)
      : resolveProductImageUrl(p.image || stored, p.id);

    const galleryStored = p.galleryStored != null ? p.galleryStored : p.gallery;
    p.gallery = resolveProductGalleryUrls(galleryStored, p.id, stored);
    if (!p.gallery.length && p.image) {
      p.gallery = [p.image];
    }
  });
  return catalog;
}

function hydrateHomeProductImages(homeProducts) {
  if (!Array.isArray(homeProducts)) return homeProducts;
  return homeProducts.map((p) => ({
    ...p,
    image: getProductDisplayImage(p.id, p.image),
  }));
}

function onCatalogImagesReady(callback) {
  if (typeof callback !== "function") return;
  if (window.__mangoCatalogImagesReady) {
    callback();
    return;
  }
  window.addEventListener("mango-catalog-ready", () => callback(), { once: true });
}
