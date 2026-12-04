const express = require('express');
const router = express.Router();
const { requireAuth } = require('../middleware/auth');
const { getCartSummary, clearCart } = require('../models/cart');
const { saveTransaction } = require('../models/transaction');
const crypto = require('crypto');

router.use(requireAuth);

router.post('/', async (req, res) => {
  try {
    const summary = await getCartSummary(req.session.userId);
    if (summary.items.length === 0) {
      return res.status(400).json({ error: 'Cart is empty' });
    }
    const transactionId = crypto.randomUUID();
    await saveTransaction(transactionId, summary.totalPrice, summary.totalWeight, 'completed');
    await clearCart(req.session.userId);
    res.json({ success: true, transactionId, amount: summary.totalPrice });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Server error' });
  }
});

module.exports = router;