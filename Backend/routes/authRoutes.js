/**
 * ============================================
 * SecurePay Ledger - Auth Routes
 * ============================================
 */

const express = require('express');
const router = express.Router();
const { register, login, getMe, updateProfile, changePassword, deposit } = require('../controllers/authController');
const { protect } = require('../middleware/authMiddleware');
const {
  registerValidator,
  loginValidator,
  profileValidator,
  passwordValidator,
  depositValidator,
} = require('../utils/validators');

// Public routes (no authentication required)
router.post('/register', registerValidator, register);
router.post('/login', loginValidator, login);

// Protected routes (requires valid JWT token)
router.get('/me', protect, getMe);
router.put('/profile', protect, profileValidator, updateProfile);
router.put('/password', protect, passwordValidator, changePassword);
router.post('/deposit', protect, depositValidator, deposit);

module.exports = router;
