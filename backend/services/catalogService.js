const prisma = require('../db/prisma');
const { slugify } = require('../utils/slug');
const {
  getImageKind,
  resolveImageUrl,
  resolveGalleryUrls,
} = require('../utils/imageUrls');
const {
  normalizeWeights,
  getDefaultWeightIndex,
  getRetailPrice,
  getTierPricing,
} = require('../utils/productWeights');

let cache = { settings: null, coupons: null, at: 0 };
const CACHE_MS = 30_000;

function clearCatalogCache() {
  cache = { settings: null, coupons: null, at: 0 };
}

async function getSiteSettings() {
  if (cache.settings && Date.now() - cache.at < CACHE_MS) return cache.settings;
  let settings = await prisma.siteSettings.findUnique({ where: { id: 'default' } });
  if (!settings) {
    settings = await prisma.siteSettings.create({
      data: {
        id: 'default',
        free_shipping_min: 1999,
        shipping_fee: 99,
        top_banner: 'Fresh From Our Village To Your Home | Free Delivery on Orders Above ₹1999',
      },
    });
  }
  cache.settings = settings;
  cache.at = Date.now();
  return settings;
}

async function getActiveCoupons() {
  if (cache.coupons && Date.now() - cache.at < CACHE_MS) return cache.coupons;
  const now = new Date();
  const coupons = await prisma.coupon.findMany({
    where: {
      active: true,
      OR: [{ expires_at: null }, { expires_at: { gt: now } }],
    },
  });
  cache.coupons = coupons;
  cache.at = Date.now();
  return coupons;
}

function formatProduct(row) {
  const weights = normalizeWeights(row.weights);
  const defaultWeight = getDefaultWeightIndex(weights, row.default_weight ?? 0);
  const price = getRetailPrice(weights, defaultWeight, defaultWeight);
  const defaultTier = weights[defaultWeight];
  const tierPricing = getTierPricing(defaultTier, row.discount, row.original_price);
  const imageStored = row.image;
  const galleryStored = row.gallery;
  return {
    id: row.id,
    name: row.name,
    category: row.category,
    tag: row.tag,
    rating: row.rating,
    reviews: row.reviews,
    description: row.description,
    imageStored,
    galleryStored,
    imageType: getImageKind(imageStored),
    image: resolveImageUrl(imageStored, row.id),
    gallery: resolveGalleryUrls(galleryStored, row.id, imageStored),
    price,
    originalPrice: tierPricing.originalPrice ?? row.original_price,
    discount: tierPricing.discount ?? row.discount,
    weights,
    defaultWeight,
    piecesNote: row.pieces_note,
    origin: row.origin,
    season: row.season,
    shelfLife: row.shelf_life,
    storage: row.storage,
    certification: row.certification,
  };
}

function formatLocation(row) {
  return {
    id: row.id,
    city: row.city,
    state: row.state,
    country: row.country,
    region: row.region,
    group: row.group_name,
    pinLabel: row.pin_label,
  };
}

async function listProducts({ includeInactive = false, category = null } = {}) {
  const where = includeInactive ? {} : { active: true };
  if (category) {
    where.category = { equals: String(category).trim(), mode: 'insensitive' };
  }
  const rows = await prisma.product.findMany({
    where,
    orderBy: [{ sort_order: 'asc' }, { name: 'asc' }],
  });
  return rows.map(formatProduct);
}

async function listCategories({ includeInactive = false } = {}) {
  const rows = await prisma.product.findMany({
    where: includeInactive ? { category: { not: null } } : { active: true, category: { not: null } },
    select: { category: true },
    orderBy: { category: 'asc' },
  });
  const seen = new Set();
  const categories = [];
  for (const row of rows) {
    const c = row.category?.trim();
    if (!c) continue;
    const key = c.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    categories.push(c);
  }
  return categories;
}

async function getProductById(id, { includeInactive = false } = {}) {
  const raw = String(id || '').trim();
  if (!raw) return null;

  let row = await prisma.product.findUnique({ where: { id: raw } });
  if (!row) {
    const slug = slugify(raw);
    if (slug && slug !== raw) {
      row = await prisma.product.findUnique({ where: { id: slug } });
    }
  }
  if (!row) {
    const rows = await prisma.product.findMany({
      where: includeInactive ? {} : { active: true },
    });
    const lower = raw.toLowerCase();
    const slugTarget = slugify(raw);
    row =
      rows.find((r) => r.id.toLowerCase() === lower) ||
      rows.find((r) => slugify(r.id) === slugTarget) ||
      rows.find((r) => slugify(r.name) === slugTarget) ||
      null;
  }
  if (!row) return null;
  if (!row.active && !includeInactive) return null;
  return formatProduct(row);
}

async function listLocations({ includeInactive = false } = {}) {
  const rows = await prisma.deliveryLocation.findMany({
    where: includeInactive ? {} : { active: true },
    orderBy: [{ sort_order: 'asc' }, { city: 'asc' }],
  });
  return rows.map(formatLocation);
}

async function validateCouponCode(code, subtotal = 0) {
  const normalized = String(code || '').trim().toUpperCase();
  if (!normalized) {
    return { valid: false, message: 'Please enter a coupon code' };
  }

  const coupons = await getActiveCoupons();
  const match = coupons.find((c) => c.code.toUpperCase() === normalized);
  if (!match) {
    return { valid: false, message: 'Invalid coupon code' };
  }

  if (match.min_subtotal && subtotal < match.min_subtotal) {
    return {
      valid: false,
      message: `Minimum order ₹${match.min_subtotal} required for this coupon`,
    };
  }

  let discount = 0;
  if (match.type === 'fixed') discount = match.value;
  else if (match.type === 'percent') discount = Math.round(subtotal * (match.value / 100));

  return {
    valid: true,
    code: match.code,
    type: match.type,
    value: match.value,
    discount,
    message: `Coupon "${match.code}" applied`,
  };
}

async function calculateCartTotals(cart = [], coupon = '') {
  const settings = await getSiteSettings();
  const subtotal = cart.reduce(
    (sum, item) => sum + Number(item.unitPrice || 0) * Number(item.quantity || 0),
    0,
  );

  let discount = 0;
  const code = String(coupon || '').trim();
  if (code) {
    const result = await validateCouponCode(code, subtotal);
    if (result.valid) discount = result.discount;
  }

  const freeMin = settings.free_shipping_min ?? 1999;
  const fee = settings.shipping_fee ?? 99;
  const shipping = subtotal >= freeMin || subtotal === 0 ? 0 : fee;
  const total = Math.max(0, subtotal - discount + shipping);

  return {
    subtotal,
    discount,
    shipping,
    total,
    freeShippingMin: freeMin,
    shippingFee: fee,
  };
}

module.exports = {
  clearCatalogCache,
  getSiteSettings,
  getActiveCoupons,
  listProducts,
  listCategories,
  getProductById,
  listLocations,
  validateCouponCode,
  calculateCartTotals,
  formatProduct,
  formatLocation,
};
