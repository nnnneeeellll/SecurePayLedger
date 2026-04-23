/**
 * ============================================
 * SecurePay Ledger - Blockchain Routes
 * ============================================
 */

const express = require('express');
const router = express.Router();
const {
  getAuditLogs,
  getAuditLog,
  verifyTransaction,
  getBlockchainStats,
} = require('../controllers/blockchainController');
const { protect } = require('../middleware/authMiddleware');
const { authorize } = require('../middleware/roleMiddleware');

// All blockchain routes require authentication
router.use(protect);

// Stats endpoint
router.get('/stats', getBlockchainStats);

// Audit log endpoints
router.get('/audits', getAuditLogs);
router.get('/audits/:id', getAuditLog);

// Verify a transaction on-chain (admin only)
router.post('/verify/:transactionId', authorize('admin'), verifyTransaction);

module.exports = router;
