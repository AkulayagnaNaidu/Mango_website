const express = require('express');
const catalogController = require('../controllers/catalogController');

const router = express.Router();

router.get('/products', catalogController.getProducts);
router.get('/categories', catalogController.getCategories);
router.get('/products/:id', catalogController.getProduct);
router.get('/locations', catalogController.getLocations);
router.get('/settings', catalogController.getSettings);
router.post('/validate-coupon', catalogController.validateCoupon);

module.exports = router;
