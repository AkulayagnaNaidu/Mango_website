const prisma = require('../db/prisma');
const catalogService = require('../services/catalogService');
const { clearCatalogCache, formatProduct, formatLocation } = require('../services/catalogService');
const {
  normalizeImageInput,
  normalizeGalleryInput,
  isValidImageReference,
} = require('../utils/imageUrls');
const { slugify, isValidProductSlug } = require('../utils/slug');
const { formatHeroSlide, formatGiftPackage, formatGiftAudience } = require('../services/catalogService');

function formatInr(paise) {
  return `₹${(paise / 100).toLocaleString('en-IN')}`;
}

function startOfToday() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}

exports.getDashboard = async (req, res) => {
  try {
    const todayStart = startOfToday();
    const [
      productCount,
      locationCount,
      couponCount,
      orderCount,
      todayOrderCount,
      pendingOrderCount,
      newQuoteCount,
      revenueAgg,
      todayRevenueAgg,
    ] = await Promise.all([
      prisma.product.count(),
      prisma.deliveryLocation.count(),
      prisma.coupon.count({ where: { active: true } }),
      prisma.order.count(),
      prisma.order.count({ where: { created_at: { gte: todayStart } } }),
      prisma.order.count({
        where: {
          status: { in: ['pending', 'cod_pending', 'created', 'paid', 'confirmed'] },
        },
      }),
      prisma.giftQuote.count({ where: { status: 'new' } }),
      prisma.order.aggregate({
        _sum: { amount_paise: true },
        where: { status: { not: 'cancelled' } },
      }),
      prisma.order.aggregate({
        _sum: { amount_paise: true },
        where: {
          created_at: { gte: todayStart },
          status: { not: 'cancelled' },
        },
      }),
    ]);
    const settings = await catalogService.getSiteSettings();
    const totalRevenuePaise = revenueAgg._sum.amount_paise || 0;
    const todayRevenuePaise = todayRevenueAgg._sum.amount_paise || 0;
    res.json({
      success: true,
      admin: req.admin,
      stats: {
        productCount,
        locationCount,
        couponCount,
        orderCount,
        todayOrderCount,
        pendingOrderCount,
        newQuoteCount,
        totalRevenueFormatted: formatInr(totalRevenuePaise),
        todayRevenueFormatted: formatInr(todayRevenuePaise),
      },
      settings: {
        freeShippingMin: settings.free_shipping_min,
        shippingFee: settings.shipping_fee,
        topBanner: settings.top_banner,
      },
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.uploadImage = (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ success: false, message: 'No image file uploaded' });
    }
    const publicPath = `/uploads/products/${req.file.filename}`;
    const base = process.env.API_PUBLIC_URL || `http://localhost:${process.env.PORT || 5002}`;
    res.json({
      success: true,
      path: publicPath,
      url: `${base}${publicPath}`,
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.listProducts = async (req, res) => {
  try {
    const rows = await prisma.product.findMany({
      orderBy: [{ sort_order: 'asc' }, { name: 'asc' }],
    });
    res.json({
      success: true,
      products: rows.map((row) => ({ ...formatProduct(row), active: row.active, sortOrder: row.sort_order })),
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.upsertProduct = async (req, res) => {
  try {
    const body = req.body;
    const rawId = String(body.id || req.params.id || '').trim();
    const id = slugify(rawId || body.name || '');
    if (!id) return res.status(400).json({ success: false, message: 'Product id is required' });
    if (!isValidProductSlug(id)) {
      return res.status(400).json({
        success: false,
        message: 'Product id must use lowercase letters, numbers, and hyphens only (e.g. chinna-rasalu)',
      });
    }

    const image = normalizeImageInput(body.image, id);
    const gallery = normalizeGalleryInput(body.gallery, id);
    if (!isValidImageReference(image)) {
      return res.status(400).json({
        success: false,
        message:
          'Invalid image. Use a Cloudinary HTTPS URL, assets/… path, or upload an image.',
      });
    }

    const data = {
      id,
      name: body.name,
      category: body.category ? String(body.category).trim() : null,
      tag: body.tag || null,
      rating: Number(body.rating) || 4.5,
      reviews: Number(body.reviews) || 0,
      description: body.description || null,
      image,
      gallery,
      original_price: body.originalPrice != null ? Number(body.originalPrice) : null,
      discount: body.discount != null ? Number(body.discount) : null,
      weights: body.weights || [],
      default_weight: Number(body.defaultWeight) || 0,
      pieces_note: body.piecesNote || null,
      origin: body.origin || null,
      season: body.season || null,
      shelf_life: body.shelfLife || null,
      storage: body.storage || null,
      certification: body.certification || null,
      active: body.active !== false,
      sort_order: Number(body.sortOrder) || 0,
    };

    const row = await prisma.product.upsert({
      where: { id },
      create: data,
      update: data,
    });
    clearCatalogCache();
    res.json({ success: true, product: formatProduct(row) });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.deleteProduct = async (req, res) => {
  try {
    await prisma.product.delete({ where: { id: req.params.id } });
    clearCatalogCache();
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.listCoupons = async (req, res) => {
  try {
    const coupons = await prisma.coupon.findMany({ orderBy: { code: 'asc' } });
    res.json({ success: true, coupons });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.upsertCoupon = async (req, res) => {
  try {
    const code = String(req.body.code || '').trim().toUpperCase();
    if (!code) return res.status(400).json({ success: false, message: 'Coupon code required' });

    const data = {
      code,
      type: req.body.type === 'percent' ? 'percent' : 'fixed',
      value: Number(req.body.value) || 0,
      min_subtotal: req.body.minSubtotal != null ? Number(req.body.minSubtotal) : null,
      active: req.body.active !== false,
      expires_at: req.body.expiresAt ? new Date(req.body.expiresAt) : null,
    };

    const row = await prisma.coupon.upsert({
      where: { code },
      create: data,
      update: data,
    });
    clearCatalogCache();
    res.json({ success: true, coupon: row });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.deleteCoupon = async (req, res) => {
  try {
    await prisma.coupon.delete({ where: { id: req.params.id } });
    clearCatalogCache();
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.listLocations = async (req, res) => {
  try {
    const rows = await prisma.deliveryLocation.findMany({
      orderBy: [{ sort_order: 'asc' }, { city: 'asc' }],
    });
    res.json({ success: true, locations: rows.map(formatLocation) });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.upsertLocation = async (req, res) => {
  try {
    const id = String(req.body.id || req.params.id || '').trim();
    if (!id) return res.status(400).json({ success: false, message: 'Location id required' });

    const data = {
      id,
      city: req.body.city,
      state: req.body.state,
      country: req.body.country,
      region: req.body.region || 'india',
      group_name: req.body.group || req.body.group_name,
      pin_label: req.body.pinLabel || null,
      active: req.body.active !== false,
      sort_order: Number(req.body.sortOrder) || 0,
    };

    const row = await prisma.deliveryLocation.upsert({
      where: { id },
      create: data,
      update: data,
    });
    clearCatalogCache();
    res.json({ success: true, location: formatLocation(row) });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.deleteLocation = async (req, res) => {
  try {
    await prisma.deliveryLocation.delete({ where: { id: req.params.id } });
    clearCatalogCache();
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.getSettings = async (req, res) => {
  try {
    const settings = await catalogService.getSiteSettings();
    res.json({
      success: true,
      settings: {
        freeShippingMin: settings.free_shipping_min,
        shippingFee: settings.shipping_fee,
        topBanner: settings.top_banner,
      },
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.updateSettings = async (req, res) => {
  try {
    const row = await prisma.siteSettings.upsert({
      where: { id: 'default' },
      create: {
        id: 'default',
        free_shipping_min: Number(req.body.freeShippingMin) || 1999,
        shipping_fee: Number(req.body.shippingFee) || 99,
        top_banner: req.body.topBanner || null,
      },
      update: {
        free_shipping_min: Number(req.body.freeShippingMin) || 1999,
        shipping_fee: Number(req.body.shippingFee) || 99,
        top_banner: req.body.topBanner || null,
      },
    });
    clearCatalogCache();
    res.json({
      success: true,
      settings: {
        freeShippingMin: row.free_shipping_min,
        shippingFee: row.shipping_fee,
        topBanner: row.top_banner,
      },
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.listHeroSlides = async (req, res) => {
  try {
    const rows = await prisma.heroSlide.findMany({
      where: { page: 'home' },
      orderBy: [{ sort_order: 'asc' }, { created_at: 'asc' }],
    });
    res.json({
      success: true,
      page: 'home',
      slides: rows.map((row) => formatHeroSlide(row)),
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.listCorporateSlides = async (req, res) => {
  try {
    const rows = await prisma.heroSlide.findMany({
      where: { page: 'corporate' },
      orderBy: [{ sort_order: 'asc' }, { created_at: 'asc' }],
    });
    res.json({
      success: true,
      page: 'corporate',
      slides: rows.map((row) => formatHeroSlide(row)),
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.listHousingSlides = async (req, res) => {
  try {
    const rows = await prisma.heroSlide.findMany({
      where: { page: 'housing' },
      orderBy: [{ sort_order: 'asc' }, { created_at: 'asc' }],
    });
    res.json({
      success: true,
      page: 'housing',
      slides: rows.map((row) => formatHeroSlide(row)),
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.listApartmentsSlides = async (req, res) => {
  try {
    const rows = await prisma.heroSlide.findMany({
      where: { page: 'apartments' },
      orderBy: [{ sort_order: 'asc' }, { created_at: 'asc' }],
    });
    res.json({
      success: true,
      page: 'apartments',
      slides: rows.map((row) => formatHeroSlide(row)),
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.upsertHeroSlide = async (req, res) => {
  try {
    const body = req.body || {};
    const forcedPage = ['corporate', 'housing', 'apartments'].includes(req.bannerPage)
      ? req.bannerPage
      : 'home';
    const rawId = String(body.id || req.params.id || '').trim();
    const prefix =
      forcedPage === 'corporate' ? 'corp' : forcedPage === 'housing' ? 'housing' : forcedPage === 'apartments' ? 'apt' : 'hero';
    const id = rawId ? slugify(rawId) || rawId : `${prefix}-${Date.now()}`;
    const image = normalizeImageInput(body.image, id);
    if (!isValidImageReference(image)) {
      return res.status(400).json({
        success: false,
        message: 'Upload an image or paste a valid image URL.',
      });
    }

    const data = {
      id,
      image,
      title: body.title ? String(body.title).trim() : null,
      link: body.link ? String(body.link).trim() : null,
      alt: body.alt ? String(body.alt).trim() : body.title || null,
      page: forcedPage,
      active: body.active !== false && body.active !== 'false',
      sort_order: Number(body.sortOrder ?? body.sort_order) || 0,
    };

    const existing = await prisma.heroSlide.findUnique({ where: { id } });
    if (existing && existing.page && existing.page !== forcedPage) {
      return res.status(409).json({
        success: false,
        message: 'This image belongs to another banner section. Add a new image under the matching banners tab.',
      });
    }

    const row = await prisma.heroSlide.upsert({
      where: { id },
      create: data,
      update: data,
    });
    clearCatalogCache();
    res.json({ success: true, slide: formatHeroSlide(row) });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.upsertCorporateSlide = async (req, res) => {
  req.bannerPage = 'corporate';
  return exports.upsertHeroSlide(req, res);
};

exports.upsertHousingSlide = async (req, res) => {
  req.bannerPage = 'housing';
  return exports.upsertHeroSlide(req, res);
};

exports.upsertApartmentsSlide = async (req, res) => {
  req.bannerPage = 'apartments';
  return exports.upsertHeroSlide(req, res);
};

exports.deleteHeroSlide = async (req, res) => {
  try {
    await prisma.heroSlide.delete({ where: { id: req.params.id } });
    clearCatalogCache();
    res.json({ success: true });
  } catch (error) {
    if (error.code === 'P2025') {
      return res.status(404).json({ success: false, message: 'Banner not found' });
    }
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.deleteCorporateSlide = async (req, res) => {
  try {
    const row = await prisma.heroSlide.findUnique({ where: { id: req.params.id } });
    if (!row || row.page !== 'corporate') {
      return res.status(404).json({ success: false, message: 'Corporate banner not found' });
    }
    await prisma.heroSlide.delete({ where: { id: req.params.id } });
    clearCatalogCache();
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.deleteHousingSlide = async (req, res) => {
  try {
    const row = await prisma.heroSlide.findUnique({ where: { id: req.params.id } });
    if (!row || row.page !== 'housing') {
      return res.status(404).json({ success: false, message: 'Housing banner not found' });
    }
    await prisma.heroSlide.delete({ where: { id: req.params.id } });
    clearCatalogCache();
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.deleteApartmentsSlide = async (req, res) => {
  try {
    const row = await prisma.heroSlide.findUnique({ where: { id: req.params.id } });
    if (!row || row.page !== 'apartments') {
      return res.status(404).json({ success: false, message: 'Apartments banner not found' });
    }
    await prisma.heroSlide.delete({ where: { id: req.params.id } });
    clearCatalogCache();
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.getPageHero = async (req, res) => {
  try {
    const hero = await catalogService.getPageHero(req.params.id);
    if (!hero) return res.status(404).json({ success: false, message: 'Page copy not found' });
    res.json({ success: true, hero });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.upsertPageHero = async (req, res) => {
  try {
    const hero = await catalogService.upsertPageHero(req.params.id, req.body || {});
    clearCatalogCache();
    res.json({ success: true, hero });
  } catch (error) {
    res.status(400).json({ success: false, message: error.message });
  }
};

function parseFeatureList(raw) {
  if (Array.isArray(raw)) {
    return raw.map((f) => String(f).trim()).filter(Boolean);
  }
  return String(raw || '')
    .split('\n')
    .map((f) => f.trim())
    .filter(Boolean);
}

exports.listGiftPackages = async (req, res) => {
  try {
    const rows = await prisma.giftPackage.findMany({
      orderBy: [{ sort_order: 'asc' }, { name: 'asc' }],
    });
    res.json({ success: true, packages: rows.map(formatGiftPackage) });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.upsertGiftPackage = async (req, res) => {
  try {
    const body = req.body || {};
    const rawId = String(body.id || req.params.id || '').trim();
    const id = slugify(rawId || body.name || '') || `pkg-${Date.now()}`;
    const name = String(body.name || '').trim();
    const price = Number(body.price);
    const features = parseFeatureList(body.features);
    if (!name) return res.status(400).json({ success: false, message: 'Package name is required' });
    if (!Number.isFinite(price) || price < 0) {
      return res.status(400).json({ success: false, message: 'Enter a valid price' });
    }
    if (!features.length) {
      return res.status(400).json({ success: false, message: 'Add at least one feature (one per line)' });
    }

    const data = {
      id,
      name,
      price: Math.round(price),
      features,
      featured: body.featured === true || body.featured === 'on' || body.featured === 'true',
      product_id: body.productId ? String(body.productId).trim() : 'gift-box',
      active: body.active !== false && body.active !== 'false',
      sort_order: Number(body.sortOrder ?? body.sort_order) || 0,
    };

    const row = await prisma.giftPackage.upsert({
      where: { id },
      create: data,
      update: data,
    });
    clearCatalogCache();
    res.json({ success: true, package: formatGiftPackage(row) });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.deleteGiftPackage = async (req, res) => {
  try {
    await prisma.giftPackage.delete({ where: { id: req.params.id } });
    clearCatalogCache();
    res.json({ success: true });
  } catch (error) {
    if (error.code === 'P2025') {
      return res.status(404).json({ success: false, message: 'Package not found' });
    }
    res.status(500).json({ success: false, message: error.message });
  }
};

function audienceDefaultLink(id) {
  if (id === 'housing') return '/housing';
  if (id === 'apartments' || id === 'community') return '/apartments-community';
  return '/corporate-gifting';
}

exports.listGiftAudiences = async (req, res) => {
  try {
    const rows = await prisma.giftAudience.findMany({
      orderBy: [{ sort_order: 'asc' }, { name: 'asc' }],
    });
    res.json({ success: true, audiences: rows.map(formatGiftAudience) });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.upsertGiftAudience = async (req, res) => {
  try {
    const body = req.body || {};
    const rawId = String(body.id || req.params.id || '').trim();
    const id = slugify(rawId || body.name || '') || `aud-${Date.now()}`;
    const name = String(body.name || '').trim();
    const image = normalizeImageInput(body.image, id);
    if (!name) return res.status(400).json({ success: false, message: 'Name is required' });
    if (!isValidImageReference(image)) {
      return res.status(400).json({
        success: false,
        message: 'Upload an image or paste a valid image URL.',
      });
    }

    const data = {
      id,
      name,
      description: body.description ? String(body.description).trim() : null,
      image,
      link: body.link ? String(body.link).trim() : audienceDefaultLink(id),
      cta: body.cta ? String(body.cta).trim() : 'Enquire now',
      featured: body.featured === true || body.featured === 'on' || body.featured === 'true',
      active: body.active !== false && body.active !== 'false',
      sort_order: Number(body.sortOrder ?? body.sort_order) || 0,
    };

    const row = await prisma.giftAudience.upsert({
      where: { id },
      create: data,
      update: data,
    });
    clearCatalogCache();
    res.json({ success: true, audience: formatGiftAudience(row) });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.deleteGiftAudience = async (req, res) => {
  try {
    await prisma.giftAudience.delete({ where: { id: req.params.id } });
    clearCatalogCache();
    res.json({ success: true });
  } catch (error) {
    if (error.code === 'P2025') {
      return res.status(404).json({ success: false, message: 'Audience not found' });
    }
    res.status(500).json({ success: false, message: error.message });
  }
};

const QUOTE_STATUSES = ['new', 'contacted', 'closed'];

function formatAdminQuote(row) {
  return {
    id: row.id,
    source: row.source,
    organization: row.organization,
    contactName: row.contact_name,
    email: row.email,
    phone: row.phone,
    quantity: row.quantity,
    occasion: row.occasion,
    packageId: row.package_id,
    city: row.city,
    notes: row.notes,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

exports.listQuotes = async (req, res) => {
  try {
    const limit = Math.min(Number(req.query.limit) || 80, 200);
    const rows = await prisma.giftQuote.findMany({
      orderBy: { created_at: 'desc' },
      take: limit,
    });
    res.json({
      success: true,
      statuses: QUOTE_STATUSES,
      quotes: rows.map(formatAdminQuote),
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.updateQuoteStatus = async (req, res) => {
  try {
    const status = String(req.body.status || '').trim().toLowerCase();
    if (!QUOTE_STATUSES.includes(status)) {
      return res.status(400).json({
        success: false,
        message: `Invalid status. Use: ${QUOTE_STATUSES.join(', ')}`,
      });
    }
    const row = await prisma.giftQuote.update({
      where: { id: req.params.id },
      data: { status },
    });
    res.json({ success: true, quote: formatAdminQuote(row) });
  } catch (error) {
    if (error.code === 'P2025') {
      return res.status(404).json({ success: false, message: 'Quote not found' });
    }
    res.status(500).json({ success: false, message: error.message });
  }
};

const ORDER_STATUSES = [
  'pending',
  'confirmed',
  'packed',
  'out_for_delivery',
  'delivered',
  'cancelled',
  // legacy values still valid for older orders
  'cod_pending',
  'created',
  'paid',
];

exports.listOrders = async (req, res) => {
  try {
    const limit = Math.min(Number(req.query.limit) || 200, 500);
    const orders = await prisma.order.findMany({
      orderBy: { created_at: 'desc' },
      take: limit,
      include: { user: { select: { name: true, email: true, mobile_number: true } } },
    });
    res.json({
      success: true,
      statuses: ORDER_STATUSES,
      orders: orders.map((o) => ({
        id: o.id,
        status: o.status,
        payment_method: o.payment_method,
        amountFormatted: formatInr(o.amount_paise),
        amountPaise: o.amount_paise,
        items: o.items_json,
        shipping: o.shipping_json,
        user: o.user,
        created_at: o.created_at,
        updated_at: o.updated_at,
      })),
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.updateOrderStatus = async (req, res) => {
  try {
    const { id } = req.params;
    const status = String(req.body.status || '').trim().toLowerCase();

    if (!ORDER_STATUSES.includes(status)) {
      return res.status(400).json({
        success: false,
        message: `Invalid status. Use: ${ORDER_STATUSES.join(', ')}`,
      });
    }

    const order = await prisma.order.update({
      where: { id },
      data: { status },
    });

    res.json({
      success: true,
      message: 'Order status updated',
      order: {
        id: order.id,
        status: order.status,
        amountFormatted: formatInr(order.amount_paise),
        updated_at: order.updated_at,
      },
    });
  } catch (error) {
    if (error.code === 'P2025') {
      return res.status(404).json({ success: false, message: 'Order not found' });
    }
    res.status(500).json({ success: false, message: error.message });
  }
};
