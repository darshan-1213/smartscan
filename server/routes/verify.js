const express = require('express');
const router = express.Router();
const { requireAuth } = require('../middleware/auth');
const { getCartSummary } = require('../models/cart');
const { getWeightReading, tareScale, getSensorStatus } = require('../utils/weightsensor');

router.use(requireAuth);

// POST /api/verify - Verify basket weight against cart
router.post('/', async (req, res) => {
  try {
    const summary = await getCartSummary(req.session.userId);
    if (summary.items.length === 0) {
      return res.status(400).json({ error: 'No items in cart' });
    }

    const expectedWeight = summary.totalWeight;
    let measuredWeight;

    try {
      const reading = await getWeightReading();
      measuredWeight = reading.weight_grams;
    } catch (sensorErr) {
      return res.status(503).json({
        error: 'Weight sensor not available. Make sure ESP32 is powered on and connected to WiFi.',
        details: sensorErr.message
      });
    }

    // 10% tolerance (accounts for packaging, sensor variance)
    const tolerance = expectedWeight * 0.10;
    const difference = Math.abs(expectedWeight - measuredWeight);
    const isMatch = difference <= tolerance;

    if (!isMatch) {
      return res.json({
        verified: false,
        message: 'Weight mismatch detected! Expected ' + expectedWeight + 'g but measured ' + measuredWeight + 'g. Please check your items.',
        expectedWeight,
        measuredWeight,
        difference: Math.round(difference)
      });
    }

    res.json({
      verified: true,
      message: 'Weight verified successfully! Proceed to payment.',
      expectedWeight,
      measuredWeight,
      totalAmount: summary.totalPrice
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Server error' });
  }
});

// POST /api/verify/tare - Zero the scale
router.post('/tare', async (req, res) => {
  try {
    const result = await tareScale();
    res.json({ success: true, message: 'Scale tared to zero', ...result });
  } catch (err) {
    res.status(503).json({ error: 'Could not tare scale', details: err.message });
  }
});

// GET /api/verify/sensor-status - Check ESP32 connection
router.get('/sensor-status', async (req, res) => {
  try {
    const status = await getSensorStatus();
    res.json(status);
  } catch (err) {
    res.json({ connected: false, error: err.message });
  }
});

// GET /api/verify/live-weight - Get current weight reading
router.get('/live-weight', async (req, res) => {
  try {
    const reading = await getWeightReading();
    res.json(reading);
  } catch (err) {
    res.status(503).json({ error: 'Sensor unavailable', details: err.message });
  }
});

module.exports = router;
