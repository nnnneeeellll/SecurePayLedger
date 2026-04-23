/**
 * ============================================
 * SecurePay Ledger - Input Validators
 * ============================================
 * Centralized validation rules using express-validator.
 * Each validator is a reusable middleware chain that
 * can be attached to route definitions.
 */

const { body, param, validationResult } = require('express-validator');

/**
 * Middleware to check validation results
 * Returns 400 with error details if validation fails
 */
const validate = (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({
      success: false,
      message: 'Validation failed',
      errors: errors.array().map((err) => ({
        field: err.path,
        message: err.msg,
      })),
    });
  }
  next();
};

/**
 * Registration validation rules
 * Fields: name, email, password, role (optional)
 */
const registerValidator = [
  body('name')
    .trim()
    .notEmpty().withMessage('Name is required')
    .isLength({ min: 2, max: 50 }).withMessage('Name must be 2-50 characters'),
  body('email')
    .trim()
    .notEmpty().withMessage('Email is required')
    .isEmail().withMessage('Please enter a valid email')
    .normalizeEmail(),
  body('password')
    .notEmpty().withMessage('Password is required')
    .isLength({ min: 6 }).withMessage('Password must be at least 6 characters')
    .matches(/\d/).withMessage('Password must contain at least one number'),
  body('role')
    .optional()
    .isIn(['customer', 'merchant', 'admin']).withMessage('Role must be customer, merchant, or admin'),
  validate,
];

/**
 * Login validation rules
 * Fields: email, password, role (optional)
 */
const loginValidator = [
  body('email')
    .trim()
    .notEmpty().withMessage('Email is required')
    .isEmail().withMessage('Please enter a valid email')
    .normalizeEmail(),
  body('password')
    .notEmpty().withMessage('Password is required'),
  body('role')
    .optional()
    .isIn(['customer', 'merchant', 'admin']).withMessage('Invalid role'),
  validate,
];

/**
 * Step 1: Initiate Payment validation
 * Fields: receiverId, amount
 */
const initiatePaymentValidator = [
  body('receiverId')
    .trim()
    .notEmpty().withMessage('Receiver ID or email is required'),
  body('amount')
    .notEmpty().withMessage('Amount is required')
    .isFloat({ min: 0.01 }).withMessage('Amount must be at least 0.01'),
  validate,
];

/**
 * Step 2: Confirm Payment validation
 * Fields: transactionId
 */
const confirmPaymentValidator = [
  body('transactionId')
    .trim()
    .notEmpty().withMessage('Transaction ID is required')
    .isMongoId().withMessage('Invalid transaction ID format'),
  validate,
];

/**
 * Fraud alert status update validation
 * Fields: status
 */
const fraudStatusValidator = [
  body('status')
    .notEmpty().withMessage('Status is required')
    .isIn(['flagged', 'investigating', 'resolved', 'false_positive'])
    .withMessage('Invalid fraud alert status'),
  validate,
];

/**
 * Password change validation
 * Fields: currentPassword, newPassword
 */
const passwordValidator = [
  body('currentPassword')
    .notEmpty().withMessage('Current password is required'),
  body('newPassword')
    .notEmpty().withMessage('New password is required')
    .isLength({ min: 6 }).withMessage('New password must be at least 6 characters')
    .matches(/\d/).withMessage('New password must contain at least one number'),
  validate,
];

/**
 * Profile update validation
 * Fields: name (optional), email (optional)
 */
const profileValidator = [
  body('name')
    .optional()
    .trim()
    .isLength({ min: 2, max: 50 }).withMessage('Name must be 2-50 characters'),
  body('email')
    .optional()
    .trim()
    .isEmail().withMessage('Please enter a valid email')
    .normalizeEmail(),
  validate,
];

/**
 * Deposit validation rules
 * Fields: amount
 */
const depositValidator = [
  body('amount')
    .notEmpty().withMessage('Amount is required')
    .isFloat({ min: 1.0 }).withMessage('Minimum deposit amount is 1.00'),
  validate,
];

/**
 * MongoDB ObjectId parameter validation
 */
const objectIdValidator = [
  param('id')
    .isMongoId().withMessage('Invalid ID format'),
  validate,
];

module.exports = {
  validate,
  registerValidator,
  loginValidator,
  initiatePaymentValidator,
  confirmPaymentValidator,
  fraudStatusValidator,
  passwordValidator,
  profileValidator,
  depositValidator,
  objectIdValidator,
};
