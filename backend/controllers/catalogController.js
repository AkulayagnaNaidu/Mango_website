const catalogService = require('../services/catalogService');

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
    res.json({
      success: true,
      settings: {
        freeShippingMin: settings.free_shipping_min,
        shippingFee: settings.shipping_fee,
        topBanner: settings.top_banner,
        upiLink:
          process.env.RAZORPAY_UPI_LINK || 'https://razorpay.me/@akulayagna',
      },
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

exports.validateCoupon = async (req, res) => {
  try {
    const { code, subtotal = 0 } = req.body;
    const result = await catalogService.validateCouponCode(code, Number(subtotal));
    res.json({ success: true, ...result });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};
