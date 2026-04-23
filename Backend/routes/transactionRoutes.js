/**
 * ============================================
 * SecurePay Ledger - Transaction Routes
 * ============================================
 * 
 * Two-Step Payment Flow:
 *   POST /initiate-payment   → Create + hash + sign
 *   POST /confirm-payment    → Verify + fraud check + store
 * 
 * Read Endpoints:
 *   GET /                    → List user's transactions
 *   GET /:id                 → Get single transaction
 */

const express = require('express');
const router = express.Router();
const {
  initiatePayment,
  confirmPayment,
  getTransactions,
  getTransaction,
  depositMoney,
  exportTransactions,
} = require('../controllers/transactionController');
const { protect } = require('../middleware/authMiddleware');
const {
  initiatePaymentValidator,
  confirmPaymentValidator,
  depositValidator,
} = require('../utils/validators');

// All transaction routes require authentication
router.use(protect);

// ── Payment Flow ─────────────────────────────────────────
router.post('/initiate-payment', initiatePaymentValidator, initiatePayment);
router.post('/confirm-payment', confirmPaymentValidator, confirmPayment);
router.post('/deposit', depositValidator, depositMoney);

// ── Read Endpoints ───────────────────────────────────────
router.get('/', getTransactions);
router.get('/export', exportTransactions);
router.get('/:id', getTransaction);

module.exports = router;
