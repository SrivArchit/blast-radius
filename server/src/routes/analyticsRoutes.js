const express = require('express');
const requireAuth = require('../middleware/requireAuth');
const analyticsController = require('../controllers/analyticsController');

const router = express.Router();

router.use(requireAuth);

router.get('/summary', analyticsController.summary);

module.exports = router;
