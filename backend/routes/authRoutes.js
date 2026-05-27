const express = require('express');
const router = express.Router();

const {
  signup,
  login,
  getMe,
} = require('../controllers/authController');
const { listUserOrders, linkOrdersToUser } = require('../controllers/paymentController');

router.post('/signup', signup);
router.post('/login', login);
router.get('/me', getMe);
router.get('/my-orders', listUserOrders);
router.post('/my-orders', listUserOrders);
router.post('/link-orders', linkOrdersToUser);

module.exports = router;
