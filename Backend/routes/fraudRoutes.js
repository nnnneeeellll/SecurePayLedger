/**
 * ============================================
 * SecurePay Ledger - Fraud Routes
 * ============================================
 */

const express = require('express');
const router = express.Router();
const { getFraudAlerts, getFraudStats, updateFraudAlert } = require('../controllers/fraudController');
const { protect } = require('../middleware/authMiddleware');
const { authorize } = require('../middleware/roleMiddleware');
const { fraudStatusValidator } = require('../utils/validators');

// All fraud routes require authentication + admin role
router.use(protect);
router.use(authorize('admin'));

// Get fraud statistics (must be before /:id route)
router.get('/stats', getFraudStats);

// List fraud alerts with filters
router.get('/', getFraudAlerts);

// Update fraud alert status
router.put('/:id', fraudStatusValidator, updateFraudAlert);

module.exports = router;
