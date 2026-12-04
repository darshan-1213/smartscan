const express = require('express');
const router = express.Router();
const { requireAuth } = require('../middleware/auth');
const { getProductByBarcode } = require('../models/product');
const { addToCart } = require('../models/cart');

router.use(requireAuth);

router.post('/', async (req, res) => {
  try {
    const barcode = String(req.body?.barcode || '').trim();

    if (!barcode) {
      return res.status(400).json({ error: 'Barcode required' });
    }

    const product = await getProductByBarcode(barcode);

    if (!product) {
      return res.status(404).json({ error: 'Product not found for this barcode' });
    }

    await addToCart(product, req.session.userId);
    res.json({
      success: true,
      product: {
        name: product.name,
        price: product.price,
        weight: product.weight_grams,
        barcode: product.barcode
      }
    });
  } catch (error) {
    console.error('Scan route error:', error);
    res.status(500).json({ error: 'Server error while scanning barcode' });
  }
});

module.exports = router;
