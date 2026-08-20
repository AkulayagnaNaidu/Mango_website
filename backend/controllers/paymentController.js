const crypto = require('crypto');
const Razorpay = require('razorpay');
const prisma = require('../db/prisma');
const { generateMangoOrderId } = require('../db/ids');
const { calculateCartTotals, rupeesToPaise } = require('../utils/pricing');
const {
  resolveUserIdForOrder,
  linkOrphanOrdersToUser,
  fetchOrdersByUserId,
  fetchOrdersByContact,
  findUserRecord,
} = require('../services/orderUserService');

function getRazorpay() {
  const keyId = String(process.env.RAZORPAY_KEY_ID || '').trim();
  const keySecret = String(process.env.RAZORPAY_KEY_SECRET || '').trim();
  if (!keyId || !keySecret) return null;
  if (/x{4,}|your_razorpay|changeme|placeholder/i.test(`${keyId}${keySecret}`)) {
    return null;
  }
  return new Razorpay({ key_id: keyId, key_secret: keySecret });
}

function formatInr(paise) {
  return `₹${(paise / 100).toLocaleString('en-IN')}`;
}

async function createOrderRecord({
  userId,
  amountPaise,
  paymentMethod,
  status,
  items,
  shipping,
  razorpayOrderId = null,
}) {
  const orderId = generateMangoOrderId();
  return prisma.order.create({
    data: {
      id: orderId,
      user_id: userId || null,
      amount_paise: amountPaise,
      currency: 'INR',
      status,
      payment_method: paymentMethod,
      razorpay_order_id: razorpayOrderId,
      items_json: items,
      shipping_json: shipping,
    },
  });
}

exports.createOrder = async (req, res) => {
  try {
    const {
      cart = [],
      coupon = '',
      userId,
      paymentMethod = 'card',
      shipping = {},
    } = req.body;

    if (!Array.isArray(cart) || cart.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Cart is empty',
      });
    }

    const resolvedUserId = await resolveUserIdForOrder(userId, shipping);
    const { total } = await calculateCartTotals(cart, coupon);
    if (total <= 0) {
      return res.status(400).json({
        success: false,
        message: 'Invalid order total',
      });
    }

    const amountPaise = rupeesToPaise(total);
    const method = String(paymentMethod).toLowerCase();

    if (method === 'cod') {
      const order = await createOrderRecord({
        userId: resolvedUserId,
        amountPaise,
        paymentMethod: 'cod',
        status: 'pending',
        items: cart,
        shipping,
      });

      return res.json({
        success: true,
        cod: true,
        order: {
          id: order.id,
          userId: order.user_id,
          amount: total,
          amountFormatted: formatInr(amountPaise),
          status: order.status,
        },
      });
    }

    if (method === 'upi') {
      const upiLink =
        process.env.RAZORPAY_UPI_LINK || 'https://razorpay.me/@akulayagna';
      const order = await createOrderRecord({
        userId: resolvedUserId,
        amountPaise,
        paymentMethod: 'upi',
        status: 'pending',
        items: cart,
        shipping,
      });

      return res.json({
        success: true,
        upi: true,
        upiLink,
        order: {
          id: order.id,
          userId: order.user_id,
          amount: total,
          amountFormatted: formatInr(amountPaise),
          status: order.status,
        },
      });
    }

    const razorpay = getRazorpay();
    if (!razorpay) {
      const order = await createOrderRecord({
        userId: resolvedUserId,
        amountPaise,
        paymentMethod: method === 'cod' ? 'cod' : method,
        status: 'pending',
        items: cart,
        shipping,
      });

      return res.json({
        success: true,
        pending: true,
        order: {
          id: order.id,
          userId: order.user_id,
          amount: total,
          amountFormatted: formatInr(amountPaise),
          status: order.status,
        },
      });
    }

    const razorpayOrder = await razorpay.orders.create({
      amount: amountPaise,
      currency: 'INR',
      receipt: `rcpt_${Date.now()}`,
      notes: {
        user_id: userId || 'guest',
        payment_method: method,
      },
    });

    const order = await createOrderRecord({
      userId: resolvedUserId,
      amountPaise,
      paymentMethod: method,
      status: 'pending',
      items: cart,
      shipping,
      razorpayOrderId: razorpayOrder.id,
    });

    res.json({
      success: true,
      cod: false,
      keyId: process.env.RAZORPAY_KEY_ID,
      razorpayOrderId: razorpayOrder.id,
      amount: amountPaise,
      currency: 'INR',
      order: {
        id: order.id,
        userId: order.user_id,
        amount: total,
        amountFormatted: formatInr(amountPaise),
      },
    });
  } catch (error) {
    console.error('Create order error:', error);
    res.status(500).json({
      success: false,
      message: error.message || 'Failed to create order',
      detail: error.message,
    });
  }
};

exports.verifyPayment = async (req, res) => {
  try {
    const {
      razorpay_order_id,
      razorpay_payment_id,
      razorpay_signature,
      orderId,
    } = req.body;

    if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
      return res.status(400).json({
        success: false,
        message: 'Missing Razorpay payment details',
      });
    }

    const keySecret = process.env.RAZORPAY_KEY_SECRET;
    if (!keySecret) {
      return res.status(503).json({
        success: false,
        message: 'Razorpay secret not configured',
      });
    }

    const body = `${razorpay_order_id}|${razorpay_payment_id}`;
    const expected = crypto
      .createHmac('sha256', keySecret)
      .update(body)
      .digest('hex');

    if (expected !== razorpay_signature) {
      return res.status(400).json({
        success: false,
        message: 'Payment verification failed — invalid signature',
      });
    }

    const order = await prisma.order.findFirst({
      where: orderId
        ? { id: orderId, razorpay_order_id }
        : { razorpay_order_id },
    });

    if (!order) {
      return res.status(404).json({
        success: false,
        message: 'Order not found',
      });
    }

    const updated = await prisma.order.update({
      where: { id: order.id },
      data: {
        status: 'confirmed',
        razorpay_payment_id,
        razorpay_signature,
      },
    });

    res.json({
      success: true,
      message: 'Payment verified',
      order: {
        id: updated.id,
        status: updated.status,
        amountFormatted: formatInr(updated.amount_paise),
      },
    });
  } catch (error) {
    console.error('Verify payment error:', error.message);
    res.status(500).json({
      success: false,
      message: 'Payment verification failed',
      detail: error.message,
    });
  }
};

function mapOrderRow(o) {
  return {
    id: o.id,
    userId: o.user_id,
    status: o.status,
    payment_method: o.payment_method,
    amountFormatted: formatInr(o.amount_paise),
    items: o.items_json,
    shipping: o.shipping_json,
    created_at: o.created_at,
    updated_at: o.updated_at,
  };
}

exports.listUserOrders = async (req, res) => {
  try {
    const userId =
      req.params.userId || req.query.userId || (req.body && req.body.userId);
    const phone = req.query.phone || (req.body && req.body.phone);
    const email = req.query.email || (req.body && req.body.email);

    if (!userId && !phone && !email) {
      return res.status(400).json({
        success: false,
        message: 'userId, phone, or email is required',
      });
    }

    const user = userId ? await findUserRecord(userId) : null;
    if (user) {
      await linkOrphanOrdersToUser(user.id, phone, email);
    }

    const byUser = user ? await fetchOrdersByUserId(user.id) : [];
    const byContact = await fetchOrdersByContact(
      phone || user?.mobile_number,
      email || user?.email,
    );

    const seen = new Set();
    const orders = [];
    for (const row of [...byUser, ...byContact]) {
      if (!row?.id || seen.has(row.id)) continue;
      seen.add(row.id);
      orders.push(row);
    }
    orders.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));

    res.json({
      success: true,
      userId: user?.id || null,
      orders: orders.map(mapOrderRow),
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.linkOrdersToUser = async (req, res) => {
  try {
    const userId = req.body.userId || req.query.userId;
    const phone = req.body.phone || req.query.phone;
    const email = req.body.email || req.query.email;

    if (!userId) {
      return res.status(400).json({ success: false, message: 'userId is required' });
    }

    const user = await findUserRecord(userId);
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }

    const linked = await linkOrphanOrdersToUser(user.id, phone, email);
    res.json({
      success: true,
      userId: user.id,
      linkedCount: linked,
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.getOrder = async (req, res) => {
  try {
    const { id } = req.params;
    const order = await prisma.order.findUnique({ where: { id } });
    if (!order) {
      return res.status(404).json({ success: false, message: 'Order not found' });
    }
    res.json({
      success: true,
      order: {
        id: order.id,
        status: order.status,
        payment_method: order.payment_method,
        amountFormatted: formatInr(order.amount_paise),
        items: order.items_json,
        shipping: order.shipping_json,
        created_at: order.created_at,
      },
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};
