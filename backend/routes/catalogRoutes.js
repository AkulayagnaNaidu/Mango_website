const express = require('express');
const catalogController = require('../controllers/catalogController');

const router = express.Router();

router.get('/products', catalogController.getProducts);
router.get('/categories', catalogController.getCategories);
router.get('/products/:id', catalogController.getProduct);
router.get('/locations', catalogController.getLocations);
router.get('/settings', catalogController.getSettings);
router.get('/hero-slides', catalogController.getHeroSlides);
router.get('/corporate-slides', catalogController.getCorporateSlides);
router.get('/housing-slides', catalogController.getHousingSlides);
router.get('/apartments-slides', catalogController.getApartmentsSlides);
router.get('/page-heroes', catalogController.getPageHeroes);
router.get('/page-heroes/:id', catalogController.getPageHero);
router.get('/gift-packages', catalogController.getGiftPackages);
router.get('/gift-audiences', catalogController.getGiftAudiences);
router.post('/quotes', catalogController.createQuote);
router.post('/validate-coupon', catalogController.validateCoupon);

module.exports = router;
