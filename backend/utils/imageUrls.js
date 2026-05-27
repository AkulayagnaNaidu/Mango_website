const { SEED_PRODUCTS } = require('../data/catalogSeed');

/** Default local storefront paths when DB has no image yet */
const LOCAL_FALLBACKS = Object.fromEntries(
  SEED_PRODUCTS.map((p) => [p.id, { image: p.image, gallery: p.gallery || [] }])
);

function apiPublicBase() {
  return (process.env.API_PUBLIC_URL || `http://localhost:${process.env.PORT || 5002}`).replace(
    /\/$/,
    ''
  );
}

function isRemoteUrl(value) {
  const v = String(value || '').trim();
  return /^https?:\/\//i.test(v) || v.includes('res.cloudinary.com');
}

function isLocalAssetPath(value) {
  const v = String(value || '').trim();
  return v.startsWith('assets/') || v.startsWith('/assets/');
}

/** Classify what is stored in the database */
function getImageKind(stored) {
  const raw = String(stored || '').trim();
  if (!raw) return 'empty';
  if (isRemoteUrl(raw) && raw.includes('res.cloudinary.com')) return 'cloudinary';
  if (isRemoteUrl(raw)) return 'remote';
  if (raw.startsWith('/uploads') || raw.startsWith('uploads/')) return 'upload';
  if (isLocalAssetPath(raw)) return 'local';
  return 'other';
}

/**
 * Resolve stored image for API / storefront display.
 * Cloudinary or HTTPS in DB → always use that (never local fallback).
 */
function resolveImageUrl(stored, productId) {
  const raw = String(stored || '').trim();

  if (isRemoteUrl(raw)) {
    if (/^https?:\/\//i.test(raw)) return raw;
    if (raw.startsWith('//')) return `https:${raw}`;
    return `https://${raw.replace(/^\/+/, '')}`;
  }

  if (raw.startsWith('/uploads') || raw.startsWith('uploads/')) {
    const path = raw.startsWith('/') ? raw : `/${raw}`;
    return `${apiPublicBase()}${path}`;
  }

  if (isLocalAssetPath(raw)) {
    return raw.replace(/^\//, '');
  }

  if (raw) return raw.replace(/^\//, '');

  return LOCAL_FALLBACKS[productId]?.image?.replace(/^\//, '') || '';
}

/**
 * Gallery: use DB lines when present. If empty but main image is Cloudinary/remote,
 * use main image only (do not fall back to local gallery).
 */
function resolveGalleryUrls(gallery, productId, storedMainImage) {
  const list = Array.isArray(gallery) ? gallery : [];
  if (list.length) {
    return list.map((item) => resolveImageUrl(item, productId)).filter(Boolean);
  }

  const mainStored = String(storedMainImage || '').trim();
  if (isRemoteUrl(mainStored)) {
    const main = resolveImageUrl(mainStored, productId);
    return main ? [main] : [];
  }

  return (LOCAL_FALLBACKS[productId]?.gallery || []).map((g) =>
    String(g).replace(/^\//, '')
  );
}

/** Normalize value before saving to database */
function normalizeImageInput(value, productId) {
  const trimmed = String(value || '').trim();
  if (!trimmed) return LOCAL_FALLBACKS[productId]?.image || '';

  if (trimmed.includes('res.cloudinary.com') && !/^https?:\/\//i.test(trimmed)) {
    return `https://${trimmed.replace(/^\/+/, '')}`;
  }
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (trimmed.startsWith('/uploads') || trimmed.startsWith('uploads/')) {
    return trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  }
  if (isLocalAssetPath(trimmed)) {
    return trimmed.replace(/^\//, '');
  }
  return trimmed;
}

function normalizeGalleryInput(gallery, productId) {
  if (!Array.isArray(gallery)) return LOCAL_FALLBACKS[productId]?.gallery || [];
  return gallery
    .map((line) => normalizeImageInput(String(line || '').trim(), productId))
    .filter(Boolean);
}

function isValidImageReference(value) {
  const v = String(value || '').trim();
  if (!v) return false;
  if (isRemoteUrl(v)) return true;
  if (v.startsWith('/uploads') || v.startsWith('uploads/')) return true;
  if (isLocalAssetPath(v)) return true;
  return false;
}

module.exports = {
  LOCAL_FALLBACKS,
  getImageKind,
  isRemoteUrl,
  isLocalAssetPath,
  resolveImageUrl,
  resolveGalleryUrls,
  normalizeImageInput,
  normalizeGalleryInput,
  isValidImageReference,
};
