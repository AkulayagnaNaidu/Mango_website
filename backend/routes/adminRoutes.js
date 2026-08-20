const express = require('express');
const { adminAuth } = require('../middleware/adminAuth');
const { adminNoCache } = require('../middleware/adminNoCache');
const { upload } = require('../middleware/upload');
const adminAuthController = require('../controllers/adminAuthController');
const adminController = require('../controllers/adminController');

const router = express.Router();
router.use(adminNoCache);

/** Public — verify admin API is reachable (no auth). */
router.get('/health', (_req, res) => {
  res.json({ success: true, message: 'Admin API OK' });
});

router.post('/auth/login', adminAuthController.login);
router.get('/auth/me', adminAuth, adminAuthController.me);
router.post('/auth/refresh', adminAuth, adminAuthController.refresh);

router.get('/admins', adminAuth, adminAuthController.listAdmins);
router.post('/admins', adminAuth, adminAuthController.createAdmin);
router.delete('/admins/:id', adminAuth, adminAuthController.deleteAdmin);

router.get('/dashboard', adminAuth, adminController.getDashboard);
router.post('/upload', adminAuth, upload.single('image'), adminController.uploadImage);

router.get('/products', adminAuth, adminController.listProducts);
router.post('/products', adminAuth, adminController.upsertProduct);
router.put('/products/:id', adminAuth, adminController.upsertProduct);
router.delete('/products/:id', adminAuth, adminController.deleteProduct);

router.get('/coupons', adminAuth, adminController.listCoupons);
router.post('/coupons', adminAuth, adminController.upsertCoupon);
router.delete('/coupons/:id', adminAuth, adminController.deleteCoupon);

router.get('/locations', adminAuth, adminController.listLocations);
router.post('/locations', adminAuth, adminController.upsertLocation);
router.put('/locations/:id', adminAuth, adminController.upsertLocation);
router.delete('/locations/:id', adminAuth, adminController.deleteLocation);

router.get('/settings', adminAuth, adminController.getSettings);
router.put('/settings', adminAuth, adminController.updateSettings);

router.get('/hero-slides', adminAuth, adminController.listHeroSlides);
router.post('/hero-slides', adminAuth, adminController.upsertHeroSlide);
router.put('/hero-slides/:id', adminAuth, adminController.upsertHeroSlide);
router.delete('/hero-slides/:id', adminAuth, adminController.deleteHeroSlide);

router.get('/corporate-slides', adminAuth, adminController.listCorporateSlides);
router.post('/corporate-slides', adminAuth, adminController.upsertCorporateSlide);
router.put('/corporate-slides/:id', adminAuth, adminController.upsertCorporateSlide);
router.delete('/corporate-slides/:id', adminAuth, adminController.deleteCorporateSlide);

router.get('/housing-slides', adminAuth, adminController.listHousingSlides);
router.post('/housing-slides', adminAuth, adminController.upsertHousingSlide);
router.put('/housing-slides/:id', adminAuth, adminController.upsertHousingSlide);
router.delete('/housing-slides/:id', adminAuth, adminController.deleteHousingSlide);

router.get('/apartments-slides', adminAuth, adminController.listApartmentsSlides);
router.post('/apartments-slides', adminAuth, adminController.upsertApartmentsSlide);
router.put('/apartments-slides/:id', adminAuth, adminController.upsertApartmentsSlide);
router.delete('/apartments-slides/:id', adminAuth, adminController.deleteApartmentsSlide);

router.get('/page-heroes/:id', adminAuth, adminController.getPageHero);
router.put('/page-heroes/:id', adminAuth, adminController.upsertPageHero);

router.get('/gift-packages', adminAuth, adminController.listGiftPackages);
router.post('/gift-packages', adminAuth, adminController.upsertGiftPackage);
router.put('/gift-packages/:id', adminAuth, adminController.upsertGiftPackage);
router.delete('/gift-packages/:id', adminAuth, adminController.deleteGiftPackage);

router.get('/gift-audiences', adminAuth, adminController.listGiftAudiences);
router.post('/gift-audiences', adminAuth, adminController.upsertGiftAudience);
router.put('/gift-audiences/:id', adminAuth, adminController.upsertGiftAudience);
router.delete('/gift-audiences/:id', adminAuth, adminController.deleteGiftAudience);

router.get('/quotes', adminAuth, adminController.listQuotes);
router.patch('/quotes/:id/status', adminAuth, adminController.updateQuoteStatus);

router.get('/orders', adminAuth, adminController.listOrders);
router.patch('/orders/:id/status', adminAuth, adminController.updateOrderStatus);

/** Multer / upload errors → JSON (avoid HTML 500 pages). */
router.use((err, req, res, next) => {
  if (!err) return next();
  if (err.code === 'LIMIT_FILE_SIZE') {
    return res.status(400).json({ success: false, message: 'Image must be under 5 MB' });
  }
  if (err.message && /image files/i.test(err.message)) {
    return res.status(400).json({ success: false, message: err.message });
  }
  return res.status(500).json({ success: false, message: err.message || 'Upload failed' });
});

module.exports = router;
