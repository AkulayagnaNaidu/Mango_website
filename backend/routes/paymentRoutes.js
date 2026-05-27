const express = require('express');
const router = express.Router();

const {
  createOrder,
  verifyPayment,
  getOrder,
  listUserOrders,
} = require('../controllers/paymentController');

router.post('/create-order', createOrder);
router.post('/verify', verifyPayment);
router.get('/my-orders', listUserOrders);
router.get('/user/:userId/orders', listUserOrders);
router.get('/order/:id', getOrder);

module.exports = router;
