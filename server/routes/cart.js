const express = require('express');
const router = express.Router();
const { requireAuth } = require('../middleware/auth');
const { getCart, removeFromCart, updateQuantity, getCartSummary } = require('../models/cart');

router.use(requireAuth);

router.get('/', async (req, res) => {
  try {
    const summary = await getCartSummary(req.session.userId);
    res.json(summary);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Server error' });
  }
});

router.delete('/:id', async (req, res) => {
  try {
    await removeFromCart(req.params.id, req.session.userId);
    res.json({ success: true });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Server error' });
  }
});

router.put('/:id', async (req, res) => {
  try {
    const { quantity } = req.body;
    await updateQuantity(req.params.id, quantity, req.session.userId);
    res.json({ success: true });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Server error' });
  }
});

module.exports = router;