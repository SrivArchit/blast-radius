const analyticsService = require('../services/analyticsService');

// Thin controller: the C7 object is sent as is (unwrapped, like blast-radius).
async function summary(req, res) {
  res.status(200).json(await analyticsService.getSummary(req.userId));
}

module.exports = { summary };
