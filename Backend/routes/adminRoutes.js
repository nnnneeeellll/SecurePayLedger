/**
 * ============================================
 * SecurePay Ledger - Admin Routes
 * ============================================
 * Internal routes for platform administrators to manage
 * system-wide policies and transaction disputes.
 */

const express = require('express');
const router = express.Router();
const { approveTransaction, rejectTransaction, getAdminAnalytics } = require('../controllers/transactionAdminController');
const { protect, authorize } = require('../middleware/authMiddleware');

// All routes here are restricted to Administrators
router.use(protect);
router.use(authorize('admin'));

/**
 * @route   GET /api/v1/admin/analytics
 * @desc    Get system analytics
 */
router.get('/analytics', getAdminAnalytics);

/**
 * @route   POST /api/v1/admin/transaction/:id/approve
 * @desc    Resolve a flagged transaction by approving it
 */
router.post('/transaction/:id/approve', approveTransaction);

/**
 * @route   POST /api/v1/admin/transaction/:id/reject
 * @desc    Resolve a flagged transaction by rejecting it
 */
router.post('/transaction/:id/reject', rejectTransaction);

module.exports = router;
