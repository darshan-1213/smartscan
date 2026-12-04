// Middleware version of weight verification
const { getCartSummary } = require('../models/cart');
const { getWeightReading } = require('../utils/weightSensor');

async function fraudCheckMiddleware(req, res, next) {
  try {
    const summary = await getCartSummary(req.session.userId);
    const measuredWeight = await getWeightReading();
    const expectedWeight = summary.totalWeight;
    
    const tolerance = expectedWeight * 0.05;
    const difference = Math.abs(expectedWeight - measuredWeight);
    const isMatch = difference <= tolerance;
    
    if (!isMatch && summary.items.length > 0) {
      return res.status(403).json({
        error: 'Fraud detected: Weight mismatch',
        expectedWeight,
        measuredWeight
      });
    }
    
    next();
  } catch (error) {
    next(error);
  }
}

module.exports = { fraudCheckMiddleware };