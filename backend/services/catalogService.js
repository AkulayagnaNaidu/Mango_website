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

function bannerPage(value) {
  if (value === 'corporate' || value === 'housing' || value === 'apartments') return value;
  return 'home';
}

function formatHeroSlide(row) {
  return {
    id: row.id,
    imageStored: row.image,
    image: resolveImageUrl(row.image),
    title: row.title || '',
    link: row.link || '',
    alt: row.alt || row.title || 'Banner image',
    page: bannerPage(row.page),
    active: row.active !== false,
    sortOrder: row.sort_order ?? 0,
  };
}

function formatGiftPackage(row) {
  const features = Array.isArray(row.features)
    ? row.features.map((f) => String(f).trim()).filter(Boolean)
    : [];
  return {
    id: row.id,
    name: row.name,
    price: row.price,
    features,
    featured: row.featured === true,
    productId: row.product_id || 'gift-box',
    active: row.active !== false,
    sortOrder: row.sort_order ?? 0,
  };
}

async function listHeroSlides({ includeInactive = false, page = 'home' } = {}) {
  const rows = await prisma.heroSlide.findMany({
    where: {
      ...(includeInactive ? {} : { active: true }),
      page: bannerPage(page),
    },
    orderBy: [{ sort_order: 'asc' }, { created_at: 'asc' }],
  });
  return rows.map(formatHeroSlide);
}

function audienceFallbackLink(id) {
  if (id === 'housing') return '/housing';
  if (id === 'apartments' || id === 'community') return '/apartments-community';
  return '/corporate-gifting';
}

function formatGiftAudience(row) {
  return {
    id: row.id,
    name: row.name,
    description: row.description || '',
    imageStored: row.image,
    image: resolveImageUrl(row.image),
    link: row.link || audienceFallbackLink(row.id),
    cta: row.cta || 'Enquire now',
    featured: row.featured === true,
    active: row.active !== false,
    sortOrder: row.sort_order ?? 0,
  };
}

async function listGiftAudiences({ includeInactive = false } = {}) {
  const rows = await prisma.giftAudience.findMany({
    where: includeInactive ? {} : { active: true },
    orderBy: [{ sort_order: 'asc' }, { name: 'asc' }],
  });
  return rows.map(formatGiftAudience);
}

function formatPageHero(row) {
  return {
    id: row.id,
    pill: row.pill || '',
    title: row.title || '',
    description: row.description || '',
    ctaLabel: row.cta_label || '',
    ctaLink: row.cta_link || '',
    cta2Label: row.cta2_label || '',
    cta2Link: row.cta2_link || '',
    shopTitle: row.shop_title || '',
    shopSubtitle: row.shop_subtitle || '',
  };
}

async function getPageHero(id) {
  const row = await prisma.pageHero.findUnique({ where: { id: String(id || '').trim() } });
  return row ? formatPageHero(row) : null;
}

async function listPageHeroes() {
  const rows = await prisma.pageHero.findMany({ orderBy: { id: 'asc' } });
  return rows.map(formatPageHero);
}

async function upsertPageHero(id, body = {}) {
  const key = String(id || '').trim();
  if (key !== 'housing' && key !== 'apartments' && key !== 'corporate') {
    throw new Error('Unknown page');
  }
  const data = {
    id: key,
    pill: body.pill ? String(body.pill).trim().slice(0, 80) : null,
    title: String(body.title || '').trim().slice(0, 180),
    description: body.description ? String(body.description).trim().slice(0, 400) : null,
    cta_label: body.ctaLabel ? String(body.ctaLabel).trim().slice(0, 80) : null,
    cta_link: body.ctaLink ? String(body.ctaLink).trim().slice(0, 255) : null,
    cta2_label: body.cta2Label ? String(body.cta2Label).trim().slice(0, 80) : null,
    cta2_link: body.cta2Link ? String(body.cta2Link).trim().slice(0, 255) : null,
    shop_title: body.shopTitle ? String(body.shopTitle).trim().slice(0, 120) : null,
    shop_subtitle: body.shopSubtitle ? String(body.shopSubtitle).trim().slice(0, 220) : null,
  };
  if (!data.title) throw new Error('Title is required');
  const row = await prisma.pageHero.upsert({
    where: { id: key },
    create: data,
    update: data,
  });
  return formatPageHero(row);
}

async function listGiftPackages({ includeInactive = false } = {}) {
  const rows = await prisma.giftPackage.findMany({
    where: includeInactive ? {} : { active: true },
    orderBy: [{ sort_order: 'asc' }, { name: 'asc' }],
  });
  return rows.map(formatGiftPackage);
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
  listHeroSlides,
  listGiftPackages,
  listGiftAudiences,
  getPageHero,
  listPageHeroes,
  upsertPageHero,
  formatHeroSlide,
  formatGiftPackage,
  formatGiftAudience,
  validateCouponCode,
  calculateCartTotals,
  formatProduct,
  formatLocation,
};
