const catalogService = require('../services/catalogService');
const prisma = require('../db/prisma');

function buildHomeProducts(products) {
  return products.map((p) => {
    const w = p.weights[p.defaultWeight ?? 0] || p.weights[0];
    const label = w?.label || '5 kg';
    const price = w?.price ?? p.price;
    return {
      id: p.id,
      name: p.name,
      category: p.category || null,
      price: `From ₹${price.toLocaleString('en-IN')} (${label})`,
      tag: p.tag,
      image: p.image,
    };
  });
}

exports.getProducts = async (req, res) => {
  try {
    const category = req.query.category || null;
    const [products, categories] = await Promise.all([
      catalogService.listProducts({ category }),
      catalogService.listCategories(),
    ]);
    res.json({
      success: true,
      products,
      categories,
      catalog: Object.fromEntries(products.map((p) => [p.id, p])),
      homeProducts: buildHomeProducts(products),
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.getCategories = async (req, res) => {
  try {
    const categories = await catalogService.listCategories();
    res.json({ success: true, categories });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.getProduct = async (req, res) => {
  try {
    const product = await catalogService.getProductById(req.params.id);
    if (!product) {
      return res.status(404).json({ success: false, message: 'Product not found' });
    }
    res.json({ success: true, product });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.getLocations = async (req, res) => {
  try {
    const locations = await catalogService.listLocations();
    res.json({ success: true, locations });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.getSettings = async (req, res) => {
  try {
    const settings = await catalogService.getSiteSettings();
    const coupons = await catalogService.getActiveCoupons();
    const [heroSlides, corporateSlides, housingSlides, apartmentsSlides, giftPackages, giftAudiences, pageHeroes] = await Promise.all([
      catalogService.listHeroSlides({ page: 'home' }),
      catalogService.listHeroSlides({ page: 'corporate' }),
      catalogService.listHeroSlides({ page: 'housing' }),
      catalogService.listHeroSlides({ page: 'apartments' }),
      catalogService.listGiftPackages(),
      catalogService.listGiftAudiences(),
      catalogService.listPageHeroes(),
    ]);
    res.json({
      success: true,
      settings: {
        freeShippingMin: settings.free_shipping_min,
        shippingFee: settings.shipping_fee,
        topBanner: settings.top_banner,
        upiLink:
          process.env.RAZORPAY_UPI_LINK || 'https://razorpay.me/@akulayagna',
      },
      heroSlides,
      corporateSlides,
      housingSlides,
      apartmentsSlides,
      pageHeroes,
      giftPackages,
      giftAudiences,
      couponCodes: coupons.map((c) => c.code),
      coupons: coupons.map((c) => ({
        code: c.code,
        type: c.type,
        value: c.value,
        minSubtotal: c.min_subtotal,
      })),
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.getHeroSlides = async (req, res) => {
  try {
    const heroSlides = await catalogService.listHeroSlides({ page: 'home' });
    res.json({ success: true, heroSlides, page: 'home' });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.getCorporateSlides = async (req, res) => {
  try {
    const heroSlides = await catalogService.listHeroSlides({ page: 'corporate' });
    res.json({ success: true, heroSlides, page: 'corporate' });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.getHousingSlides = async (req, res) => {
  try {
    const heroSlides = await catalogService.listHeroSlides({ page: 'housing' });
    res.json({ success: true, heroSlides, page: 'housing' });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.getApartmentsSlides = async (req, res) => {
  try {
    const heroSlides = await catalogService.listHeroSlides({ page: 'apartments' });
    res.json({ success: true, heroSlides, page: 'apartments' });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.getPageHeroes = async (req, res) => {
  try {
    const heroes = await catalogService.listPageHeroes();
    res.json({ success: true, heroes });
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

exports.getGiftPackages = async (req, res) => {
  try {
    const packages = await catalogService.listGiftPackages();
    res.json({ success: true, packages });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.getGiftAudiences = async (req, res) => {
  try {
    const audiences = await catalogService.listGiftAudiences();
    res.json({ success: true, audiences });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

const QUOTE_SOURCES = ['apartments', 'community', 'housing', 'corporate'];

function clip(value, max) {
  return String(value || '').trim().slice(0, max);
}

function quotePhone(value) {
  return String(value || '')
    .replace(/\D/g, '')
    .replace(/^91/, '')
    .slice(-10);
}

function formatGiftQuote(row) {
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

exports.createQuote = async (req, res) => {
  try {
    const body = req.body || {};
    const sourceRaw = clip(body.source, 32).toLowerCase();
    const source = QUOTE_SOURCES.includes(sourceRaw) ? sourceRaw : 'apartments';
    const organization = clip(body.organization || body.company, 160);
    const contactName = clip(body.contactName || body.contact, 120);
    const email = clip(body.email, 255).toLowerCase();
    const phone = quotePhone(body.phone);
    const quantity = Number(body.quantity);
    const occasion = clip(body.occasion, 80) || null;
    const packageId = clip(body.packageId || body.package, 64) || null;
    const city = clip(body.city, 120) || null;
    const notes = clip(body.notes || body.requirements, 2000) || null;

    if (!organization) {
      return res.status(400).json({ success: false, message: 'Society or organisation name is required' });
    }
    if (!contactName) {
      return res.status(400).json({ success: false, message: 'Contact person is required' });
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ success: false, message: 'Valid email is required' });
    }
    if (!/^[6-9]\d{9}$/.test(phone)) {
      return res.status(400).json({ success: false, message: 'Enter a valid 10-digit mobile number' });
    }

    const id = `Q-${Date.now().toString(36).toUpperCase()}`;
    const created = await prisma.giftQuote.create({
      data: {
        id,
        source,
        organization,
        contact_name: contactName,
        email,
        phone,
        quantity: Number.isFinite(quantity) && quantity > 0 ? Math.round(quantity) : null,
        occasion,
        package_id: packageId,
        city,
        notes,
        status: 'new',
      },
    });

    res.status(201).json({ success: true, quote: formatGiftQuote(created) });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.validateCoupon = async (req, res) => {
  try {
    const { code, subtotal = 0 } = req.body;
    const result = await catalogService.validateCouponCode(code, Number(subtotal));
    res.json({ success: true, ...result });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};
